use std::{
    collections::HashMap,
    path::PathBuf,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
};

use tauri::{AppHandle, Emitter};
use tokio::sync::{OwnedSemaphorePermit, Semaphore};
use tokio_util::sync::CancellationToken;

use crate::{
    domain::{
        ConversionError, ConversionErrorCode, ConversionSettings, InspectedSource, JobPhase,
        JobProgressEvent, JobStatus, MediaKind, OutputFormat, OutputSummary,
    },
    engine::EngineRuntime,
    execution::{
        Execution, ExecutionResult, ProgressSink, execute_plan, fingerprint, verify_output,
    },
    output::{OutputReservations, ReservedOutput},
    planner::{ConversionPlan, plan_conversion},
};

#[derive(Debug, Clone)]
pub struct JobManager {
    inner: Arc<JobManagerInner>,
}

#[derive(Debug)]
struct JobManagerInner {
    jobs: Mutex<HashMap<String, JobRecord>>,
    outputs: OutputReservations,
    image_slots: Arc<Semaphore>,
    video_slots: Arc<Semaphore>,
    /// Morflo is closing: what runs is cancelled and nothing new begins.
    closing: AtomicBool,
}

#[derive(Debug, Clone)]
struct JobRecord {
    run_id: String,
    status: JobStatus,
    cancellation: CancellationToken,
    output_path: Option<PathBuf>,
    /// How it ended, for a window that missed being told.
    ending: Option<JobProgressEvent>,
}

/// One run of a job. It signs everything the window is told about it, so news of
/// an earlier run can never be taken for news of this one.
#[derive(Clone)]
struct Run {
    app: AppHandle,
    job_id: String,
    run_id: String,
}

impl Run {
    fn emit(&self, event: JobProgressEvent) {
        emit(&self.app, signed(event, &self.run_id));
    }

    fn state(&self, status: JobStatus, phase: JobPhase) -> JobProgressEvent {
        signed(
            JobProgressEvent::state(&self.job_id, status, phase),
            &self.run_id,
        )
    }
}

fn signed(mut event: JobProgressEvent, run_id: &str) -> JobProgressEvent {
    run_id.clone_into(&mut event.run_id);
    event
}

impl JobRecord {
    fn is_active(&self) -> bool {
        matches!(
            self.status,
            JobStatus::Queued | JobStatus::Running | JobStatus::Probing
        )
    }
}

impl JobManager {
    pub fn new() -> Self {
        Self {
            inner: Arc::new(JobManagerInner {
                jobs: Mutex::new(HashMap::new()),
                outputs: OutputReservations::default(),
                image_slots: Arc::new(Semaphore::new(3)),
                video_slots: Arc::new(Semaphore::new(1)),
                closing: AtomicBool::new(false),
            }),
        }
    }

    pub async fn start(
        &self,
        app: AppHandle,
        engine: Arc<EngineRuntime>,
        source: Arc<InspectedSource>,
        run_id: String,
        settings: ConversionSettings,
    ) -> Result<(), ConversionError> {
        let job_id = source.media.id.clone();
        let output_format = selected_output_format(&source, &settings)?;
        let cancellation = self.begin(&job_id, &run_id)?;
        let output = match self.inner.outputs.reserve(
            &source.path,
            output_format,
            settings.destination,
            settings.destination_path.as_deref(),
            settings.collision_policy,
        ) {
            Ok(output) => output,
            Err(error) => {
                self.remove_record(&job_id);
                return Err(error);
            }
        };
        let plan = match plan_conversion(&engine, &source, &settings, &output) {
            Ok(plan) => plan,
            Err(error) => {
                output.cleanup_partial();
                self.remove_record(&job_id);
                return Err(error);
            }
        };
        if let Err(error) =
            output.validate_free_space(plausible_space_requirement(&source, &settings))
        {
            plan.cleanup_temporary_paths();
            output.cleanup_partial();
            self.remove_record(&job_id);
            return Err(error);
        }

        let run = Run {
            app,
            job_id,
            run_id,
        };
        run.emit(run.state(JobStatus::Queued, JobPhase::Waiting));
        let manager = self.clone();
        tauri::async_runtime::spawn(async move {
            manager
                .run(run, engine, source, plan, output, cancellation)
                .await;
        });
        Ok(())
    }

