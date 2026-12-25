//! End-to-end evidence that Morflo works with no media engine installed.
//!
//! Every test here runs against `EngineRuntime::native_only`, which is the
//! exact runtime a computer with no FFmpeg receives. Nothing is mocked and no
//! external process is available to these tests, so a pass means the built-in
//! image engine really carried the journey: inspection, planning, encoding,
//! collision-safe naming, and verification of the published file.
//!
//! Unlike `real_engine.rs`, this file is not feature-gated. It must run
//! everywhere, because "works without an engine" is the property under test.

use std::path::{Path, PathBuf};

use image::{DynamicImage, Rgb, RgbImage, Rgba, RgbaImage};
use morflo_lib::{
    domain::{
        AnimationPolicy, CollisionPolicy, ConversionError, ConversionSettings, DestinationMode,
        EngineSource, GifPreset, GifSettings, ImageSettings, LoopBehavior, MediaKind,
        MetadataPolicy, OutputFormat, Quality, ResizeMode, Resolution, VideoSettings,
    },
    engine::EngineRuntime,
    image_engine,
    output::{OutputReservations, ReservedOutput},
    planner::{ConversionProgram, plan_conversion},
    probe::inspect_path,
};
use sha2::{Digest as _, Sha256};
use tempfile::tempdir;
use tokio_util::sync::CancellationToken;

/// The runtime a computer with no media engine actually gets.
fn engine_free_runtime() -> EngineRuntime {
    EngineRuntime::native_only("No development or system engine pair was found".to_owned())
}

fn settings(output_format: OutputFormat) -> ConversionSettings {
    ConversionSettings {
        image: ImageSettings {
            max_output_bytes: None,
            output_format,
            quality: Quality::Balanced,
            resize_mode: ResizeMode::Original,
            width: None,
            height: None,
            percentage: None,
            background: "#F5F1E8".to_owned(),
            metadata: MetadataPolicy::Remove,
            animation: AnimationPolicy::Ask,
            incomplete: morflo_lib::domain::IncompletePolicy::Ask,
        },
        video: VideoSettings {
            max_output_bytes: None,
            output_format: OutputFormat::Mp4,
            resolution: Resolution::Original,
            quality: Quality::Balanced,
            metadata: MetadataPolicy::Preserve,
        },
        gif: GifSettings {
            preset: GifPreset::Web,
            start_seconds: 0.0,
            end_seconds: 2.0,
            width: 480,
            fps: 12,
            quality: Quality::Balanced,
            r#loop: LoopBehavior::Forever,
        },
        destination: DestinationMode::Same,
        destination_path: None,
        collision_policy: CollisionPolicy::Suffix,
    }
}

fn write_png(directory: &Path, name: &str, image: DynamicImage) -> PathBuf {
    let path = directory.join(name);
    image.save(&path).expect("write source fixture");
    path
}

fn digest(path: &Path) -> String {
    let bytes = std::fs::read(path).expect("read file for hashing");
    let mut hasher = Sha256::new();
    hasher.update(&bytes);
    format!("{:x}", hasher.finalize())
}

/// Run the whole engine-free journey for one source and return the published
/// file, mirroring what the job manager does around the same calls.
async fn convert_without_a_media_engine(
    source: &Path,
    settings: &ConversionSettings,
) -> Result<PathBuf, ConversionError> {
    let engine = engine_free_runtime();
    let inspected = inspect_path(&engine, source).await?;
    let outputs = OutputReservations::default();
    let reservation = outputs.reserve(
        &inspected.path,
        settings.image.output_format,
        settings.destination,
        settings.destination_path.as_deref(),
        settings.collision_policy,
    )?;
    let mut plan = plan_conversion(&engine, &inspected, settings, &reservation)?;
    loop {
        let ConversionProgram::Native(task) = &plan.program else {
            panic!("a machine without a media engine must plan a built-in conversion");
        };
        image_engine::convert(task, &CancellationToken::new())?;
        let Some(limit) = &mut plan.size_limit else {
            break;
        };
        match limit.check_file(&reservation.partial_path) {
            Ok(()) => break,
            Err(error) => {
                if !limit.retry(&mut plan.program, plan.output_format) {
                    reservation.cleanup_partial();
                    return Err(error);
                }
            }
        }
    }

    // The job manager verifies the published bytes before finalizing. Do the
    // same here so the test proves the file is really the requested format.
    let published = inspect_path(&engine, &reservation.partial_path).await?;
    assert_eq!(published.media.kind, MediaKind::Image);

    let final_path = reservation.final_path.clone();
    reservation.finalize()?;
    Ok(final_path)
}

