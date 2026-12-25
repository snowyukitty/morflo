//! A preview must be the conversion, minus the saving.
//!
//! These tests run the same code the window calls. They need no media engine,
//! so the property that matters most, that a previewed size is the size a
//! conversion then writes, is proven on every computer that builds Morflo.

use std::{
    path::{Path, PathBuf},
    sync::Arc,
    time::{Duration, Instant},
};

use image::{DynamicImage, Rgb, RgbImage, Rgba, RgbaImage};
use morflo_lib::{
    domain::{
        AnimationPolicy, CollisionPolicy, ConversionErrorCode, ConversionSettings, DestinationMode,
        GifPreset, GifSettings, ImageSettings, InspectedSource, LoopBehavior, MetadataPolicy,
        OutputFormat, Quality, ResizeMode, Resolution, VideoSettings,
    },
    engine::EngineRuntime,
    execution::{Execution, ExecutionResult, ProgressSink, execute_plan},
    outcome::{OutcomePreviews, PREVIEW_TIME_LIMIT},
    output::OutputReservations,
    planner::plan_conversion,
    probe::inspect_path,
};
use sha2::{Digest as _, Sha256};
use tempfile::{TempDir, tempdir};
use tokio_util::sync::CancellationToken;

fn runtime() -> EngineRuntime {
    EngineRuntime::native_only("No engine pair was found".to_owned())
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

fn photo(width: u32, height: u32) -> DynamicImage {
    DynamicImage::ImageRgb8(RgbImage::from_fn(width, height, |x, y| {
        let grain = x
            .wrapping_mul(2_654_435_761)
            .wrapping_add(y.wrapping_mul(40_503))
            >> 27;
        Rgb([
            ((x * 200 / width) + grain) as u8,
            ((y * 200 / height) + grain) as u8,
            (90 + grain) as u8,
        ])
    }))
}

async fn source(directory: &TempDir, name: &str, image: DynamicImage) -> InspectedSource {
    let path = directory.path().join(name);
    image.save(&path).expect("write source");
    inspect_path(&runtime(), &path)
        .await
        .expect("inspect source")
}

fn digest(path: &Path) -> Vec<u8> {
    Sha256::digest(std::fs::read(path).expect("read for hashing")).to_vec()
}

fn names(directory: &Path) -> Vec<String> {
    let mut names = std::fs::read_dir(directory)
        .expect("list folder")
        .map(|entry| {
            entry
                .expect("entry")
                .file_name()
                .to_string_lossy()
                .into_owned()
        })
        .collect::<Vec<_>>();
    names.sort();
    names
}

/// Convert for real, the way a job does, and return the published path.
async fn convert(source: &InspectedSource, settings: &ConversionSettings) -> PathBuf {
    let engine = runtime();
    let output = OutputReservations::default()
        .reserve(
            &source.path,
            settings.image.output_format,
            settings.destination,
            None,
            settings.collision_policy,
        )
        .expect("reserve output");
    let plan = plan_conversion(&engine, source, settings, &output).expect("plan");
    let result = execute_plan(&Execution {
        progress: ProgressSink::silent(),
        engine: &engine,
        source,
        plan: &plan,
        output: &output,
        cancellation: &CancellationToken::new(),
    })
    .await
    .expect("convert");
    assert_eq!(result, ExecutionResult::Completed);
    output.finalize().expect("publish");
    output.final_path.clone()
}

#[tokio::test]
async fn the_previewed_size_is_the_size_the_conversion_writes() {
    let directory = tempdir().expect("temporary folder");
    let source = source(&directory, "夏祭り O'Reilly 🧳.png", photo(900, 600)).await;
    let before = digest(&source.path);
    let previews = OutcomePreviews::default();

    for format in [
        OutputFormat::Jpeg,
        OutputFormat::Webp,
        OutputFormat::Png,
        OutputFormat::Ico,
    ] {
        let mut settings = settings(format);
        settings.image.resize_mode = ResizeMode::Width;
        settings.image.width = Some(640);
        let listing = names(directory.path());
        let preview = previews
            .run(
                "one",
                &runtime(),
                &source,
                &settings,
                true,
                PREVIEW_TIME_LIMIT,
            )
            .await
            .expect("preview");
        assert_eq!(
            names(directory.path()),
            listing,
            "a preview must not write beside the source"
        );
        assert!(preview.pictures.is_some());

        let published = convert(&source, &settings).await;
        assert_eq!(
            std::fs::metadata(&published).expect("published file").len(),
            preview.size_bytes,
            "{format:?} preview promised a different size"
        );
    }
    assert_eq!(digest(&source.path), before, "the source changed");
}

#[tokio::test]
async fn a_size_limit_is_honored_or_refused_before_anything_is_saved() {
    let directory = tempdir().expect("temporary folder");
    let source = source(&directory, "photo.png", photo(1_000, 700)).await;
    let previews = OutcomePreviews::default();
    for format in [OutputFormat::Jpeg, OutputFormat::Webp] {
        let mut limited = settings(format);
        limited.image.quality = Quality::Best;
        let free = previews
            .run(
                "free",
                &runtime(),
                &source,
                &limited,
                false,
                PREVIEW_TIME_LIMIT,
            )
            .await
            .expect("unlimited preview");
        limited.image.max_output_bytes = Some(free.size_bytes * 6 / 10);
        let fitted = previews
            .run(
                "fit",
                &runtime(),
                &source,
                &limited,
                false,
                PREVIEW_TIME_LIMIT,
            )
            .await
            .expect("fitted preview");
        assert!(fitted.size_bytes <= free.size_bytes * 6 / 10);
        assert!(fitted.pictures.is_none(), "only the size was asked for");

        limited.image.max_output_bytes = Some(1_000);
        let error = previews
            .run(
                "tiny",
                &runtime(),
                &source,
                &limited,
                true,
                PREVIEW_TIME_LIMIT,
            )
            .await
            .expect_err("a photo cannot fit in 1 KB");
        assert_eq!(error.code, ConversionErrorCode::SizeLimitUnreachable);
    }
    assert_eq!(names(directory.path()), ["photo.png"]);
}

#[tokio::test]
async fn a_newer_request_stops_the_older_one() {
    let directory = tempdir().expect("temporary folder");
    let large = Arc::new(source(&directory, "large.png", photo(4_000, 3_000)).await);
    let small = source(&directory, "small.png", photo(200, 150)).await;
    let previews = Arc::new(OutcomePreviews::default());

    let running = {
        let (previews, large) = (previews.clone(), large.clone());
        tokio::spawn(async move {
            previews
                .run(
                    "old",
                    &runtime(),
                    &large,
                    &settings(OutputFormat::Webp),
                    true,
                    PREVIEW_TIME_LIMIT,
                )
                .await
        })
    };
    tokio::time::sleep(Duration::from_millis(80)).await;
    let newer = previews
        .run(
            "new",
            &runtime(),
            &small,
            &settings(OutputFormat::Webp),
            true,
            PREVIEW_TIME_LIMIT,
        )
        .await
        .expect("the newer preview finishes");
    assert_eq!((newer.width, newer.height), (200, 150));
    let error = running
        .await
        .expect("join")
        .expect_err("the older preview must stop");
    assert_eq!(error.code, ConversionErrorCode::Canceled);
}

#[tokio::test]
async fn cancel_reaches_only_the_named_request_and_real_work_stops_any() {
    let directory = tempdir().expect("temporary folder");
    let large = Arc::new(source(&directory, "large.png", photo(4_000, 3_000)).await);
    for stop_any in [false, true] {
        let previews = Arc::new(OutcomePreviews::default());
        let running = {
            let (previews, large) = (previews.clone(), large.clone());
            tokio::spawn(async move {
                previews
                    .run(
                        "current",
                        &runtime(),
                        &large,
                        &settings(OutputFormat::Jpeg),
                        true,
                        PREVIEW_TIME_LIMIT,
                    )
                    .await
            })
        };
        tokio::time::sleep(Duration::from_millis(60)).await;
        previews.cancel("something else");
        assert!(!running.is_finished(), "an unrelated cancel stopped it");
        if stop_any {
            previews.cancel_any();
        } else {
            previews.cancel("current");
        }
        let error = running.await.expect("join").expect_err("must stop");
        assert_eq!(error.code, ConversionErrorCode::Canceled);
    }
}

#[tokio::test]
async fn a_preview_that_takes_too_long_gives_up_calmly() {
    let directory = tempdir().expect("temporary folder");
    let source = source(&directory, "large.png", photo(3_000, 2_000)).await;
    let started = Instant::now();
    let error = OutcomePreviews::default()
        .run(
            "slow",
            &runtime(),
            &source,
            &settings(OutputFormat::Webp),
            true,
            Duration::from_millis(1),
        )
        .await
        .expect_err("one millisecond is not enough");
    assert_eq!(error.title, "This preview took too long");
    assert!(started.elapsed() < Duration::from_secs(30));
    assert_eq!(names(directory.path()), ["large.png"]);
}

#[tokio::test]
async fn unanswered_questions_and_unavailable_choices_are_not_previewed_away() {
    let directory = tempdir().expect("temporary folder");
    let mut animated = source(&directory, "photo.png", photo(80, 60)).await;
    animated.media.animated = Some(true);
    let previews = OutcomePreviews::default();
    let error = previews
        .run(
            "animated",
            &runtime(),
            &animated,
            &settings(OutputFormat::Jpeg),
            true,
            PREVIEW_TIME_LIMIT,
        )
        .await
        .expect_err("animation needs a decision first");
    assert!(error.title.contains("animation"));

    let still = source(&directory, "still.png", photo(80, 60)).await;
    let error = previews
        .run(
            "avif",
            &runtime(),
            &still,
            &settings(OutputFormat::Avif),
            true,
            PREVIEW_TIME_LIMIT,
        )
        .await
        .expect_err("AVIF is unavailable here");
    assert_eq!(error.code, ConversionErrorCode::UnsupportedCodec);
}

#[tokio::test]
async fn transparency_shows_the_background_the_person_chose() {
    let directory = tempdir().expect("temporary folder");
    let cutout = DynamicImage::ImageRgba8(RgbaImage::from_fn(120, 90, |x, _| {
        if x < 60 {
            Rgba([0, 0, 0, 0])
        } else {
            Rgba([180, 30, 30, 255])
        }
    }));
    let source = source(&directory, "cutout.png", cutout).await;
    let mut settings = settings(OutputFormat::Jpeg);
    settings.image.background = "#3060C0".to_owned();
    let preview = OutcomePreviews::default()
        .run(
            "alpha",
            &runtime(),
            &source,
            &settings,
            true,
            PREVIEW_TIME_LIMIT,
        )
        .await
        .expect("preview");
    let pictures = preview.pictures.expect("pictures");
    let decode = |data: &str| {
        use base64::Engine as _;
        image::load_from_memory(
            &base64::engine::general_purpose::STANDARD
                .decode(data)
                .expect("base64"),
        )
        .expect("picture")
        .to_rgba8()
    };
    assert!(pictures.aligned);
    let before = decode(&pictures.overview.before.data_base64);
    let after = decode(&pictures.overview.after.data_base64);
    assert_eq!(before.get_pixel(10, 40).0[3], 0);
    let filled = after.get_pixel(10, 40).0;
    assert_eq!(filled[3], 255);
    assert!(filled[2] > 170 && filled[0] < 70, "found {filled:?}");
}
