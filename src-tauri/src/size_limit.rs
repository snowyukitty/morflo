//! Bounded attempts to meet a per-file byte ceiling. Only verified outputs
//! within the ceiling may be published; bitrate calculations are estimates.
use std::{ffi::OsString, path::Path};

use crate::{
    domain::{
        ConversionError, ConversionErrorCode, ConversionSettings, InspectedSource, MediaKind,
        OutputFormat, Quality,
    },
    planner::ConversionProgram,
};

pub const MIN_OUTPUT_BYTES: u64 = 1_000;
pub const MAX_OUTPUT_BYTES: u64 = 100_000_000_000;

#[derive(Debug, Clone)]
pub struct SizeLimit {
    pub max_bytes: u64,
    attempt: usize,
    attempts: usize,
    quality: Quality,
    video_bitrate: Option<u64>,
    audio_bitrate: u64,
}

impl SizeLimit {
    pub fn from_settings(
        source: &InspectedSource,
        settings: &ConversionSettings,
    ) -> Result<Option<Self>, ConversionError> {
        let (maximum, format, quality) = match source.media.kind {
            MediaKind::Image => (
                settings.image.max_output_bytes,
                settings.image.output_format,
                settings.image.quality,
            ),
            MediaKind::Video => (
                settings.video.max_output_bytes,
                settings.video.output_format,
                settings.video.quality,
            ),
            MediaKind::Unsupported => return Ok(None),
        };
        let Some(max_bytes) = maximum else {
            return Ok(None);
        };
        if !(MIN_OUTPUT_BYTES..=MAX_OUTPUT_BYTES).contains(&max_bytes) {
            return Err(ConversionError::invalid(
                "The output size limit must be between 1 KB and 100 GB (decimal units).",
            ));
        }
        if format == OutputFormat::Gif {
            return Err(ConversionError::invalid(
                "GIF size limits are not supported. Turn off the limit and adjust the GIF width, frame rate or range instead.",
            ));
        }
        let mut limit = Self {
            max_bytes,
            attempt: 0,
            attempts: 7,
            quality,
            video_bitrate: None,
            audio_bitrate: 64_000,
        };
        if source.media.kind == MediaKind::Video {
            let duration = source
                .media
                .duration_seconds
                .filter(|v| v.is_finite() && *v > 0.0)
                .ok_or_else(|| {
                    ConversionError::invalid(
                        "A finite video duration is required for an output size limit.",
                    )
                })?;
            // Reserve 10% for container overhead, metadata and subtitles. Keep
            // all mapped audio streams and budget for each, not just the first.
            let total = (max_bytes as f64 * 8.0 * 0.9 / duration).min(1_000_000_000.0) as u64;
            let audio_tracks = u64::from(source.media.audio_tracks.ok_or_else(|| {
                ConversionError::invalid(
                    "The audio stream count is required for an output size limit.",
                )
            })?);
            if let Some(per_track) = (total / 3).checked_div(audio_tracks) {
                limit.audio_bitrate = per_track.clamp(16_000, 128_000);
            }
            let bitrate = total.saturating_sub(audio_tracks.saturating_mul(limit.audio_bitrate));
            if bitrate < 16_000 {
                return Err(unreachable());
            }
            limit.video_bitrate = Some(bitrate);
            limit.attempts = 4;
        } else if matches!(format, OutputFormat::Png | OutputFormat::Ico) {
            // Lossless formats cannot get smaller by discarding pixel detail.
            limit.attempts = 1;
        }
        Ok(Some(limit))
    }