#[tokio::test]
async fn a_png_becomes_a_jpeg_with_no_media_engine_installed() {
    let directory = tempdir().expect("temporary test directory");
    let source = write_png(
        directory.path(),
        "holiday.png",
        DynamicImage::ImageRgb8(RgbImage::from_pixel(320, 200, Rgb([18, 140, 210]))),
    );
    let source_digest = digest(&source);

    let published = convert_without_a_media_engine(&source, &settings(OutputFormat::Jpeg))
        .await
        .expect("engine-free JPEG conversion");

    assert_eq!(published.file_name().unwrap(), "holiday.jpg");
    let decoded = image::open(&published).expect("decode published JPEG");
    assert_eq!((decoded.width(), decoded.height()), (320, 200));
    assert_eq!(
        digest(&source),
        source_digest,
        "the source file must be byte-identical after conversion"
    );
}

#[tokio::test]
async fn a_favicon_is_created_with_no_media_engine_installed() {
    let directory = tempdir().expect("temporary test directory");
    let source = write_png(
        directory.path(),
        "mark.png",
        DynamicImage::ImageRgba8(RgbaImage::from_pixel(512, 512, Rgba([240, 90, 40, 255]))),
    );

    let published = convert_without_a_media_engine(&source, &settings(OutputFormat::Ico))
        .await
        .expect("engine-free ICO conversion");

    let bytes = std::fs::read(&published).expect("read published ICO");
    assert_eq!(&bytes[0..4], &[0, 0, 1, 0], "ICO header");
    assert_eq!(
        u16::from_le_bytes([bytes[4], bytes[5]]),
        image_engine::ICO_SIZES.len() as u16,
        "the favicon must carry every declared size"
    );
}

#[tokio::test]
async fn a_jpeg_can_be_compressed_and_shared_without_touching_its_source() {
    let directory = tempdir().expect("temporary test directory");
    let source = directory.path().join("photo.jpg");
    let image = RgbImage::from_fn(2400, 1800, |x, y| {
        Rgb([
            (x.wrapping_mul(13).wrapping_add(y.wrapping_mul(7)) % 256) as u8,
            (x.wrapping_mul(3).wrapping_add(y.wrapping_mul(17)) % 256) as u8,
            (x.wrapping_add(y.wrapping_mul(11)) % 256) as u8,
        ])
    });
    let file = std::fs::File::create(&source).expect("create synthetic JPEG");
    image::codecs::jpeg::JpegEncoder::new_with_quality(file, 98)
        .encode_image(&image)
        .expect("encode detailed source JPEG");
    let source_digest = digest(&source);

    let mut smaller = settings(OutputFormat::Jpeg);
    smaller.image.quality = Quality::Smaller;
    let compressed = convert_without_a_media_engine(&source, &smaller)
        .await
        .expect("same-format JPEG compression without FFmpeg");
    assert_eq!(compressed.file_name().unwrap(), "photo (2).jpg");
    let decoded = image::open(&compressed).expect("decode compressed JPEG");
    assert_eq!((decoded.width(), decoded.height()), (2400, 1800));
    assert!(
        std::fs::metadata(&compressed).unwrap().len() < std::fs::metadata(&source).unwrap().len(),
        "this detailed high-quality fixture should shrink; this is not a general size guarantee"
    );

    let mut sharing = settings(OutputFormat::Jpeg);
    sharing.image.resize_mode = ResizeMode::Contain;
    sharing.image.width = Some(1920);
    sharing.image.height = Some(1920);
    let shared = convert_without_a_media_engine(&source, &sharing)
        .await
        .expect("sharing resize without FFmpeg");
    let decoded = image::open(&shared).expect("decode sharing JPEG");
    assert_eq!((decoded.width(), decoded.height()), (1920, 1440));
    assert_eq!(digest(&source), source_digest);
    assert!(directory.path().read_dir().unwrap().all(|entry| {
        !entry
            .unwrap()
            .file_name()
            .to_string_lossy()
            .contains(".morflo-part")
    }));
}

