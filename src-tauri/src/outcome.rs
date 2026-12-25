//! What a conversion will produce, measured before anything is saved.
//!
//! A preview is the real conversion run into a private temporary file: the same
//! plan, the same encoder, the same size-limit attempts and the same
//! verification. Its size is therefore a measurement, not an estimate. The file
//! is always deleted and can never be published.
//!
//! The work is bounded. One preview runs at a time, a newer request stops the
//! older one, starting a conversion stops it too, and a preview that takes too
//! long gives up without affecting the conversion itself.

use std::{
    path::PathBuf,
    sync::{
        Mutex,
        atomic::{AtomicBool, Ordering},
    },
    time::Duration,
};

use base64::{Engine as _, engine::general_purpose::STANDARD as BASE64};
use tokio::sync::Semaphore;
use tokio_util::sync::CancellationToken;

use crate::{
    comparison::{self, Pair, canceled},
    domain::{
        AnimationPolicy, ConversionError, ConversionErrorCode, ConversionSettings, ImageSettings,
        InspectedSource, MediaKind, MetadataPolicy, OutcomePair, OutcomePictures, OutcomePreview,
        OutputFormat, PreviewAsset, Quality, ResizeMode,
    },
    engine::EngineRuntime,
    execution::{
        Execution, ExecutionResult, ProgressSink, execute_plan, fingerprint, verify_output,
    },
    image_engine,
    jobs::plausible_space_requirement,
    output::ReservedOutput,
    planner::plan_conversion,
};

/// Longest a preview may work before it gives up.
pub const PREVIEW_TIME_LIMIT: Duration = Duration::from_secs(60);

#[derive(Debug)]
struct ActivePreview {
    request_id: String,
    cancellation: CancellationToken,
}

/// Keeps at most one preview alive.
#[derive(Debug)]
pub struct OutcomePreviews {
    active: Mutex<Option<ActivePreview>>,
    slot: Semaphore,
    closing: AtomicBool,
}

impl Default for OutcomePreviews {
    fn default() -> Self {
        Self {
            active: Mutex::new(None),
            slot: Semaphore::new(1),
            closing: AtomicBool::new(false),
        }
    }
}

impl OutcomePreviews {
    /// Measure one conversion, replacing any preview still running.
    pub async fn run(
        &self,
        request_id: &str,
        engine: &EngineRuntime,
        source: &InspectedSource,
        settings: &ConversionSettings,
        with_pictures: bool,
        time_limit: Duration,
    ) -> Result<OutcomePreview, ConversionError> {
        let cancellation = self.replace_active(request_id)?;
        // The previous preview holds the slot until its own files are gone.
        let result = tokio::select! {
            permit = self.slot.acquire() => match permit {
                Ok(_permit) => {
                    preview_within(
                        time_limit, engine, source, settings, with_pictures, &cancellation,
                    )
                    .await
                }
                Err(_) => Err(canceled()),
            },
            () = cancellation.cancelled() => Err(canceled()),
        };
        self.retire(request_id);
        result
    }

    /// Stop the named preview, if it is still the current one.
    pub fn cancel(&self, request_id: &str) {
        if let Ok(active) = self.active.lock()
            && let Some(preview) = active.as_ref()
            && preview.request_id == request_id
        {
            preview.cancellation.cancel();
        }
    }

    /// Stop whatever is running, because real work or a cleared queue wins.
    pub fn cancel_any(&self) {
        if let Ok(active) = self.active.lock()
            && let Some(preview) = active.as_ref()
        {
            preview.cancellation.cancel();
        }
    }

    /// Stop the running preview and refuse new ones, because Morflo is closing.
    pub fn close(&self) {
        self.closing.store(true, Ordering::SeqCst);
        self.cancel_any();
    }

    /// No preview runs, and the last one's files are gone.
    pub fn is_idle(&self) -> bool {
        self.slot.available_permits() > 0
    }