    pub fn cancel(&self, job_id: &str) -> Result<(), ConversionError> {
        let jobs = self.inner.jobs.lock().map_err(job_store_error)?;
        let record = jobs.get(job_id).ok_or_else(|| {
            ConversionError::new(
                ConversionErrorCode::InvalidRequest,
                "This conversion is not running",
                "The job may already have finished or been removed.",
            )
        })?;
        if matches!(
            record.status,
            JobStatus::Queued | JobStatus::Running | JobStatus::Probing
        ) {
            record.cancellation.cancel();
        }
        Ok(())
    }

    /// Cancel everything and refuse new work, because Morflo is closing.
    pub fn close(&self) {
        // Set under the lock `begin` takes, so no job slips in behind it.
        let Ok(jobs) = self.inner.jobs.lock() else {
            return;
        };
        self.inner.closing.store(true, Ordering::Relaxed);
        for record in jobs.values().filter(|record| record.is_active()) {
            record.cancellation.cancel();
        }
    }

    /// Nothing runs any more, and every unfinished file has been removed.
    pub fn is_idle(&self) -> bool {
        self.inner
            .jobs
            .lock()
            .is_ok_and(|jobs| !jobs.values().any(JobRecord::is_active))
    }

    /// How each job that has ended did so.
    pub fn endings(&self) -> Result<Vec<JobProgressEvent>, ConversionError> {
        let jobs = self.inner.jobs.lock().map_err(job_store_error)?;
        Ok(jobs
            .values()
            .filter_map(|record| record.ending.clone())
            .collect())
    }

    pub fn output_path(&self, job_id: &str) -> Result<PathBuf, ConversionError> {
        let jobs = self.inner.jobs.lock().map_err(job_store_error)?;
        jobs.get(job_id)
            .and_then(|record| record.output_path.clone())
            .ok_or_else(|| {
                ConversionError::new(
                    ConversionErrorCode::InvalidRequest,
                    "No completed output is available",
                    "Convert this file successfully before revealing it.",
                )
            })
    }

    pub fn forget(&self, job_id: &str) -> Result<(), ConversionError> {
        let mut jobs = self.inner.jobs.lock().map_err(job_store_error)?;
        if let Some(record) = jobs.get(job_id)
            && matches!(
                record.status,
                JobStatus::Queued | JobStatus::Running | JobStatus::Probing
            )
        {
            return Err(ConversionError::invalid(
                "Cancel this conversion before removing it from the session.",
            ));
        }
        jobs.remove(job_id);
        Ok(())
    }

    pub fn clear(&self) -> Result<(), ConversionError> {
        let mut jobs = self.inner.jobs.lock().map_err(job_store_error)?;
        if jobs.values().any(|record| {
            matches!(
                record.status,
                JobStatus::Queued | JobStatus::Running | JobStatus::Probing
            )
        }) {
            return Err(ConversionError::invalid(
                "Cancel active conversions before clearing the session.",
            ));
        }
        jobs.clear();
        Ok(())
    }

    async fn run(
        &self,
        run: Run,
        engine: Arc<EngineRuntime>,
        source: Arc<InspectedSource>,
        plan: ConversionPlan,
        output: ReservedOutput,
        cancellation: CancellationToken,
    ) {
        let permit = match self.acquire_slot(source.media.kind, &cancellation).await {
            Ok(Some(permit)) => permit,
            Ok(None) => {
                plan.cleanup_temporary_paths();
                output.cleanup_partial();
                self.finish_canceled(&run);
                return;
            }
            Err(error) => {
                plan.cleanup_temporary_paths();
                output.cleanup_partial();
                self.finish_failed(&run, error);
                return;
            }
        };

        self.set_status(&run.job_id, JobStatus::Running);
        let listener = run.clone();
        let result = execute_plan(&Execution {
            progress: ProgressSink::new(move |event| listener.emit(event)),
            engine: &engine,
            source: &source,
            plan: &plan,
            output: &output,
            cancellation: &cancellation,
        })
        .await;
        drop(permit);
        plan.cleanup_temporary_paths();

        match result {
            Ok(ExecutionResult::Canceled) => {
                output.cleanup_partial();
                self.finish_canceled(&run);
            }
            Ok(ExecutionResult::Completed) => {
                run.emit(run.state(JobStatus::Running, JobPhase::Finalizing));
                match validate_and_publish(&engine, &plan, &output, &cancellation).await {
                    Ok(summary) => {
                        self.finish_succeeded(&run, &output, summary);
                    }
                    Err(error) => {
                        output.cleanup_partial();
                        if cancellation.is_cancelled() {
                            self.finish_canceled(&run);
                        } else {
                            self.finish_failed(&run, error);
                        }
                    }
                }
            }
            Err(error) => {
                output.cleanup_partial();
                self.finish_failed(&run, error);
            }
        }
    }