#[tokio::test]
async fn an_existing_output_is_never_overwritten_without_a_media_engine() {
    let directory = tempdir().expect("temporary test directory");
    let source = write_png(
        directory.path(),
        "collision.png",
        DynamicImage::ImageRgb8(RgbImage::from_pixel(40, 40, Rgb([200, 30, 30]))),
    );
    let sentinel = directory.path().join("collision.jpg");
    std::fs::write(&sentinel, b"pre-existing file").expect("write collision sentinel");
    let sentinel_digest = digest(&sentinel);

    let published = convert_without_a_media_engine(&source, &settings(OutputFormat::Jpeg))
        .await
        .expect("engine-free conversion beside an existing output");

    assert_eq!(published.file_name().unwrap(), "collision (2).jpg");
    assert_eq!(
        digest(&sentinel),
        sentinel_digest,
        "the pre-existing output must stay byte-identical"
    );
}

#[tokio::test]
async fn smaller_png_processing_preserves_every_alpha_value() {
    let directory = tempdir().expect("temporary test directory");
    let pixels = RgbaImage::from_fn(32, 32, |x, y| Rgba([120, 90, 180, ((x + y) * 4) as u8]));
    let source = write_png(
        directory.path(),
        "transparent.png",
        DynamicImage::ImageRgba8(pixels.clone()),
    );
    let source_digest = digest(&source);
    let mut smaller = settings(OutputFormat::Png);
    smaller.image.quality = Quality::Smaller;
    let published = convert_without_a_media_engine(&source, &smaller)
        .await
        .expect("alpha-safe PNG processing without FFmpeg");
    assert_eq!(published.file_name().unwrap(), "transparent (2).png");
    assert_eq!(image::open(&published).unwrap().to_rgba8(), pixels);
    assert_eq!(digest(&source), source_digest);
}

#[tokio::test]
async fn a_transparent_source_is_flattened_onto_the_chosen_background() {
    let directory = tempdir().expect("temporary test directory");
    let mut rgba = RgbaImage::from_pixel(32, 32, Rgba([0, 0, 0, 0]));
    for x in 12..20 {
        for y in 12..20 {
            rgba.put_pixel(x, y, Rgba([20, 190, 60, 255]));
        }
    }
    let source = write_png(directory.path(), "logo.png", DynamicImage::ImageRgba8(rgba));

    let published = convert_without_a_media_engine(&source, &settings(OutputFormat::Jpeg))
        .await
        .expect("engine-free flattening conversion");

    let decoded = image::open(&published)
        .expect("decode flattened JPEG")
        .to_rgb8();
    let corner = decoded.get_pixel(1, 1).0;
    assert!(
        corner[0] > 235 && corner[1] > 228 && corner[2] > 210,
        "the transparent area must carry the chosen background, found {corner:?}"
    );
    let centre = decoded.get_pixel(16, 16).0;
    assert!(
        centre[1] > centre[0] && centre[1] > centre[2],
        "the opaque foreground must stay visibly green, found {centre:?}"
    );
}