    fn replace_active(&self, request_id: &str) -> Result<CancellationToken, ConversionError> {
        let mut active = self.active.lock().map_err(|_| {
            ConversionError::new(
                ConversionErrorCode::EngineFailed,
                "The preview is unavailable",
                "Conversion still works without a preview.",
            )
        })?;
        if self.closing.load(Ordering::SeqCst) {
            return Err(canceled());
        }
        if let Some(previous) = active.take() {
            previous.cancellation.cancel();
        }
        let cancellation = CancellationToken::new();
        *active = Some(ActivePreview {
            request_id: request_id.to_owned(),
            cancellation: cancellation.clone(),
        });
        Ok(cancellation)
    }

    fn retire(&self, request_id: &str) {
        if let Ok(mut active) = self.active.lock()
            && active
                .as_ref()
                .is_some_and(|preview| preview.request_id == request_id)
        {
            *active = None;
        }
    }
}

/// Give up after the limit, but wait for the work to stop.
///
/// Dropping the future instead would leave an encoder writing to a file that
/// has just been deleted.
async fn preview_within(
    time_limit: Duration,
    engine: &EngineRuntime,
    source: &InspectedSource,
    settings: &ConversionSettings,
    with_pictures: bool,
    cancellation: &CancellationToken,
) -> Result<OutcomePreview, ConversionError> {
    let work = preview(engine, source, settings, with_pictures, cancellation);
    tokio::pin!(work);
    tokio::select! {
        result = &mut work => result,
        () = tokio::time::sleep(time_limit) => {
            cancellation.cancel();
            match work.await {
                // It finished in the same moment the limit passed.
                Ok(preview) => Ok(preview),
                Err(error) if error.code != ConversionErrorCode::Canceled => Err(error),
                Err(_) => Err(ConversionError::new(
                    ConversionErrorCode::EngineFailed,
                    "This preview took too long",
                    "You can still convert the file. Its size will be measured then.",
                )),
            }
        }
    }
}

async fn preview(
    engine: &EngineRuntime,
    source: &InspectedSource,
    settings: &ConversionSettings,
    with_pictures: bool,
    cancellation: &CancellationToken,
) -> Result<OutcomePreview, ConversionError> {
    if source.media.kind != MediaKind::Image {
        return Err(ConversionError::invalid(
            "Previews before saving are available for images.",
        ));
    }
    let output = encode(engine, source, settings, cancellation).await?;
    let (Some(width), Some(height)) = (output.facts.media.width, output.facts.media.height) else {
        return Err(ConversionError::new(
            ConversionErrorCode::EngineFailed,
            "The preview could not be measured",
            "Conversion still works without a preview.",
        ));
    };
    let pictures = if with_pictures {
        match pictures(engine, source, &output, (width, height), cancellation).await {
            Ok(pictures) => Some(pictures),
            Err(error) if error.code == ConversionErrorCode::Canceled => return Err(error),
            // The size is still a real measurement. A picture too large to
            // hold twice in memory should not take that away.
            Err(_) => None,
        }
    } else {
        None
    };
    let fingerprint = fingerprint(&output.file.partial_path, cancellation).await;
    if cancellation.is_cancelled() {
        return Err(canceled());
    }
    Ok(OutcomePreview {
        job_id: source.media.id.clone(),
        format: settings.image.output_format,
        size_bytes: output.facts.media.size_bytes,
        width,
        height,
        fingerprint,
        pictures,
    })
}

/// A finished encode in private temporary storage, deleted when dropped.
struct TemporaryEncode {
    file: ReservedOutput,
    facts: InspectedSource,
}