    pub(crate) fn begin(
        &self,
        job_id: &str,
        run_id: &str,
    ) -> Result<CancellationToken, ConversionError> {
        let mut jobs = self.inner.jobs.lock().map_err(job_store_error)?;
        if self.inner.closing.load(Ordering::Relaxed) {
            return Err(ConversionError::new(
                ConversionErrorCode::Canceled,
                "Conversion canceled",
                "Morflo is closing. Nothing was started.",
            ));
        }
        if jobs.get(job_id).is_some_and(|record| {
            matches!(
                record.status,
                JobStatus::Queued | JobStatus::Running | JobStatus::Probing
            )
        }) {
            return Err(ConversionError::invalid(
                "This conversion is already queued or running.",
            ));
        }
        let cancellation = CancellationToken::new();
        jobs.insert(
            job_id.to_owned(),
            JobRecord {
                run_id: run_id.to_owned(),
                status: JobStatus::Queued,
                cancellation: cancellation.clone(),
                output_path: None,
                ending: None,
            },
        );
        Ok(cancellation)
    }

    async fn acquire_slot(
        &self,
        kind: MediaKind,
        cancellation: &CancellationToken,
    ) -> Result<Option<OwnedSemaphorePermit>, ConversionError> {
        let semaphore = match kind {
            MediaKind::Image => self.inner.image_slots.clone(),
            MediaKind::Video => self.inner.video_slots.clone(),
            MediaKind::Unsupported => {
                return Err(ConversionError::new(
                    ConversionErrorCode::UnsupportedFormat,
                    "This file is not supported",
                    "Choose a supported image or video file.",
                ));
            }
        };
        tokio::select! {
            permit = semaphore.acquire_owned() => permit.map(Some).map_err(|_| {
                ConversionError::new(
                    ConversionErrorCode::EngineFailed,
                    "The conversion queue stopped",
                    "Restart Morflo and try again.",
                )
            }),
            () = cancellation.cancelled() => Ok(None),
        }
    }

    fn set_status(&self, job_id: &str, status: JobStatus) {
        if let Ok(mut jobs) = self.inner.jobs.lock()
            && let Some(record) = jobs.get_mut(job_id)
        {
            record.status = status;
        }
    }

    fn finish_succeeded(&self, run: &Run, output: &ReservedOutput, summary: OutputSummary) {
        let mut event = run.state(JobStatus::Succeeded, JobPhase::Converted);
        event.progress = Some(1.0);
        event.output = Some(summary);
        self.record_ending(&event, Some(output.final_path.clone()));
        run.emit(event);
    }

    fn finish_failed(&self, run: &Run, error: ConversionError) {
        let mut event = run.state(JobStatus::Failed, JobPhase::NeedsAttention);
        event.error = Some(error);
        self.record_ending(&event, None);
        run.emit(event);
    }

    fn finish_canceled(&self, run: &Run) {
        let mut event = run.state(JobStatus::Canceled, JobPhase::Canceled);
        event.error = Some(ConversionError::new(
            ConversionErrorCode::Canceled,
            "Conversion canceled",
            "The source stayed untouched and the temporary output was removed.",
        ));
        self.record_ending(&event, None);
        run.emit(event);
    }

