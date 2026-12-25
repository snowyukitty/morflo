//! Running one planned conversion, whoever asked for it.
//!
//! Jobs publish the result; previews measure it and throw it away. Both come
//! through here so they cannot drift apart.

use std::{
    path::{Path, PathBuf},
    process::Stdio,
    sync::Arc,
    time::Duration,
};

use sha2::{Digest, Sha256};
use tokio::{
    io::{AsyncBufReadExt, AsyncRead, AsyncReadExt, BufReader},
    process::{Child, ChildStdout},
    task::JoinHandle,
    time::timeout,
};
use tokio_util::sync::CancellationToken;

use crate::{
    domain::{
        ConversionError, ConversionErrorCode, InspectedSource, JobPhase, JobProgressEvent,
        JobStatus, MediaKind, OutputFormat,
    },
    engine::EngineRuntime,
    output::ReservedOutput,
    planner::{ConversionPlan, ConversionProgram, ConversionStage},
    probe,
    process_tree::{ProcessTree, StartError},
};

const PROCESS_EXIT_TIMEOUT: Duration = Duration::from_secs(3);
/// What an ended encoder wrote is already in its pipes, so this is generous.
const PIPE_DRAIN_TIMEOUT: Duration = Duration::from_secs(1);
const STDERR_LIMIT: usize = 64 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ExecutionResult {
    Completed,
    Canceled,
}

/// Where progress goes. A conversion reports to the window; a preview works
/// quietly, because it is not a job the person started.
#[derive(Clone, Default)]
pub struct ProgressSink(Option<Arc<dyn Fn(JobProgressEvent) + Send + Sync>>);

impl ProgressSink {
    pub fn new(listener: impl Fn(JobProgressEvent) + Send + Sync + 'static) -> Self {
        Self(Some(Arc::new(listener)))
    }

    /// A sink that discards every event.
    pub fn silent() -> Self {
        Self::default()
    }

    fn emit(&self, event: JobProgressEvent) {
        if let Some(listener) = &self.0 {
            listener(event);
        }
    }
}

/// One planned conversion and everything it needs to run.
pub struct Execution<'a> {
    pub progress: ProgressSink,
    pub engine: &'a EngineRuntime,
    pub source: &'a InspectedSource,
    pub plan: &'a ConversionPlan,
    pub output: &'a ReservedOutput,
    pub cancellation: &'a CancellationToken,
}

impl Execution<'_> {
    fn job_id(&self) -> &str {
        &self.source.media.id
    }
}

/// Run a plan into its reserved partial file, retrying within a size limit.
///
/// Nothing is published here. A conversion and its preview share this path, so
/// what a preview measures is what the conversion would write.
pub async fn execute_plan(context: &Execution<'_>) -> Result<ExecutionResult, ConversionError> {
    let mut attempt = context.plan.clone();
    loop {
        if context.cancellation.is_cancelled() {
            return Ok(ExecutionResult::Canceled);
        }
        match execute_attempt(context, &attempt).await? {
            ExecutionResult::Canceled => return Ok(ExecutionResult::Canceled),
            ExecutionResult::Completed => {}
        }
        if context.cancellation.is_cancelled() {
            return Ok(ExecutionResult::Canceled);
        }
        let Some(limit) = &mut attempt.size_limit else {
            return Ok(ExecutionResult::Completed);
        };
        match limit.check_file(&context.output.partial_path) {
            Ok(()) => return Ok(ExecutionResult::Completed),
            Err(error) if error.code == ConversionErrorCode::SizeLimitUnreachable => {
                if !limit.retry(&mut attempt.program, attempt.output_format) {
                    return Err(error);
                }
            }
            Err(error) => return Err(error),
        }
    }
}