async fn encode(
    engine: &EngineRuntime,
    source: &InspectedSource,
    settings: &ConversionSettings,
    cancellation: &CancellationToken,
) -> Result<TemporaryEncode, ConversionError> {
    let file = ReservedOutput::for_preview(settings.image.output_format)?;
    let plan = plan_conversion(engine, source, settings, &file)?;
    file.validate_free_space(plausible_space_requirement(source, settings))?;
    let result = execute_plan(&Execution {
        progress: ProgressSink::silent(),
        engine,
        source,
        plan: &plan,
        output: &file,
        cancellation,
    })
    .await;
    plan.cleanup_temporary_paths();
    match result? {
        ExecutionResult::Canceled => Err(canceled()),
        ExecutionResult::Completed => {
            let facts = verify_output(engine, &plan, &file, cancellation).await?;
            Ok(TemporaryEncode { file, facts })
        }
    }
}

async fn pictures(
    engine: &EngineRuntime,
    source: &InspectedSource,
    output: &TemporaryEncode,
    output_size: (u32, u32),
    cancellation: &CancellationToken,
) -> Result<OutcomePictures, ConversionError> {
    // Hold any translated copies until the comparison has read them.
    let (before, _before_copy) = readable(engine, source, &source.path, cancellation).await?;
    let (after, _after_copy) = readable(
        engine,
        &output.facts,
        &output.file.partial_path,
        cancellation,
    )
    .await?;
    let stop = cancellation.clone();
    let comparison = tokio::task::spawn_blocking(move || {
        comparison::compare(&before, &after, output_size, &stop)
    })
    .await
    .map_err(|error| {
        ConversionError::new(
            ConversionErrorCode::EngineFailed,
            "The preview could not be shown",
            "Conversion still works without a preview.",
        )
        .with_details(error.to_string())
    })??;
    Ok(OutcomePictures {
        aligned: comparison.aligned,
        overview: assets(comparison.overview),
        close_up: comparison.close_up.map(assets),
    })
}

/// A path the built-in engine can decode, translating through the media engine
/// when the file is in a form only that engine reads, such as AVIF.
async fn readable(
    engine: &EngineRuntime,
    picture: &InspectedSource,
    path: &std::path::Path,
    cancellation: &CancellationToken,
) -> Result<(PathBuf, Option<TemporaryEncode>), ConversionError> {
    if image_engine::can_decode(path) {
        return Ok((path.to_path_buf(), None));
    }
    let copy = Box::pin(encode(engine, picture, &faithful_copy(), cancellation)).await?;
    Ok((copy.file.partial_path.clone(), Some(copy)))
}

/// Settings that change the container and nothing a viewer would see.
fn faithful_copy() -> ConversionSettings {
    use crate::domain::{
        CollisionPolicy, DestinationMode, GifPreset, GifSettings, LoopBehavior, Resolution,
        VideoSettings,
    };
    ConversionSettings {
        image: ImageSettings {
            max_output_bytes: None,
            output_format: OutputFormat::Png,
            quality: Quality::Balanced,
            resize_mode: ResizeMode::Original,
            width: None,
            height: None,
            percentage: None,
            background: "#FFFFFF".to_owned(),
            metadata: MetadataPolicy::Remove,
            animation: AnimationPolicy::First,
            incomplete: crate::domain::IncompletePolicy::Ask,
        },
        video: VideoSettings {
            max_output_bytes: None,
            output_format: OutputFormat::Mp4,
            resolution: Resolution::Original,
            quality: Quality::Balanced,
            metadata: MetadataPolicy::Remove,
        },
        gif: GifSettings {
            preset: GifPreset::Web,
            start_seconds: 0.0,
            end_seconds: 1.0,
            width: 540,
            fps: 12,
            quality: Quality::Balanced,
            r#loop: LoopBehavior::Forever,
        },
        destination: DestinationMode::Same,
        destination_path: None,
        collision_policy: CollisionPolicy::Suffix,
    }
}

fn assets(pair: Pair) -> OutcomePair {
    let asset = |bytes: Vec<u8>| PreviewAsset {
        mime_type: "image/png".to_owned(),
        data_base64: BASE64.encode(bytes),
    };
    OutcomePair {
        before: asset(pair.before),
        after: asset(pair.after),
    }
}