    fn record_ending(&self, event: &JobProgressEvent, output_path: Option<PathBuf>) {
        if let Ok(mut jobs) = self.inner.jobs.lock()
            && let Some(record) = jobs.get_mut(&event.job_id)
            && record.run_id == event.run_id
        {
            record.status = event.status;
            record.output_path = output_path;
            record.ending = Some(event.clone());
        }
    }

    fn remove_record(&self, job_id: &str) {
        if let Ok(mut jobs) = self.inner.jobs.lock() {
            jobs.remove(job_id);
        }
    }
}

impl Default for JobManager {
    fn default() -> Self {
        Self::new()
    }
}

async fn validate_and_publish(
    engine: &EngineRuntime,
    plan: &ConversionPlan,
    output: &ReservedOutput,
    cancellation: &CancellationToken,
) -> Result<OutputSummary, ConversionError> {
    let inspected = verify_output(engine, plan, output, cancellation).await?;
    let summary = OutputSummary {
        name: output.display_name(),
        format: plan.output_format,
        size_bytes: inspected.media.size_bytes,
        has_alpha: inspected.media.has_alpha,
        width: inspected.media.width,
        height: inspected.media.height,
        duration_seconds: inspected.media.duration_seconds,
        fingerprint: if inspected.media.kind == MediaKind::Image {
            fingerprint(&output.partial_path, cancellation).await
        } else {
            None
        },
    };
    if cancellation.is_cancelled() {
        return Err(ConversionError::new(
            ConversionErrorCode::Canceled,
            "Conversion canceled",
            "The temporary output was not published.",
        ));
    }
    output.finalize()?;
    Ok(summary)
}

fn selected_output_format(
    source: &InspectedSource,
    settings: &ConversionSettings,
) -> Result<OutputFormat, ConversionError> {
    match source.media.kind {
        MediaKind::Image => Ok(settings.image.output_format),
        MediaKind::Video => Ok(settings.video.output_format),
        MediaKind::Unsupported => Err(ConversionError::new(
            ConversionErrorCode::UnsupportedFormat,
            "This file is not supported",
            "Choose a supported image or video file.",
        )),
    }
}

pub(crate) fn plausible_space_requirement(
    source: &InspectedSource,
    settings: &ConversionSettings,
) -> u64 {
    const MIB: u64 = 1024 * 1024;
    let source_allowance = source.media.size_bytes.saturating_mul(2);
    match source.media.kind {
        MediaKind::Image => {
            let decoded = u64::from(source.media.width.unwrap_or_default())
                .saturating_mul(u64::from(source.media.height.unwrap_or_default()))
                .saturating_mul(4);
            32_u64
                .saturating_mul(MIB)
                .saturating_add(source_allowance.max(decoded))
        }
        MediaKind::Video if settings.video.output_format == OutputFormat::Gif => {
            let source_width = u64::from(source.media.width.unwrap_or(settings.gif.width));
            let source_height = u64::from(source.media.height.unwrap_or(settings.gif.width));
            let width = u64::from(settings.gif.width).min(source_width.max(1));
            let height = width
                .saturating_mul(source_height)
                .checked_div(source_width.max(1))
                .unwrap_or(width)
                .max(1);
            let frames = ((settings.gif.end_seconds - settings.gif.start_seconds).max(0.0)
                * f64::from(settings.gif.fps))
            .ceil()
            .clamp(0.0, u32::MAX as f64) as u64;
            let indexed_frames = width.saturating_mul(height).saturating_mul(frames);
            64_u64
                .saturating_mul(MIB)
                .saturating_add(source_allowance.max(indexed_frames))
        }
        MediaKind::Video => 128_u64.saturating_mul(MIB).saturating_add(source_allowance),
        MediaKind::Unsupported => 32_u64.saturating_mul(MIB),
    }
}

fn job_store_error<T>(_: std::sync::PoisonError<T>) -> ConversionError {
    ConversionError::new(
        ConversionErrorCode::EngineFailed,
        "The local job queue is unavailable",
        "Restart Morflo and try the conversion again.",
    )
}