#[tokio::test]
async fn a_video_is_declined_with_an_actionable_reason_not_a_crash() {
    let directory = tempdir().expect("temporary test directory");
    let video = directory.path().join("clip.mp4");
    std::fs::write(&video, b"\x00\x00\x00\x18ftypmp42 not a real sample").expect("write video");

    let engine = engine_free_runtime();
    let error = inspect_path(&engine, &video)
        .await
        .expect_err("a video cannot be inspected without a media engine");

    // A person reads the title and the message together, so the guidance is
    // asserted across both rather than against one field.
    let shown = format!("{} {}", error.title, error.message).to_lowercase();
    assert!(
        shown.contains("media engine"),
        "the failure must name what is missing, found {shown:?}"
    );
    assert!(
        !error.title.is_empty() && !error.message.is_empty(),
        "the failure must stay presentable to a person"
    );
}

#[tokio::test]
async fn keeping_metadata_is_refused_with_its_reason() {
    let directory = tempdir().expect("temporary test directory");
    let source = write_png(
        directory.path(),
        "shot.png",
        DynamicImage::ImageRgb8(RgbImage::from_pixel(24, 24, Rgb([7, 7, 7]))),
    );
    let mut requested = settings(OutputFormat::Jpeg);
    requested.image.metadata = MetadataPolicy::Preserve;

    let error = convert_without_a_media_engine(&source, &requested)
        .await
        .expect_err("the built-in engine cannot preserve metadata");

    let shown = format!("{} {}", error.title, error.message).to_lowercase();
    assert!(
        shown.contains("metadata"),
        "the refusal must name metadata, found {shown:?}"
    );
}

#[tokio::test]
async fn an_animated_source_still_requires_an_explicit_choice() {
    let directory = tempdir().expect("temporary test directory");
    let animated = directory.path().join("loop.gif");
    encode_animated_gif(&animated);

    let engine = engine_free_runtime();
    let inspected = inspect_path(&engine, &animated)
        .await
        .expect("inspect animated GIF without a media engine");
    assert_eq!(inspected.media.animated, Some(true));
    assert!(
        inspected
            .media
            .warnings
            .iter()
            .any(|warning| warning.code == "animated-input"),
        "an animated source must warn before a still conversion"
    );

    let outputs = OutputReservations::default();
    let requested = settings(OutputFormat::Png);
    let reservation = outputs
        .reserve(
            &inspected.path,
            OutputFormat::Png,
            requested.destination,
            None,
            requested.collision_policy,
        )
        .expect("reserve output");
    let error = plan_conversion(&engine, &inspected, &requested, &reservation)
        .expect_err("Morflo must not silently pick one frame");
    let shown = format!("{} {}", error.title, error.message).to_lowercase();
    assert!(
        shown.contains("animat"),
        "the refusal must name animation, found {shown:?}"
    );
}

#[test]
fn engine_free_capabilities_offer_images_and_explain_every_gap() {
    let runtime = engine_free_runtime();
    let registry = &runtime.registry;

    assert!(
        registry.engine.available,
        "a machine without FFmpeg is a working state, not an unavailable one"
    );
    assert_eq!(registry.engine.source, EngineSource::Native);
    assert!(!runtime.has_media_engine());

    for capability in &registry.outputs {
        match capability.format {
            OutputFormat::Png | OutputFormat::Jpeg | OutputFormat::Webp | OutputFormat::Ico => {
                assert!(
                    capability.available,
                    "{:?} must be offered without a media engine",
                    capability.format
                );
            }
            other => {
                assert!(
                    !capability.available,
                    "{other:?} must not be offered without a media engine"
                );
                let reason = capability
                    .reason
                    .as_deref()
                    .unwrap_or_else(|| panic!("{other:?} must explain why it is unavailable"));
                assert!(
                    reason.to_lowercase().contains("media engine"),
                    "{other:?} must name what it needs, found {reason:?}"
                );
            }
        }
    }
}

#[test]
fn asking_for_media_tools_without_them_names_what_is_missing() {
    let runtime = engine_free_runtime();
    let error = runtime
        .media()
        .expect_err("there are no media tools on this runtime");
    let shown = format!("{} {}", error.title, error.message).to_lowercase();
    assert!(shown.contains("media engine"), "found {shown:?}");
}