async fn execute_attempt(
    context: &Execution<'_>,
    attempt: &ConversionPlan,
) -> Result<ExecutionResult, ConversionError> {
    let stages = match &attempt.program {
        ConversionProgram::Native(task) => return execute_native(context, task).await,
        ConversionProgram::Engine(stages) => stages,
    };
    if stages.is_empty() {
        return Err(ConversionError::new(
            ConversionErrorCode::EngineFailed,
            "Conversion plan is empty",
            "Restart Morflo and try this conversion again.",
        ));
    }
    for stage in stages {
        context.progress.emit(JobProgressEvent::state(
            context.job_id(),
            JobStatus::Running,
            stage.phase,
        ));
        match execute_stage(context, stage).await? {
            ExecutionResult::Completed => {}
            ExecutionResult::Canceled => return Ok(ExecutionResult::Canceled),
        }
    }
    if attempt.output_format == OutputFormat::Webp {
        let source = context.source.path.clone();
        let target = context.output.partial_path.clone();
        // Inside the attempt, so a size limit counts the profile's bytes too.
        tokio::task::spawn_blocking(move || {
            crate::image_engine::carry_icc_profile_to_webp(&source, &target)
        })
        .await
        .map_err(|error| {
            ConversionError::new(
                ConversionErrorCode::EngineFailed,
                "Conversion process was interrupted",
                "Morflo could not finish the converted file.",
            )
            .with_details(error.to_string())
        })??;
    }
    Ok(ExecutionResult::Completed)
}

/// Run one conversion on Morflo's built-in image engine.
///
/// There is no child process to terminate here, and no progress channel to
/// read: a single image encodes as one bounded unit of work that watches the
/// cancellation signal itself. The in-flight encode is always awaited before
/// returning, because abandoning it would let a background thread keep writing
/// to a partial file the caller is about to delete.
async fn execute_native(
    context: &Execution<'_>,
    task: &crate::image_engine::NativeImageTask,
) -> Result<ExecutionResult, ConversionError> {
    if context.cancellation.is_cancelled() {
        return Ok(ExecutionResult::Canceled);
    }
    let phase = if task.settings.max_output_bytes.is_some() {
        JobPhase::FittingSize
    } else {
        JobPhase::Encoding
    };
    context.progress.emit(JobProgressEvent::state(
        context.job_id(),
        JobStatus::Running,
        phase,
    ));

    let owned = task.clone();
    let cancellation = context.cancellation.clone();
    let outcome =
        tokio::task::spawn_blocking(move || crate::image_engine::convert(&owned, &cancellation))
            .await
            .map_err(|error| {
                ConversionError::new(
                    ConversionErrorCode::EngineFailed,
                    "Conversion process was interrupted",
                    "Morflo's built-in image engine stopped unexpectedly.",
                )
                .with_details(error.to_string())
            })?;

    if context.cancellation.is_cancelled() {
        return Ok(ExecutionResult::Canceled);
    }
    outcome?;

    if phase != JobPhase::FittingSize {
        let mut event = JobProgressEvent::state(context.job_id(), JobStatus::Running, phase);
        event.progress = Some(1.0);
        context.progress.emit(event);
    }
    Ok(ExecutionResult::Completed)
}

/// How an encoder ended, by itself or because it was asked to.
struct Ended {
    was_canceled: bool,
    status: std::process::ExitStatus,
    stderr: Vec<u8>,
}