fn emit(app: &AppHandle, event: JobProgressEvent) {
    if app.emit("morflo://job-progress", event).is_err() {
        eprintln!("Morflo could not deliver a local job-state event");
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::{
        AnimationPolicy, CollisionPolicy, DestinationMode, GifPreset, GifSettings, ImageSettings,
        JobPhase, JobStatus, LoopBehavior, MediaFile, MediaWarning, MetadataPolicy, Quality,
        ResizeMode, Resolution, VideoSettings,
    };
    use crate::probe;

    fn inspected(format_name: &str, codec: &str) -> InspectedSource {
        InspectedSource {
            media: MediaFile {
                id: "job".to_owned(),
                name: "sample".to_owned(),
                extension: "tmp".to_owned(),
                size_bytes: 1,
                kind: MediaKind::Image,
                status: JobStatus::Ready,
                phase: JobPhase::Waiting,
                progress: None,
                width: Some(10),
                height: Some(10),
                duration_seconds: None,
                has_alpha: Some(false),
                transparent: None,
                animated: Some(false),
                video_codec: None,
                video_tracks: None,
                audio_tracks: None,
                subtitle_tracks: None,
                chapter_count: None,
                attachment_tracks: None,
                data_tracks: None,
                hdr: None,
                warnings: Vec::<MediaWarning>::new(),
                output: None,
                error: None,
            },
            path: PathBuf::from("sample.tmp"),
            format_name: format_name.to_owned(),
            primary_codec: Some(codec.to_owned()),
            pixel_format: None,
            primary_stream_index: 0,
            alpha_stream_index: None,
        }
    }

    #[test]
    fn serializes_verified_output_facts_for_the_frontend() {
        let mut event = JobProgressEvent::state("job", JobStatus::Succeeded, JobPhase::Converted);
        event.progress = Some(1.0);
        event.output = Some(OutputSummary {
            name: "夏祭り result.webp".to_owned(),
            format: OutputFormat::Webp,
            size_bytes: 42_108,
            has_alpha: Some(true),
            width: Some(640),
            height: Some(480),
            duration_seconds: None,
            fingerprint: None,
        });

        let value = serde_json::to_value(event).expect("serialize output event");
        assert_eq!(value["output"]["name"], "夏祭り result.webp");
        assert_eq!(value["output"]["format"], "webp");
        assert_eq!(value["output"]["sizeBytes"], 42_108);
        assert_eq!(value["output"]["hasAlpha"], true);
        assert_eq!(value["output"]["width"], 640);
        assert_eq!(value["output"]["height"], 480);
        assert!(value.get("outputPath").is_none());
    }

    #[test]
    fn closing_cancels_what_runs_and_starts_nothing_new() {
        let jobs = JobManager::new();
        let running = jobs.begin("running", "first").expect("begin a job");
        assert!(!jobs.is_idle());
        jobs.close();
        assert!(running.is_cancelled());
        // It counts as busy until its files are gone and it has said so.
        assert!(!jobs.is_idle());
        assert!(jobs.begin("late", "first").is_err());
        let event = signed(
            JobProgressEvent::state("running", JobStatus::Canceled, JobPhase::Canceled),
            "first",
        );
        jobs.record_ending(&event, None);
        assert!(jobs.is_idle());
    }

    #[test]
    fn an_ending_belongs_to_one_run() {
        let jobs = JobManager::new();
        let ending = |run_id| {
            signed(
                JobProgressEvent::state("job", JobStatus::Canceled, JobPhase::Canceled),
                run_id,
            )
        };
        jobs.begin("job", "first").expect("begin a job");
        jobs.record_ending(&ending("first"), None);
        assert_eq!(jobs.endings().unwrap()[0].run_id, "first");
        jobs.begin("job", "second").expect("begin it again");
        jobs.record_ending(&ending("first"), None);
        assert!(jobs.endings().unwrap().is_empty());
        assert!(!jobs.is_idle());
    }

    #[test]
    fn an_ending_can_be_read_again_until_the_job_starts_over() {
        let jobs = JobManager::new();
        jobs.begin("job", "first").expect("begin a job");
        assert!(jobs.endings().unwrap().is_empty());
        let event = signed(
            JobProgressEvent::state("job", JobStatus::Canceled, JobPhase::Canceled),
            "first",
        );
        jobs.record_ending(&event, None);
        let endings = jobs.endings().unwrap();
        assert_eq!(endings.len(), 1);
        assert_eq!(endings[0].status, JobStatus::Canceled);
        jobs.begin("job", "first").expect("begin it again");
        assert!(jobs.endings().unwrap().is_empty());
    }

    fn test_settings() -> ConversionSettings {
        ConversionSettings {
            image: ImageSettings {
                max_output_bytes: None,
                output_format: OutputFormat::Png,
                quality: Quality::Balanced,
                resize_mode: ResizeMode::Original,
                width: None,
                height: None,
                percentage: None,
                background: "#F5F1E8".to_owned(),
                metadata: MetadataPolicy::Remove,
                animation: AnimationPolicy::Ask,
                incomplete: crate::domain::IncompletePolicy::Ask,
            },
            video: VideoSettings {
                max_output_bytes: None,
                output_format: OutputFormat::Mp4,
                resolution: Resolution::Original,
                quality: Quality::Balanced,
                metadata: MetadataPolicy::Preserve,
            },
            gif: GifSettings {
                preset: GifPreset::High,
                start_seconds: 0.0,
                end_seconds: 15.0,
                width: 720,
                fps: 18,
                quality: Quality::Best,
                r#loop: LoopBehavior::Forever,
            },
            destination: DestinationMode::Same,
            destination_path: None,
            collision_policy: CollisionPolicy::Suffix,
        }
    }

    #[test]
    fn free_space_allowance_accounts_for_decoded_images_and_gif_frames() {
        let mut source = inspected("png_pipe", "png");
        source.media.size_bytes = 4 * 1024 * 1024;
        source.media.width = Some(4_000);
        source.media.height = Some(3_000);
        let mut settings = test_settings();

        assert_eq!(
            plausible_space_requirement(&source, &settings),
            32 * 1024 * 1024 + 4_000 * 3_000 * 4
        );

        source.media.kind = MediaKind::Video;
        source.media.width = Some(1_920);
        source.media.height = Some(1_080);
        settings.video.output_format = OutputFormat::Gif;
        assert!(plausible_space_requirement(&source, &settings) > 128 * 1024 * 1024);
    }

    #[tokio::test]
    async fn publication_checks_measured_bytes_and_cancellation_before_finalizing() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("source.png");
        let image = image::RgbImage::from_fn(128, 128, |x, y| {
            image::Rgb([x as u8, y as u8, (x * y) as u8])
        });
        image.save(&path).unwrap();
        let engine = EngineRuntime::native_only("test".to_owned());
        let source = probe::inspect_path(&engine, &path).await.unwrap();
        let outputs = OutputReservations::default();
        let output = outputs
            .reserve(
                &path,
                OutputFormat::Jpeg,
                DestinationMode::Same,
                None,
                CollisionPolicy::Suffix,
            )
            .unwrap();
        image
            .save_with_format(&output.partial_path, image::ImageFormat::Jpeg)
            .unwrap();
        let mut settings = test_settings();
        settings.image.output_format = OutputFormat::Jpeg;
        settings.image.max_output_bytes = Some(1_000);
        let plan = plan_conversion(&engine, &source, &settings, &output).unwrap();
        let error = validate_and_publish(&engine, &plan, &output, &CancellationToken::new())
            .await
            .unwrap_err();
        assert_eq!(error.code, ConversionErrorCode::SizeLimitUnreachable);
        assert!(!output.final_path.exists());
        settings.image.max_output_bytes = Some(1_000_000);
        let plan = plan_conversion(&engine, &source, &settings, &output).unwrap();
        let canceled = CancellationToken::new();
        canceled.cancel();
        let error = validate_and_publish(&engine, &plan, &output, &canceled)
            .await
            .unwrap_err();
        assert_eq!(error.code, ConversionErrorCode::Canceled);
        assert!(!output.final_path.exists());
        let summary = validate_and_publish(&engine, &plan, &output, &CancellationToken::new())
            .await
            .unwrap();
        assert_eq!(
            std::fs::metadata(&output.final_path).unwrap().len(),
            summary.size_bytes
        );
        assert!(summary.size_bytes <= 1_000_000);
        assert!(!output.partial_path.exists());
    }
}