fn encode_animated_gif(path: &Path) {
    use image::{Delay, Frame};
    let file = std::fs::File::create(path).expect("create GIF fixture");
    let mut encoder = image::codecs::gif::GifEncoder::new(file);
    let frames = (0..3)
        .map(|index| {
            let shade = 40_u8.saturating_add((index * 60) as u8);
            Frame::from_parts(
                RgbaImage::from_pixel(16, 16, Rgba([shade, shade, shade, 255])),
                0,
                0,
                Delay::from_numer_denom_ms(100, 1),
            )
        })
        .collect::<Vec<_>>();
    encoder.encode_frames(frames).expect("encode GIF fixture");
}

/// Keep the unused-import surface honest: `ReservedOutput` is part of the
/// journey these tests exercise through `OutputReservations`.
const _: fn(&ReservedOutput) -> &Path = |output| output.partial_path.as_path();

#[tokio::test]
async fn same_format_jpeg_fits_a_byte_limit_without_changing_the_source_or_dimensions() {
    let directory = tempdir().unwrap();
    let source = directory.path().join("recompress.jpg");
    let pixels = RgbImage::from_fn(320, 240, |x, y| {
        let n = x
            .wrapping_mul(1_664_525)
            .wrapping_add(y.wrapping_mul(1_013_904_223));
        Rgb([n as u8, (n >> 8) as u8, (n >> 16) as u8])
    });
    let mut bytes = Vec::new();
    image::codecs::jpeg::JpegEncoder::new_with_quality(&mut bytes, 95)
        .encode_image(&DynamicImage::ImageRgb8(pixels))
        .unwrap();
    std::fs::write(&source, bytes).unwrap();
    let original = digest(&source);
    let baseline = convert_without_a_media_engine(&source, &settings(OutputFormat::Jpeg))
        .await
        .unwrap();
    let ceiling = std::fs::metadata(&baseline).unwrap().len() * 2 / 3;
    let mut requested = settings(OutputFormat::Jpeg);
    requested.image.max_output_bytes = Some(ceiling);
    let result = convert_without_a_media_engine(&source, &requested)
        .await
        .unwrap();
    assert!(std::fs::metadata(&result).unwrap().len() <= ceiling);
    assert_eq!(digest(&source), original);
    assert_ne!(result, source);
    assert_ne!(result, baseline);
    let decoded = image::open(result).unwrap();
    assert_eq!((decoded.width(), decoded.height()), (320, 240));
}

#[tokio::test]
async fn an_impossible_lossless_limit_publishes_nothing_and_cleans_the_partial() {
    let directory = tempdir().unwrap();
    let source = write_png(
        directory.path(),
        "noise.png",
        DynamicImage::ImageRgb8(RgbImage::from_fn(128, 128, |x, y| {
            Rgb([x as u8, y as u8, (x * y) as u8])
        })),
    );
    let original = digest(&source);
    let mut requested = settings(OutputFormat::Png);
    requested.image.max_output_bytes = Some(1_000);
    let error = convert_without_a_media_engine(&source, &requested)
        .await
        .unwrap_err();
    assert_eq!(
        error.code,
        morflo_lib::domain::ConversionErrorCode::SizeLimitUnreachable
    );
    assert_eq!(digest(&source), original);
    assert_eq!(std::fs::read_dir(directory.path()).unwrap().count(), 1);
}