/// Stay with an encoder until it and everything it started are gone.
///
/// Every wait after the encoder has ended is bounded: something it left behind
/// may hold its pipes open, and must not keep the job alive or deaf to cancel.
async fn supervise<Reading>(
    mut child: Child,
    tree: &ProcessTree,
    cancellation: &CancellationToken,
    read_stdout: impl FnOnce(ChildStdout) -> Reading,
) -> Result<Ended, ConversionError>
where
    Reading: Future<Output = ()> + Send + 'static,
{
    let stdout = child.stdout.take().ok_or_else(|| {
        ConversionError::new(
            ConversionErrorCode::EngineFailed,
            "Conversion progress is unavailable",
            "The local engine did not provide its progress channel.",
        )
    })?;
    let stderr = child.stderr.take().ok_or_else(|| {
        ConversionError::new(
            ConversionErrorCode::EngineFailed,
            "Conversion diagnostics are unavailable",
            "The local engine did not provide its diagnostic channel.",
        )
    })?;
    let mut progress_task = tokio::spawn(read_stdout(stdout));
    let mut stderr_task = tokio::spawn(read_limited(stderr, STDERR_LIMIT));

    let (was_canceled, status) = tokio::select! {
        result = child.wait() => (false, result),
        () = cancellation.cancelled() => {
            tree.stop(false);
            let status = match timeout(PROCESS_EXIT_TIMEOUT, child.wait()).await {
                Ok(result) => result,
                Err(_) => {
                    tree.stop(true);
                    let _ = child.kill().await;
                    child.wait().await
                }
            };
            (true, status)
        }
    };

    tree.sweep(false);
    let mut stderr = Vec::new();
    let mut drained = drain(&mut progress_task, &mut stderr_task, &mut stderr).await;
    if !drained {
        tree.sweep(true);
        drained = drain(&mut progress_task, &mut stderr_task, &mut stderr).await;
    }
    if !drained {
        progress_task.abort();
        stderr_task.abort();
    }

    let status = status.map_err(|error| {
        ConversionError::new(
            ConversionErrorCode::EngineFailed,
            "Conversion process was interrupted",
            "The local media engine stopped unexpectedly.",
        )
        .with_details(error.to_string())
    })?;
    Ok(Ended {
        was_canceled: was_canceled || cancellation.is_cancelled(),
        status,
        stderr,
    })
}

/// Read what is still in the pipes. False when someone still holds one open.
async fn drain(
    progress: &mut JoinHandle<()>,
    diagnostics: &mut JoinHandle<Vec<u8>>,
    stderr: &mut Vec<u8>,
) -> bool {
    timeout(PIPE_DRAIN_TIMEOUT, async {
        if !progress.is_finished() {
            let _ = progress.await;
        }
        *stderr = diagnostics.await.unwrap_or_default();
    })
    .await
    .is_ok()
}

fn start_error(error: StartError) -> ConversionError {
    match error {
        StartError::Failed(error) => ConversionError::new(
            ConversionErrorCode::EngineFailed,
            "Conversion could not start",
            "The local media engine could not start this job.",
        )
        .with_details(error.to_string()),
        #[cfg(windows)]
        StartError::Uncontrolled(error) => ConversionError::new(
            ConversionErrorCode::EngineFailed,
            "Not safe to start",
            "Windows did not let Morflo keep control of the encoder, so nothing was started. If another program opened Morflo, open it from the Start menu and try again.",
        )
        .with_details(error.to_string()),
    }
}