    pub fn configure(&self, program: &mut ConversionProgram, format: OutputFormat) {
        match program {
            ConversionProgram::Native(task) => {
                if let Some(initial) = crate::image_engine::lossy_quality(format, self.quality) {
                    let floor = if format == OutputFormat::Jpeg { 8 } else { 5 };
                    task.lossy_quality =
                        Some(initial.saturating_sub(self.attempt as u8 * 14).max(floor));
                } else if format == OutputFormat::Png {
                    task.settings.quality = Quality::Smaller;
                }
            }
            ConversionProgram::Engine(stages) => {
                for stage in stages {
                    // A finished encode may still need another attempt. Keep
                    // the whole fitting operation indeterminate until verified.
                    stage.phase = crate::domain::JobPhase::FittingSize;
                    let args = &mut stage.args;
                    if let Some(initial) = self.video_bitrate {
                        let bitrate = ((initial as f64 * 0.7_f64.powi(self.attempt as i32)) as u64)
                            .max(16_000);
                        remove_option(args, "-crf");
                        set_option(args, "-b:v", bitrate);
                        set_option(args, "-maxrate", bitrate);
                        set_option(args, "-bufsize", bitrate * 2);
                        set_option(args, "-b:a", self.audio_bitrate);
                    } else {
                        let (jpeg, webp, avif): (usize, usize, usize) = match self.quality {
                            Quality::Smaller => (5, 70, 40),
                            Quality::Balanced => (3, 82, 30),
                            Quality::Best => (2, 92, 20),
                        };
                        match format {
                            OutputFormat::Jpeg => {
                                set_option(args, "-q:v", (jpeg + self.attempt * 5).min(31))
                            }
                            OutputFormat::Webp => set_option(
                                args,
                                "-quality",
                                webp.saturating_sub(self.attempt * 14).max(5),
                            ),
                            OutputFormat::Avif => {
                                set_option(args, "-crf", (avif + self.attempt * 7).min(63))
                            }
                            OutputFormat::Png => set_option(args, "-compression_level", 9),
                            _ => {}
                        }
                    }
                }
            }
        }
    }

    pub fn retry(&mut self, program: &mut ConversionProgram, format: OutputFormat) -> bool {
        if self.attempt + 1 >= self.attempts {
            return false;
        }
        self.attempt += 1;
        self.configure(program, format);
        true
    }

    pub fn check_bytes(&self, actual: u64) -> Result<(), ConversionError> {
        if actual > self.max_bytes {
            Err(unreachable())
        } else {
            Ok(())
        }
    }

    pub fn check_file(&self, path: &Path) -> Result<(), ConversionError> {
        let metadata = std::fs::metadata(path).map_err(|_| {
            ConversionError::new(
                ConversionErrorCode::EngineFailed,
                "The output could not be measured",
                "Morflo did not publish the temporary result. Try the conversion again.",
            )
        })?;
        self.check_bytes(metadata.len())
    }
}

pub fn unreachable() -> ConversionError {
    ConversionError::new(
        ConversionErrorCode::SizeLimitUnreachable,
        "The output could not fit the size limit",
        "Increase the limit, choose smaller dimensions or use another format. Morflo kept the source unchanged and did not publish an oversized result.",
    )
}

fn set_option(args: &mut Vec<OsString>, option: &str, value: impl ToString) {
    if let Some(index) = args.iter().position(|arg| arg == option) {
        args[index + 1] = value.to_string().into();
    } else {
        let index = args.len() - 1; // The reserved partial output always comes last.
        args.splice(
            index..index,
            [OsString::from(option), value.to_string().into()],
        );
    }
}

fn remove_option(args: &mut Vec<OsString>, option: &str) {
    if let Some(index) = args.iter().position(|arg| arg == option) {
        args.drain(index..=index + 1);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{domain::JobPhase, planner::ConversionStage};

    #[test]
    fn avif_fitting_keeps_auxiliary_alpha_mapping_and_stops_after_seven_attempts() {
        let mut limit = SizeLimit {
            max_bytes: 10_000,
            attempt: 0,
            attempts: 7,
            quality: Quality::Balanced,
            video_bitrate: None,
            audio_bitrate: 64_000,
        };
        let mut program = ConversionProgram::Engine(vec![ConversionStage {
            args: [
                "-map",
                "0:0",
                "-map",
                "0:1",
                "-crf",
                "30",
                "-b:v",
                "0",
                "partial.avif",
            ]
            .map(Into::into)
            .to_vec(),
            phase: JobPhase::Encoding,
            duration_seconds: None,
            progress_start: 0.0,
            progress_span: 1.0,
        }]);
        for (attempt, expected_crf) in [30, 37, 44, 51, 58, 63, 63].into_iter().enumerate() {
            limit.configure(&mut program, OutputFormat::Avif);
            let args = &program.stages()[0].args;
            assert_eq!(program.stages()[0].phase, JobPhase::FittingSize);
            let index = args.iter().position(|arg| arg == "-crf").unwrap();
            assert_eq!(args[index + 1], expected_crf.to_string().as_str());
            assert!(args.windows(2).any(|pair| pair == ["-map", "0:1"]));
            assert_eq!(limit.retry(&mut program, OutputFormat::Avif), attempt < 6);
        }
        assert!(!limit.retry(&mut program, OutputFormat::Avif));
    }
}