#[tokio::test]
async fn size_limits_validate_untrusted_settings_and_accept_legacy_requests() {
    use morflo_lib::size_limit::{MAX_OUTPUT_BYTES, SizeLimit};
    let directory = tempdir().unwrap();
    let path = write_png(
        directory.path(),
        "sample.png",
        DynamicImage::new_rgb8(32, 32),
    );
    let source = inspect_path(&engine_free_runtime(), &path).await.unwrap();
    let mut requested = settings(OutputFormat::Jpeg);
    let mut legacy = serde_json::to_value(&requested).unwrap();
    legacy["image"]
        .as_object_mut()
        .unwrap()
        .remove("maxOutputBytes");
    legacy["video"]
        .as_object_mut()
        .unwrap()
        .remove("maxOutputBytes");
    let legacy: ConversionSettings = serde_json::from_value(legacy).unwrap();
    assert!(
        SizeLimit::from_settings(&source, &legacy)
            .unwrap()
            .is_none()
    );
    for invalid in [0, 999, MAX_OUTPUT_BYTES + 1, u64::MAX] {
        requested.image.max_output_bytes = Some(invalid);
        assert!(SizeLimit::from_settings(&source, &requested).is_err());
    }
    requested.image.max_output_bytes = Some(1_000);
    let limit = SizeLimit::from_settings(&source, &requested)
        .unwrap()
        .unwrap();
    assert!(limit.check_bytes(1_000).is_ok());
    assert!(limit.check_bytes(1_001).is_err());
    requested.image.max_output_bytes = Some(MAX_OUTPUT_BYTES);
    assert!(SizeLimit::from_settings(&source, &requested).is_ok());
}

#[tokio::test]
async fn video_budgets_account_for_every_audio_stream_and_bound_retries() {
    use morflo_lib::{domain::JobPhase, planner::ConversionStage, size_limit::SizeLimit};
    let directory = tempdir().unwrap();
    let path = write_png(
        directory.path(),
        "source.png",
        DynamicImage::new_rgb8(32, 32),
    );
    let mut source = inspect_path(&engine_free_runtime(), &path).await.unwrap();
    source.media.kind = MediaKind::Video;
    source.media.duration_seconds = Some(10.0);
    source.media.audio_tracks = Some(2);
    let mut requested = settings(OutputFormat::Jpeg);
    requested.video.max_output_bytes = Some(1_000_000);
    let mut limit = SizeLimit::from_settings(&source, &requested)
        .unwrap()
        .unwrap();
    let mut program = ConversionProgram::Engine(vec![ConversionStage {
        args: ["-crf", "23", "-map", "0:a?", "partial.mp4"]
            .map(Into::into)
            .to_vec(),
        phase: JobPhase::Encoding,
        duration_seconds: Some(10.0),
        progress_start: 0.0,
        progress_span: 1.0,
    }]);
    limit.configure(&mut program, OutputFormat::Mp4);
    let args = &program.stages()[0].args;
    assert!(args.windows(2).any(|pair| pair == ["-b:v", "480000"]));
    assert!(args.windows(2).any(|pair| pair == ["-b:a", "120000"]));
    assert!(args.windows(2).any(|pair| pair == ["-map", "0:a?"]));
    assert!(
        !args
            .iter()
            .any(|arg| arg == "-crf" || arg == "-fs" || arg == "-t")
    );
    for _ in 0..3 {
        assert!(limit.retry(&mut program, OutputFormat::Mp4));
    }
    assert!(!limit.retry(&mut program, OutputFormat::Mp4));
    assert_eq!(program.stages()[0].args.last().unwrap(), "partial.mp4");
    for invalid in [
        None,
        Some(f64::NAN),
        Some(f64::INFINITY),
        Some(0.0),
        Some(-1.0),
    ] {
        source.media.duration_seconds = invalid;
        assert!(SizeLimit::from_settings(&source, &requested).is_err());
    }
    source.media.duration_seconds = Some(10.0);
    source.media.audio_tracks = None;
    assert!(SizeLimit::from_settings(&source, &requested).is_err());
    source.media.audio_tracks = Some(2);
    requested.video.max_output_bytes = Some(1_000);
    assert!(SizeLimit::from_settings(&source, &requested).is_err());
    requested.video.max_output_bytes = Some(1_000_000);
    requested.video.output_format = OutputFormat::Gif;
    assert!(SizeLimit::from_settings(&source, &requested).is_err());
}