async fn execute_stage(
    context: &Execution<'_>,
    stage: &ConversionStage,
) -> Result<ExecutionResult, ConversionError> {
    let mut command = crate::engine_process::engine_command(&context.engine.media()?.ffmpeg);
    command
        .args(&stage.args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    let (child, tree) = ProcessTree::start(&mut command).map_err(start_error)?;
    let progress = context.progress.clone();
    let job_id = context.job_id().to_owned();
    let (phase, duration) = (stage.phase, stage.duration_seconds);
    let (start, span) = (stage.progress_start, stage.progress_span);
    let Ended {
        was_canceled,
        status,
        stderr,
    } = supervise(child, &tree, context.cancellation, move |stdout| {
        read_progress(stdout, progress, job_id, phase, duration, start, span)
    })
    .await?;

    if was_canceled {
        return Ok(ExecutionResult::Canceled);
    }
    if !status.success() {
        return Err(map_engine_failure(
            &stderr,
            &context.source.path,
            &context.output.partial_path,
            &context.plan.temporary_paths,
        ));
    }
    Ok(ExecutionResult::Completed)
}

/// A digest of a finished file. Images only: they are small enough to read.
///
/// Nothing when it is canceled. The file is closed again before this returns.
pub async fn fingerprint(
    path: &std::path::Path,
    cancellation: &CancellationToken,
) -> Option<String> {
    let path = path.to_path_buf();
    let cancellation = cancellation.clone();
    tokio::task::spawn_blocking(move || digest(std::fs::File::open(path).ok()?, &cancellation))
        .await
        .ok()
        .flatten()
}

fn digest(mut file: impl std::io::Read, cancellation: &CancellationToken) -> Option<String> {
    let mut digest = Sha256::new();
    let mut chunk = vec![0; 64 * 1024];
    while !cancellation.is_cancelled() {
        match file.read(&mut chunk) {
            Ok(0) => return Some(format!("{:x}", digest.finalize())),
            Ok(length) => digest.update(&chunk[..length]),
            Err(error) if error.kind() == std::io::ErrorKind::Interrupted => {}
            Err(_) => return None,
        }
    }
    None
}

/// Inspect a finished partial file and confirm it is what the plan promised.
///
/// A preview runs this too, so it never shows a size or a picture from a file
/// the real conversion would have rejected.
pub async fn verify_output(
    engine: &EngineRuntime,
    plan: &ConversionPlan,
    output: &ReservedOutput,
    cancellation: &CancellationToken,
) -> Result<InspectedSource, ConversionError> {
    let inspected =
        probe::inspect_unless_canceled(engine, &output.partial_path, cancellation).await?;
    if let Some(limit) = &plan.size_limit {
        limit.check_bytes(inspected.media.size_bytes)?;
    }
    let expected_kind = match plan.output_format {
        OutputFormat::Mp4 | OutputFormat::Webm => MediaKind::Video,
        OutputFormat::Png
        | OutputFormat::Jpeg
        | OutputFormat::Webp
        | OutputFormat::Avif
        | OutputFormat::Ico
        | OutputFormat::Gif => MediaKind::Image,
    };
    if inspected.media.kind != expected_kind
        || !matches_expected_format(&inspected, plan.output_format)
    {
        return Err(ConversionError::new(
            ConversionErrorCode::EngineFailed,
            "The converted output could not be verified",
            "Morflo removed the incomplete temporary result and did not publish it.",
        )
        .with_details(format!(
            "Expected {:?}; detected container '{}' with codec '{}'.",
            plan.output_format,
            inspected.format_name,
            inspected.primary_codec.as_deref().unwrap_or("unknown")
        )));
    }
    Ok(inspected)
}

/// Confirm a published file really is the format that was asked for.
///
/// Morflo has two inspectors and they name containers differently: FFprobe
/// reports demuxer names such as `png_pipe`, while the built-in image engine
/// reports the decoded container directly as `png`. Both vocabularies are
/// accepted here rather than making one engine imitate the other's labels,
/// which would hide which inspector actually produced the evidence.
fn matches_expected_format(source: &InspectedSource, format: OutputFormat) -> bool {
    let names = source.format_name.split(',').collect::<Vec<_>>();
    let codec = source.primary_codec.as_deref();
    match format {
        OutputFormat::Png => {
            names.iter().any(|name| matches!(*name, "png_pipe" | "png")) && codec == Some("png")
        }
        OutputFormat::Jpeg => {
            names
                .iter()
                .any(|name| matches!(*name, "image2" | "jpeg_pipe" | "jpeg"))
                && codec == Some("mjpeg")
        }
        OutputFormat::Webp => {
            names
                .iter()
                .any(|name| matches!(*name, "webp_pipe" | "webp"))
                && codec == Some("webp")
        }
        OutputFormat::Avif => {
            (names.contains(&"avif") || names.contains(&"mov") || names.contains(&"mp4"))
                && codec == Some("av1")
        }
        OutputFormat::Ico => names.contains(&"ico") && matches!(codec, Some("png" | "bmp" | "ico")),
        OutputFormat::Mp4 => {
            names.iter().any(|name| matches!(*name, "mov" | "mp4")) && codec == Some("h264")
        }
        OutputFormat::Webm => {
            names
                .iter()
                .any(|name| matches!(*name, "matroska" | "webm"))
                && codec == Some("vp9")
        }
        OutputFormat::Gif => names.contains(&"gif") && codec == Some("gif"),
    }
}

async fn read_progress(
    stdout: impl AsyncRead + Unpin,
    progress_sink: ProgressSink,
    job_id: String,
    phase: JobPhase,
    duration_seconds: Option<f64>,
    progress_start: f64,
    progress_span: f64,
) {
    let mut lines = BufReader::new(stdout).lines();
    let mut parser = crate::progress::ProgressParser::new(duration_seconds);
    while let Ok(Some(line)) = lines.next_line().await {
        if let Some(progress) = parser.push_line(&line)
            && phase != JobPhase::FittingSize
        {
            let mut event = JobProgressEvent::state(&job_id, JobStatus::Running, phase);
            event.progress = Some((progress_start + progress * progress_span).clamp(0.0, 1.0));
            progress_sink.emit(event);
        }
    }
}

async fn read_limited(mut input: impl AsyncRead + Unpin, limit: usize) -> Vec<u8> {
    let mut retained = Vec::new();
    let mut chunk = [0_u8; 4_096];
    loop {
        match input.read(&mut chunk).await {
            Ok(0) | Err(_) => break,
            Ok(read) => {
                retained.extend_from_slice(&chunk[..read]);
                if retained.len() > limit {
                    retained.drain(..retained.len() - limit);
                }
            }
        }
    }
    retained
}

fn map_engine_failure(
    stderr: &[u8],
    source: &Path,
    partial: &Path,
    temporary_paths: &[PathBuf],
) -> ConversionError {
    let raw = String::from_utf8_lossy(stderr);
    let lower = raw.to_ascii_lowercase();
    let (code, title, message) = if lower.contains("no space left on device") {
        (
            ConversionErrorCode::InsufficientSpace,
            "Not enough free space",
            "Free some space or choose another output folder, then try again.",
        )
    } else if lower.contains("permission denied") || lower.contains("access is denied") {
        (
            ConversionErrorCode::PermissionDenied,
            "The output could not be written",
            "Check the destination permissions or choose another folder.",
        )
    } else if lower.contains("unknown encoder") || lower.contains("encoder not found") {
        (
            ConversionErrorCode::UnsupportedCodec,
            "The required codec is unavailable",
            "The detected local media engine cannot create this result.",
        )
    } else if lower.contains("invalid data") || lower.contains("corrupt") {
        (
            ConversionErrorCode::DamagedInput,
            "The source could not be decoded",
            "The file appears incomplete or damaged.",
        )
    } else {
        (
            ConversionErrorCode::EngineFailed,
            "Conversion did not finish",
            "The local media engine stopped before a valid output was ready.",
        )
    };
    let source_name = source
        .file_name()
        .map(|value| value.to_string_lossy().into_owned())
        .unwrap_or_else(|| "source".to_owned());
    let mut details = raw.replace(
        source.to_string_lossy().as_ref(),
        &format!("<source>/{source_name}"),
    );
    details = details.replace(partial.to_string_lossy().as_ref(), "<temporary-output>");
    for temporary in temporary_paths {
        details = details.replace(temporary.to_string_lossy().as_ref(), "<temporary-output>");
    }
    ConversionError::new(code, title, message)
        .with_details(details.chars().take(8_000).collect::<String>())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::{CollisionPolicy, DestinationMode, MediaFile, MediaWarning};

    /// A disk that needs its time for every chunk.
    struct SlowDisk(std::fs::File);

    impl std::io::Read for SlowDisk {
        fn read(&mut self, buffer: &mut [u8]) -> std::io::Result<usize> {
            std::thread::sleep(Duration::from_millis(40));
            self.0.read(buffer)
        }
    }

    #[tokio::test]
    async fn canceling_stops_the_reading_of_a_large_partial_file_and_lets_it_be_removed() {
        let directory = tempfile::tempdir().expect("temporary test directory");
        let source = directory.path().join("harbour.png");
        std::fs::write(&source, b"original").unwrap();
        let output = crate::output::OutputReservations::default()
            .reserve(
                &source,
                OutputFormat::Png,
                DestinationMode::Same,
                None,
                CollisionPolicy::Suffix,
            )
            .expect("reserve an output");
        // Reading all of it would take more than ten seconds.
        std::fs::write(&output.partial_path, vec![7; 20 * 1024 * 1024]).unwrap();
        let file = SlowDisk(std::fs::File::open(&output.partial_path).unwrap());
        let cancellation = CancellationToken::new();
        let stop = cancellation.clone();
        let reading = tokio::task::spawn_blocking(move || digest(file, &stop));
        tokio::time::sleep(Duration::from_millis(200)).await;
        assert!(!reading.is_finished());

        cancellation.cancel();
        let found = timeout(Duration::from_secs(1), reading)
            .await
            .expect("it stops between two chunks")
            .unwrap();
        assert_eq!(found, None);
        output.cleanup_partial();
        assert!(!output.partial_path.exists());
        assert_eq!(std::fs::read(&source).unwrap(), b"original");
    }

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
    fn validates_probe_format_against_requested_output() {
        assert!(matches_expected_format(
            &inspected("png_pipe", "png"),
            OutputFormat::Png
        ));
        assert!(!matches_expected_format(
            &inspected("png_pipe", "png"),
            OutputFormat::Jpeg
        ));
        assert!(matches_expected_format(
            &inspected("matroska,webm", "vp9"),
            OutputFormat::Webm
        ));
        assert!(matches_expected_format(
            &inspected("image2", "mjpeg"),
            OutputFormat::Jpeg
        ));
        assert!(!matches_expected_format(
            &inspected("image2", "png"),
            OutputFormat::Jpeg
        ));
    }

    /// It fails at once, and leaves a child that holds its pipes for a while.
    #[cfg(windows)]
    fn encoder_with_a_straggler(seconds: u32) -> tokio::process::Command {
        let mut command = crate::engine_process::engine_command(Path::new("cmd.exe"));
        command
            .args(["/D", "/C"])
            .arg(format!(
                r"echo broken 1>&2 & start /b %SystemRoot%\System32\ping.exe -n {} 127.0.0.1 & exit 3",
                seconds + 1
            ))
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true);
        command
    }

    #[cfg(windows)]
    #[tokio::test]
    async fn an_encoder_that_leaves_a_child_behind_still_ends_the_job() {
        let started = std::time::Instant::now();
        let (child, tree) =
            ProcessTree::start(&mut encoder_with_a_straggler(20)).expect("start it");
        let ended = supervise(
            child,
            &tree,
            &CancellationToken::new(),
            async |mut stdout| {
                let _ = stdout.read_to_end(&mut Vec::new()).await;
            },
        )
        .await
        .expect("it ends");
        assert_eq!(ended.status.code(), Some(3));
        assert!(!ended.was_canceled);
        assert!(String::from_utf8_lossy(&ended.stderr).contains("broken"));
        assert!(started.elapsed() < Duration::from_secs(5));
    }

    #[cfg(feature = "real-engine")]
    #[tokio::test]
    #[ignore = "requires a compatible real FFmpeg/ffprobe pair"]
    async fn real_process_tree_cancellation_stops_the_encoder_promptly() {
        let engine = crate::engine::EngineService::new()
            .runtime()
            .await
            .expect("discover compatible real engine");
        let tools = engine
            .media()
            .expect("a real engine run requires the media tools");
        let mut command = crate::engine_process::engine_command(&tools.ffmpeg);
        command
            .args([
                "-hide_banner",
                "-loglevel",
                "error",
                "-nostdin",
                "-re",
                "-f",
                "lavfi",
                "-i",
                "testsrc2=s=1280x720:r=30:d=120",
                "-c:v",
                "libvpx-vp9",
                "-f",
                "null",
                "-",
            ])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .kill_on_drop(true);
        let (mut child, tree) =
            ProcessTree::start(&mut command).expect("spawn cancellable real encoder");
        tokio::time::sleep(Duration::from_millis(350)).await;

        let started = std::time::Instant::now();
        tree.stop(false);
        let status = match timeout(Duration::from_secs(2), child.wait()).await {
            Ok(result) => result.expect("wait for canceled encoder"),
            Err(_) => {
                tree.stop(true);
                let _ = child.kill().await;
                panic!("real encoder did not stop within two seconds");
            }
        };
        assert!(!status.success());
        let elapsed = started.elapsed();
        eprintln!("cancellation_ms={}", elapsed.as_millis());
        assert!(elapsed < Duration::from_secs(2));
    }
}
