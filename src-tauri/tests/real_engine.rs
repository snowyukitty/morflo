#![cfg(feature = "real-engine")]

use std::{path::Path, process::Stdio, time::Instant};

use base64::{Engine as _, engine::general_purpose::STANDARD as BASE64};
use morflo_lib::{
    colour_profile,
    domain::{
        AnimationPolicy, CollisionPolicy, ConversionSettings, DestinationMode, EngineSource,
        GifPreset, GifSettings, ImageSettings, LoopBehavior, MediaKind, MetadataPolicy,
        OutputFormat, Quality, ResizeMode, Resolution, VideoSettings,
    },
    engine::EngineService,
    execution::{Execution, ExecutionResult, ProgressSink, execute_plan},
    image_engine,
    outcome::{OutcomePreviews, PREVIEW_TIME_LIMIT},
    output::OutputReservations,
    planner::{ConversionPlan, plan_conversion},
    preview::{
        render_clip, render_output_poster, render_output_thumbnail, render_poster,
        render_storyboard, render_thumbnail,
    },
    probe::{inspect_added, inspect_path},
    progress::ProgressParser,
};
use tokio::process::Command;
use tokio_util::sync::CancellationToken;

fn balanced_settings(output_format: OutputFormat) -> ConversionSettings {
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

#[tokio::test]
#[ignore = "requires a compatible real ffmpeg/ffprobe pair"]
async fn automatic_and_session_engine_discovery_remain_distinct() {
    let automatic = EngineService::new()
        .runtime()
        .await
        .expect("discover a real development or system engine");
    assert!(matches!(
        automatic.registry.engine.source,
        EngineSource::Project | EngineSource::System
    ));
    let directory = automatic
        .media()
        .expect("a real engine run requires the media tools")
        .ffmpeg
        .parent()
        .expect("real ffmpeg has a parent directory")
        .to_path_buf();

    let selected = EngineService::new()
        .select_directory(directory)
        .await
        .expect("select the same real pair for this session");
    assert_eq!(selected.engine.source, EngineSource::Selected);
    assert!(selected.engine.available);
}

async fn execute_real_plan(
    engine: &morflo_lib::engine::EngineRuntime,
    plan: &ConversionPlan,
) -> Vec<f64> {
    let mut all_progress = Vec::new();
    for stage in plan.program.stages() {
        let tools = engine.media().expect("real engine media tools");
        let output = Command::new(&tools.ffmpeg)
            .args(&stage.args)
            .stdin(Stdio::null())
            .output()
            .await
            .expect("start real FFmpeg conversion stage");
        assert!(
            output.status.success(),
            "real FFmpeg conversion stage failed: {}",
            String::from_utf8_lossy(&output.stderr)
        );
        let mut parser = ProgressParser::new(stage.duration_seconds);
        all_progress.extend(
            String::from_utf8_lossy(&output.stdout)
                .lines()
                .filter_map(|line| parser.push_line(line))
                .map(|progress| stage.progress_start + progress * stage.progress_span),
        );
    }
    all_progress
}

fn video_settings(output_format: OutputFormat, resolution: Resolution) -> ConversionSettings {
    let mut settings = balanced_settings(OutputFormat::Png);
    settings.video.output_format = output_format;
    settings.video.resolution = resolution;
    settings
}

async fn run_image_conversion(
    engine: &morflo_lib::engine::EngineRuntime,
    source_path: &Path,
    output_format: OutputFormat,
) -> std::path::PathBuf {
    run_image_conversion_with_settings(engine, source_path, balanced_settings(output_format)).await
}

async fn run_image_conversion_with_settings(
    engine: &morflo_lib::engine::EngineRuntime,
    source_path: &Path,
    settings: ConversionSettings,
) -> std::path::PathBuf {
    let source = inspect_path(engine, source_path)
        .await
        .expect("inspect generated source fixture");
    let output_format = settings.image.output_format;
    let outputs = OutputReservations::default();
    let reservation = outputs
        .reserve(
            &source.path,
            output_format,
            settings.destination,
            settings.destination_path.as_deref(),
            settings.collision_policy,
        )
        .expect("reserve collision-safe output");
    let plan = plan_conversion(engine, &source, &settings, &reservation)
        .expect("build validated conversion plan");
    let _ = execute_real_plan(engine, &plan).await;

    let converted = inspect_path(engine, &reservation.partial_path)
        .await
        .expect("probe converted partial output");
    if output_format != OutputFormat::Ico {
        assert_eq!(converted.media.width, source.media.width);
        assert_eq!(converted.media.height, source.media.height);
    }
    reservation.finalize().expect("publish verified output");
    reservation.final_path.clone()
}

async fn stream_dimensions(
    engine: &morflo_lib::engine::EngineRuntime,
    path: &Path,
) -> Vec<(u32, u32)> {
    let tools = engine.media().expect("real engine media tools");
    let output = Command::new(&tools.ffprobe)
        .args([
            "-v",
            "error",
            "-select_streams",
            "v",
            "-show_entries",
            "stream=width,height",
            "-of",
            "csv=p=0",
        ])
        .arg(path)
        .stdin(Stdio::null())
        .output()
        .await
        .expect("probe image stream dimensions");
    assert!(
        output.status.success(),
        "dimension probe failed: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    String::from_utf8_lossy(&output.stdout)
        .lines()
        .filter_map(|line| {
            let mut values = line.trim().split(',');
            Some((values.next()?.parse().ok()?, values.next()?.parse().ok()?))
        })
        .collect()
}

struct VideoRun {
    path: std::path::PathBuf,
    progress: Vec<f64>,
}

async fn run_video_conversion(
    engine: &morflo_lib::engine::EngineRuntime,
    source_path: &Path,
    output_format: OutputFormat,
    resolution: Resolution,
) -> VideoRun {
    let source = inspect_path(engine, source_path)
        .await
        .expect("inspect generated video fixture");
    assert_eq!(source.media.kind, MediaKind::Video);
    let settings = video_settings(output_format, resolution);
    let outputs = OutputReservations::default();
    let reservation = outputs
        .reserve(
            &source.path,
            output_format,
            settings.destination,
            settings.destination_path.as_deref(),
            settings.collision_policy,
        )
        .expect("reserve collision-safe video output");
    let plan = plan_conversion(engine, &source, &settings, &reservation)
        .expect("build validated video plan");
    let progress = execute_real_plan(engine, &plan).await;
    assert_eq!(progress.last().copied(), Some(1.0));
    let converted = inspect_path(engine, &reservation.partial_path)
        .await
        .expect("probe converted video partial output");
    assert_eq!(converted.media.kind, MediaKind::Video);
    let source_duration = source.media.duration_seconds.expect("source duration");
    let output_duration = converted.media.duration_seconds.expect("output duration");
    assert!(
        (source_duration - output_duration).abs() <= 0.35,
        "video duration drifted from {source_duration:.3}s to {output_duration:.3}s"
    );
    reservation
        .finalize()
        .expect("publish verified video output");
    VideoRun {
        path: reservation.final_path.clone(),
        progress,
    }
}

async fn rgb_pixel_at(
    engine: &morflo_lib::engine::EngineRuntime,
    path: &Path,
    x: u32,
    y: u32,
) -> [u8; 3] {
    let filter = format!("crop=2:2:{x}:{y},scale=1:1:flags=area,format=rgb24");
    let tools = engine.media().expect("real engine media tools");
    let output = Command::new(&tools.ffmpeg)
        .args(["-hide_banner", "-loglevel", "error", "-i"])
        .arg(path)
        .args(["-vf", &filter, "-frames:v", "1", "-f", "rawvideo", "pipe:1"])
        .stdin(Stdio::null())
        .output()
        .await
        .expect("decode first output pixel");
    assert!(
        output.status.success(),
        "pixel probe failed: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    assert!(
        output.stdout.len() >= 3,
        "pixel probe returned no RGB sample"
    );
    [output.stdout[0], output.stdout[1], output.stdout[2]]
}

#[tokio::test]
#[ignore = "requires a compatible real FFmpeg/ffprobe pair"]
async fn png_to_jpeg_and_jpeg_to_png_use_real_engine() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .expect("repository root");
    let fixture_root = root.join("fixtures").join("generated");
    let run = tempfile::tempdir_in(&fixture_root).expect("create fixture-scoped run directory");
    let transparent_source = run.path().join("轉換 🧳 O'Reilly.png");
    let jpeg_source = run.path().join("warm landscape.jpg");
    std::fs::copy(
        fixture_root.join("transparent-grid.png"),
        &transparent_source,
    )
    .expect("copy transparent fixture");
    std::fs::copy(fixture_root.join("warm-landscape.jpg"), &jpeg_source)
        .expect("copy JPEG fixture");
    let original_png = std::fs::read(&transparent_source).expect("read original fixture");

    let engine = EngineService::new()
        .runtime()
        .await
        .expect("discover compatible real engine");
    let jpeg_output = run_image_conversion(&engine, &transparent_source, OutputFormat::Jpeg).await;
    let png_output = run_image_conversion(&engine, &jpeg_source, OutputFormat::Png).await;

    assert!(jpeg_output.exists());
    assert!(png_output.exists());
    let flattened = rgb_pixel_at(&engine, &jpeg_output, 0, 0).await;
    assert!(
        flattened.iter().all(|channel| *channel > 200),
        "transparent corner was not flattened onto the selected warm background: {flattened:?}"
    );
    let foreground = rgb_pixel_at(&engine, &jpeg_output, 320, 210).await;
    let color_distance = foreground
        .iter()
        .zip(flattened)
        .map(|(channel, background)| u8::abs_diff(*channel, background) as u16)
        .sum::<u16>();
    assert!(
        color_distance > 80,
        "visible foreground content was lost while flattening alpha: background={flattened:?}, foreground={foreground:?}"
    );
    assert_eq!(
        std::fs::read(&transparent_source).expect("read source after conversion"),
        original_png,
        "source bytes changed during conversion"
    );
}

/// How far two pictures are apart: the mean difference, the mean shift of green,
/// and the share of pixels that are more than ten levels off.
fn apart(left: &image::RgbImage, right: &image::RgbImage) -> (f64, f64, f64) {
    assert_eq!(left.dimensions(), right.dimensions());
    let (mut sum, mut green, mut far) = (0.0, 0.0, 0.0);
    for (from, to) in left.pixels().zip(right.pixels()) {
        let off = |channel: usize| f64::from(to[channel]) - f64::from(from[channel]);
        sum += off(0).abs() + off(1).abs() + off(2).abs();
        green += off(1);
        far += f64::from(u8::from((0..3).any(|channel| off(channel).abs() > 10.0)));
    }
    let pixels = f64::from(left.width()) * f64::from(left.height());
    (sum / pixels / 3.0, green / pixels, far / pixels)
}

/// A JPEG photo with strong red edges and a flat field, and the exact pixels in it.
async fn photo_and_its_pixels(
    engine: &morflo_lib::engine::EngineRuntime,
    folder: &Path,
) -> (std::path::PathBuf, std::path::PathBuf) {
    // Strong red stripes on the left, a flat grey field on the right.
    let drawn = folder.join("drawn.png");
    image::RgbImage::from_fn(640, 480, |x, y| {
        if x >= 320 {
            image::Rgb([140, 128, 120])
        } else if (x + y) / 9 % 2 == 0 {
            image::Rgb([216, 40, 28])
        } else {
            image::Rgb([255, 250, 240])
        }
    })
    .save(&drawn)
    .expect("write drawing");
    let photo = folder.join("photo.jpg");
    let tools = engine.media().expect("real engine media tools");
    let status = Command::new(&tools.ffmpeg)
        .args(["-v", "error", "-i"])
        .arg(&drawn)
        .args(["-pix_fmt", "yuvj420p", "-q:v", "2"])
        .arg(&photo)
        .stdin(Stdio::null())
        .status()
        .await
        .expect("write photo");
    assert!(status.success());

    // The built-in decoder shares no code with the media engine.
    let truth = image_engine::decode(&photo)
        .expect("decode photo")
        .pixels
        .to_rgb8();
    let exact = folder.join("exact.png");
    truth.save(&exact).expect("write exact pixels");
    (photo, exact)
}

#[tokio::test]
#[ignore = "requires a compatible real FFmpeg/ffprobe pair"]
async fn a_png_keeps_the_colours_of_a_jpeg_photo() {
    let run = tempfile::tempdir().expect("create run directory");
    let engine = EngineService::new()
        .runtime()
        .await
        .expect("discover compatible real engine");
    let (photo, exact) = photo_and_its_pixels(&engine, run.path()).await;
    for (name, percentage) in [("whole", None), ("half", Some(50))] {
        let mut settings = balanced_settings(OutputFormat::Png);
        if percentage.is_some() {
            settings.image.resize_mode = ResizeMode::Percentage;
            settings.image.percentage = percentage;
        }
        // The same resize of exact pixels, so only the reading of colour counts.
        let mut pictures = Vec::new();
        for path in [&exact, &photo] {
            let source = inspect_path(&engine, path).await.expect("inspect picture");
            let saved = publish(&engine, &source, &settings).await;
            pictures.push(image::open(saved).expect("read PNG").to_rgb8());
        }
        let [expected, saved] = &pictures[..] else {
            unreachable!("two pictures were saved")
        };
        let (mean, green, far) = apart(expected, saved);
        let (width, height) = saved.dimensions();
        let field = |picture: &image::RgbImage| {
            image::imageops::crop_imm(picture, width * 5 / 8, 0, width / 4, height).to_image()
        };
        let (grey, _, _) = apart(&field(expected), &field(saved));
        eprintln!("{name}: mean={mean:.3} green={green:.3} far={far:.4} grey={grey:.3}");
        assert!(mean < 0.5, "{name}: colours are {mean} levels off");
        assert!(green.abs() < 0.2, "{name}: green moved by {green}");
        assert!(far < 0.001, "{name}: {far} of the pixels are far off");
        assert!(grey < 0.2, "{name}: a flat field is {grey} levels off");
    }
}

/// Turns the stored samples of a half-size colour picture into pixels by plain sums, so
/// that nothing of the media engine's own conversion takes part in the answer.
async fn pixels_of_stored_samples(ffmpeg: &Path, picture: &Path, deep: bool) -> image::RgbImage {
    let (width, height) = (640_usize, 480_usize);
    let stored = Command::new(ffmpeg)
        .args(["-v", "error", "-i"])
        .arg(picture)
        .args(["-frames:v", "1", "-f", "rawvideo", "-pix_fmt"])
        .args([if deep { "yuv420p10le" } else { "yuv420p" }, "pipe:1"])
        .stdin(Stdio::null())
        .output()
        .await
        .expect("read samples");
    assert!(stored.status.success());
    let samples: Vec<f64> = if deep {
        let pairs = stored.stdout.chunks_exact(2);
        pairs
            .map(|pair| f64::from(u16::from_le_bytes([pair[0], pair[1]])) / 4.0)
            .collect()
    } else {
        stored.stdout.iter().copied().map(f64::from).collect()
    };
    let (half_width, half_height) = (width / 2, height / 2);
    // A colour sample lies between four pixels; each pixel mixes its four nearest.
    let near = |at: usize, end: usize| {
        let other = if at.is_multiple_of(2) {
            (at / 2).saturating_sub(1)
        } else {
            (at / 2 + 1).min(end - 1)
        };
        [(at / 2, 0.75), (other, 0.25)]
    };
    let colour = |plane: usize, x: usize, y: usize| {
        let start = width * height + plane * half_width * half_height;
        let mut sum = 0.0;
        for (row, down) in near(y, half_height) {
            for (column, across) in near(x, half_width) {
                sum += samples[start + row * half_width + column] * down * across;
            }
        }
        sum - 128.0
    };
    image::RgbImage::from_fn(640, 480, |x, y| {
        let (x, y) = (x as usize, y as usize);
        let light = 1.164_383 * (samples[y * width + x] - 16.0);
        let (blue, red) = (colour(0, x, y), colour(1, x, y));
        #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
        let level = |value: f64| value.round().clamp(0.0, 255.0) as u8;
        image::Rgb([
            level(1.596_027f64.mul_add(red, light)),
            level(0.812_968f64.mul_add(-red, 0.391_762f64.mul_add(-blue, light))),
            level(2.017_232f64.mul_add(blue, light)),
        ])
    })
}

#[tokio::test]
#[ignore = "requires a compatible real FFmpeg/ffprobe pair"]
async fn a_png_keeps_the_colours_of_lossy_webp_and_avif() {
    let run = tempfile::tempdir().expect("create run directory");
    let engine = EngineService::new()
        .runtime()
        .await
        .expect("discover compatible real engine");
    photo_and_its_pixels(&engine, run.path()).await;
    let ffmpeg = &engine.media().expect("real engine media tools").ffmpeg;
    let webp = ["-c:v", "libwebp", "-quality", "90", "-pix_fmt"];
    let avif = "-c:v libaom-av1 -still-picture 1 -cpu-used 8 -crf 10 -pix_fmt";
    let avif: Vec<_> = avif.split(' ').collect();
    for (name, encoder, pixel_format) in [
        ("lossy.webp", &webp[..], "yuv420p"),
        ("see-through.webp", &webp[..], "yuva420p"),
        ("eight-bit.avif", &avif[..], "yuv420p"),
        ("ten-bit.avif", &avif[..], "yuv420p10le"),
    ] {
        let picture = run.path().join(name);
        let status = Command::new(ffmpeg)
            .args(["-v", "error", "-i"])
            .arg(run.path().join("drawn.png"))
            .args(["-vf", "format=rgba,colorchannelmixer=aa=0.8"])
            .args(encoder)
            .arg(pixel_format)
            .arg(&picture)
            .stdin(Stdio::null())
            .status()
            .await
            .expect("write picture");
        assert!(status.success(), "{name}");
        let deep = pixel_format.ends_with("10le");
        let exact = run.path().join(format!("{name}.exact.png"));
        pixels_of_stored_samples(ffmpeg, &picture, deep)
            .await
            .save(&exact)
            .expect("write exact pixels");
        for percentage in [None, Some(50)] {
            let mut settings = balanced_settings(OutputFormat::Png);
            if percentage.is_some() {
                settings.image.resize_mode = ResizeMode::Percentage;
                settings.image.percentage = percentage;
            }
            let mut pictures = Vec::new();
            for path in [&exact, &picture] {
                let source = inspect_path(&engine, path).await.expect("inspect picture");
                let saved = publish(&engine, &source, &settings).await;
                pictures.push(image::open(saved).expect("read PNG"));
            }
            assert_eq!(
                pictures[1].color().has_alpha(),
                pixel_format == "yuva420p",
                "{name}"
            );
            let (mean, green, far) = apart(&pictures[0].to_rgb8(), &pictures[1].to_rgb8());
            eprintln!("{name} {percentage:?}: mean={mean:.3} green={green:.3} far={far:.4}");
            assert!(mean < 0.5, "{name}: colours are {mean} levels off");
            assert!(green.abs() < 0.3, "{name}: green moved by {green}");
            assert!(far < 0.001, "{name}: {far} of the pixels are far off");
        }
    }
}

#[tokio::test]
#[ignore = "requires a compatible real FFmpeg/ffprobe pair"]
async fn an_icon_keeps_the_colours_of_a_jpeg_photo() {
    let run = tempfile::tempdir().expect("create run directory");
    let engine = EngineService::new()
        .runtime()
        .await
        .expect("discover compatible real engine");
    let (photo, exact) = photo_and_its_pixels(&engine, run.path()).await;
    let mut icons = Vec::new();
    for path in [&exact, &photo] {
        let source = inspect_path(&engine, path).await.expect("inspect picture");
        let saved = publish(&engine, &source, &balanced_settings(OutputFormat::Ico)).await;
        icons.push(image::open(saved).expect("read icon").to_rgb8());
    }
    assert_eq!(icons[0].width(), 256);
    let (mean, green, far) = apart(&icons[0], &icons[1]);
    eprintln!("icon: mean={mean:.3} green={green:.3} far={far:.4}");
    assert!(mean < 0.2, "colours are {mean} levels off");
    assert!(green.abs() < 0.1, "green moved by {green}");
}

#[tokio::test]
#[ignore = "requires a compatible real FFmpeg/ffprobe pair"]
async fn a_gif_does_not_darken_its_video() {
    let run = tempfile::tempdir().expect("create run directory");
    let engine = EngineService::new()
        .runtime()
        .await
        .expect("discover compatible real engine");
    let tools = engine.media().expect("real engine media tools");
    let video = run.path().join("fields.mp4");
    // Flat fields side by side. Video rounds each of them a little up or down, so
    // only a shift of all of them together is the conversion's doing.
    let field = |index: u32| {
        let level = |step: u32| u8::try_from(40 + (index * step) % 176).expect("a level");
        image::Rgb([level(61), level(37), level(97)])
    };
    let drawn = run.path().join("fields.png");
    image::RgbImage::from_fn(480, 320, |x, _| field(x / 40))
        .save(&drawn)
        .expect("write fields");
    let status = Command::new(&tools.ffmpeg)
        .args(["-v", "error", "-loop", "1", "-i"])
        .arg(&drawn)
        .args(["-t", "1", "-r", "12", "-c:v", "libx264", "-qp", "0"])
        .args(["-vf", "scale=flags=accurate_rnd+full_chroma_int"])
        .args(["-pix_fmt", "yuv420p"])
        .arg(&video)
        .stdin(Stdio::null())
        .status()
        .await
        .expect("write video");
    assert!(status.success());
    let source = inspect_path(&engine, &video).await.expect("inspect video");
    let mut settings = balanced_settings(OutputFormat::Jpeg);
    settings.video.output_format = OutputFormat::Gif;
    settings.gif.width = 320;
    let saved = publish(&engine, &source, &settings).await;
    let saved = image::load_from_memory(&std::fs::read(saved).expect("read GIF"))
        .expect("decode GIF")
        .to_rgb8();
    let mut shift = 0.0;
    for index in 0..12 {
        let pixel = saved.get_pixel(index * 320 / 12 + 13, 160);
        for channel in 0..3 {
            shift += f64::from(pixel[channel]) - f64::from(field(index)[channel]);
        }
    }
    shift /= 36.0;
    eprintln!("GIF shift={shift:.3}");
    assert!(shift.abs() < 0.6, "all colours moved by {shift}");
}

#[tokio::test]
#[ignore = "requires a compatible real FFmpeg/ffprobe pair"]
async fn existing_output_gets_a_suffix_without_overwrite() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .expect("repository root");
    let fixture_root = root.join("fixtures").join("generated");
    let run = tempfile::tempdir_in(&fixture_root).expect("create fixture-scoped run directory");
    let source = run.path().join("collision.png");
    let existing = run.path().join("collision.jpg");
    std::fs::copy(fixture_root.join("transparent-grid.png"), &source).expect("copy source fixture");
    std::fs::write(&existing, b"existing-output-must-survive").expect("write collision sentinel");

    let engine = EngineService::new()
        .runtime()
        .await
        .expect("discover compatible real engine");
    let output = run_image_conversion(&engine, &source, OutputFormat::Jpeg).await;

    assert_eq!(
        output.file_name().and_then(|name| name.to_str()),
        Some("collision (2).jpg")
    );
    assert_eq!(
        std::fs::read(&existing).expect("read original collision file"),
        b"existing-output-must-survive"
    );
}

#[tokio::test]
#[ignore = "requires a compatible real FFmpeg/ffprobe pair"]
async fn webp_avif_and_multiresolution_ico_use_real_engine() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .expect("repository root");
    let fixture_root = root.join("fixtures").join("generated");
    let run = tempfile::tempdir_in(&fixture_root).expect("create fixture-scoped run directory");
    let transparent_source = run.path().join("transparent source.png");
    let jpeg_source = run.path().join("opaque source.jpg");
    std::fs::copy(
        fixture_root.join("transparent-grid.png"),
        &transparent_source,
    )
    .expect("copy transparent fixture");
    std::fs::copy(fixture_root.join("warm-landscape.jpg"), &jpeg_source)
        .expect("copy opaque fixture");

    let engine = EngineService::new()
        .runtime()
        .await
        .expect("discover compatible real engine");
    let webp = run_image_conversion(&engine, &transparent_source, OutputFormat::Webp).await;
    let ico_from_png = run_image_conversion(&engine, &transparent_source, OutputFormat::Ico).await;
    let ico_from_jpeg = run_image_conversion(&engine, &jpeg_source, OutputFormat::Ico).await;
    let ico_from_webp = run_image_conversion(&engine, &webp, OutputFormat::Ico).await;

    let webp_probe = inspect_path(&engine, &webp)
        .await
        .expect("probe WebP output");
    assert_eq!(webp_probe.media.has_alpha, Some(true));

    if engine.supports(OutputFormat::Avif) {
        let avif = run_image_conversion(&engine, &transparent_source, OutputFormat::Avif).await;
        let avif_roundtrip = run_image_conversion(&engine, &avif, OutputFormat::Png).await;

        let avif_probe = inspect_path(&engine, &avif)
            .await
            .expect("probe AVIF output");
        let roundtrip_probe = inspect_path(&engine, &avif_roundtrip)
            .await
            .expect("probe AVIF alpha roundtrip");
        assert_eq!(avif_probe.media.has_alpha, Some(true));
        assert!(avif_probe.alpha_stream_index.is_some());
        assert_eq!(roundtrip_probe.media.has_alpha, Some(true));
    }

    for ico in [&ico_from_png, &ico_from_jpeg, &ico_from_webp] {
        assert_eq!(
            stream_dimensions(&engine, ico).await,
            vec![(16, 16), (32, 32), (48, 48), (256, 256)]
        );
    }
}

#[tokio::test]
#[ignore = "requires a compatible real FFmpeg/ffprobe pair"]
async fn twenty_image_batch_produces_probeable_webp_outputs() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .expect("repository root");
    let fixture_root = root.join("fixtures").join("generated");
    let run = tempfile::tempdir_in(&fixture_root).expect("create fixture-scoped run directory");
    let engine = EngineService::new()
        .runtime()
        .await
        .expect("discover compatible real engine");

    for index in 1..=20 {
        let source = run.path().join(format!("batch 日本語 {index:02}.jpg"));
        std::fs::copy(fixture_root.join("warm-landscape.jpg"), &source)
            .expect("copy batch fixture");
        let output = run_image_conversion(&engine, &source, OutputFormat::Webp).await;
        let inspected = inspect_path(&engine, &output)
            .await
            .expect("probe batch WebP output");
        assert_eq!(inspected.media.width, Some(720));
        assert_eq!(inspected.media.height, Some(480));
    }
}

#[tokio::test]
#[ignore = "requires a compatible real FFmpeg/ffprobe pair"]
async fn orientation_and_animation_safety_use_real_probe_evidence() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .expect("repository root");
    let fixture_root = root.join("fixtures").join("generated");
    let run = tempfile::tempdir_in(&fixture_root).expect("create fixture-scoped run directory");
    let oriented = run.path().join("oriented.jpg");
    let animated = run.path().join("animated.png");
    std::fs::copy(fixture_root.join("exif-orientation-6.jpg"), &oriented)
        .expect("copy oriented fixture");
    std::fs::copy(fixture_root.join("animated-input.png"), &animated)
        .expect("copy animated fixture");

    let engine = EngineService::new()
        .runtime()
        .await
        .expect("discover compatible real engine");
    let oriented_probe = inspect_path(&engine, &oriented)
        .await
        .expect("inspect EXIF-oriented JPEG");
    assert_eq!(oriented_probe.media.width, Some(240));
    assert_eq!(oriented_probe.media.height, Some(360));
    let oriented_output = run_image_conversion(&engine, &oriented, OutputFormat::Png).await;
    assert_eq!(
        stream_dimensions(&engine, &oriented_output).await,
        vec![(240, 360)]
    );

    let animated_probe = inspect_path(&engine, &animated)
        .await
        .expect("inspect animated PNG");
    assert_eq!(
        animated_probe.media.animated,
        Some(true),
        "expected animated probe evidence; ffprobe={} format={} duration={:?}",
        engine
            .media()
            .expect("real engine media tools")
            .ffprobe
            .display(),
        animated_probe.format_name,
        animated_probe.media.duration_seconds
    );
    let mut settings = balanced_settings(OutputFormat::Png);
    let outputs = OutputReservations::default();
    let reservation = outputs
        .reserve(
            &animated_probe.path,
            OutputFormat::Png,
            settings.destination,
            settings.destination_path.as_deref(),
            settings.collision_policy,
        )
        .expect("reserve rejected-animation output");
    let error = plan_conversion(&engine, &animated_probe, &settings, &reservation)
        .expect_err("animation must require an explicit first-frame decision");
    reservation.cleanup_partial();
    assert_eq!(error.title, "Choose how to handle animation");

    settings.image.animation = AnimationPolicy::First;
    let still_output = run_image_conversion_with_settings(&engine, &animated, settings).await;
    let still_probe = inspect_path(&engine, &still_output)
        .await
        .expect("probe explicit first-frame output");
    assert_eq!(still_probe.media.animated, Some(false));
}

#[tokio::test]
#[ignore = "requires a compatible real FFmpeg/ffprobe pair"]
async fn curated_image_inputs_and_large_dimensions_convert() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .expect("repository root");
    let fixture_root = root.join("fixtures").join("generated");
    let run = tempfile::tempdir_in(&fixture_root).expect("create fixture-scoped run directory");
    let engine = EngineService::new()
        .runtime()
        .await
        .expect("discover compatible real engine");
    let cases = [
        ("sample.bmp", OutputFormat::Png),
        ("sample.tiff", OutputFormat::Webp),
        ("multi-resolution.ico", OutputFormat::Png),
        ("unusual-17x2049.png", OutputFormat::Webp),
        ("large-image.png", OutputFormat::Jpeg),
    ];

    for (name, output_format) in cases {
        let source = run.path().join(name);
        std::fs::copy(fixture_root.join(name), &source).expect("copy curated image fixture");
        let before = std::fs::metadata(&source)
            .expect("read source metadata")
            .len();
        let output = run_image_conversion(&engine, &source, output_format).await;
        assert!(output.exists());
        assert_eq!(
            std::fs::metadata(&source)
                .expect("read source metadata after conversion")
                .len(),
            before
        );
    }
}

#[tokio::test]
#[ignore = "requires a compatible real FFmpeg/ffprobe pair"]
async fn common_video_routes_preserve_compatible_streams_and_duration() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .expect("repository root");
    let fixture_root = root.join("fixtures").join("generated");
    let run = tempfile::tempdir_in(&fixture_root).expect("create fixture-scoped run directory");
    for name in [
        "portrait-phone.mov",
        "multi-stream.mkv",
        "short-1080p.mp4",
        "sample.webm",
        "silent-video.mp4",
        "variable-frame-rate.mkv",
    ] {
        std::fs::copy(fixture_root.join(name), run.path().join(name)).expect("copy video fixture");
    }

    let engine = EngineService::new()
        .runtime()
        .await
        .expect("discover compatible real engine");
    let mov_source = run.path().join("portrait-phone.mov");
    let mov_before = std::fs::read(&mov_source).expect("read MOV source");
    let mov = run_video_conversion(
        &engine,
        &mov_source,
        OutputFormat::Mp4,
        Resolution::Original,
    )
    .await;
    let mov_probe = inspect_path(&engine, &mov.path)
        .await
        .expect("probe MOV to MP4");
    assert_eq!(
        (mov_probe.media.width, mov_probe.media.height),
        (Some(720), Some(1280))
    );
    assert_eq!(mov_probe.media.audio_tracks, Some(1));
    assert_eq!(
        std::fs::read(&mov_source).expect("re-read MOV source"),
        mov_before
    );

    let mkv = run_video_conversion(
        &engine,
        &run.path().join("multi-stream.mkv"),
        OutputFormat::Mp4,
        Resolution::Original,
    )
    .await;
    let mkv_probe = inspect_path(&engine, &mkv.path)
        .await
        .expect("probe MKV to MP4");
    assert_eq!(mkv_probe.media.audio_tracks, Some(2));
    assert_eq!(mkv_probe.media.subtitle_tracks, Some(1));
    assert_eq!(mkv_probe.media.chapter_count, Some(2));

    let webm = run_video_conversion(
        &engine,
        &run.path().join("short-1080p.mp4"),
        OutputFormat::Webm,
        Resolution::Hd720,
    )
    .await;
    let webm_probe = inspect_path(&engine, &webm.path)
        .await
        .expect("probe MP4 to WebM");
    assert_eq!(
        (webm_probe.media.width, webm_probe.media.height),
        (Some(1280), Some(720))
    );
    assert_eq!(webm_probe.media.video_codec.as_deref(), Some("vp9"));
    assert!(
        webm.progress
            .iter()
            .any(|value| *value > 0.0 && *value < 1.0)
    );

    let webm_to_mp4 = run_video_conversion(
        &engine,
        &run.path().join("sample.webm"),
        OutputFormat::Mp4,
        Resolution::Original,
    )
    .await;
    let webm_to_mp4_probe = inspect_path(&engine, &webm_to_mp4.path)
        .await
        .expect("probe WebM to MP4");
    assert_eq!(webm_to_mp4_probe.media.video_codec.as_deref(), Some("h264"));

    let silent = run_video_conversion(
        &engine,
        &run.path().join("silent-video.mp4"),
        OutputFormat::Webm,
        Resolution::Original,
    )
    .await;
    let silent_probe = inspect_path(&engine, &silent.path)
        .await
        .expect("probe silent WebM");
    assert_eq!(silent_probe.media.audio_tracks, Some(0));

    let vfr = run_video_conversion(
        &engine,
        &run.path().join("variable-frame-rate.mkv"),
        OutputFormat::Mp4,
        Resolution::Original,
    )
    .await;
    assert!(vfr.path.exists());
}

#[tokio::test]
#[ignore = "requires a compatible real FFmpeg/ffprobe pair"]
async fn damaged_video_maps_to_a_human_error() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .expect("repository root");
    let fixture = root
        .join("fixtures")
        .join("generated")
        .join("damaged-video.mp4");
    let engine = EngineService::new()
        .runtime()
        .await
        .expect("discover compatible real engine");
    let error = inspect_path(&engine, &fixture)
        .await
        .expect_err("truncated video must not inspect successfully");
    assert_eq!(
        error.code,
        morflo_lib::domain::ConversionErrorCode::DamagedInput
    );
    assert!(!error.message.to_ascii_lowercase().contains("ffprobe"));
}

#[tokio::test]
#[ignore = "requires a compatible real FFmpeg/ffprobe pair"]
async fn bounded_media_previews_are_decodable_and_resized() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .expect("repository root");
    let fixture_root = root.join("fixtures").join("generated");
    let run = tempfile::tempdir_in(&fixture_root).expect("create fixture-scoped run directory");
    let source = fixture_root.join("short-1080p.mp4");
    let engine = EngineService::new()
        .runtime()
        .await
        .expect("discover compatible real engine");

    let thumbnail = render_thumbnail(&engine, &fixture_root.join("transparent-grid.png"))
        .await
        .expect("render a bounded image thumbnail");
    assert_eq!(thumbnail.mime_type, "image/png");
    let thumbnail_path = run.path().join("thumbnail.png");
    std::fs::write(
        &thumbnail_path,
        BASE64
            .decode(thumbnail.data_base64)
            .expect("decode thumbnail"),
    )
    .expect("write thumbnail fixture");
    let thumbnail_probe = inspect_path(&engine, &thumbnail_path)
        .await
        .expect("probe image thumbnail");
    assert_eq!(thumbnail_probe.media.kind, MediaKind::Image);
    assert_eq!(thumbnail_probe.media.width, Some(512));
    assert_eq!(thumbnail_probe.media.height, Some(336));
    assert_eq!(thumbnail_probe.media.has_alpha, Some(true));

    let poster = render_poster(&engine, &source, 1.25)
        .await
        .expect("render a bounded poster frame");
    assert_eq!(poster.mime_type, "image/jpeg");
    let poster_path = run.path().join("poster.jpg");
    std::fs::write(
        &poster_path,
        BASE64.decode(poster.data_base64).expect("decode poster"),
    )
    .expect("write poster fixture");
    let poster_probe = inspect_path(&engine, &poster_path)
        .await
        .expect("probe poster frame");
    assert_eq!(poster_probe.media.kind, MediaKind::Image);
    assert_eq!(poster_probe.media.width, Some(720));
    assert_eq!(poster_probe.media.height, Some(406));

    let storyboard_started = Instant::now();
    let storyboard = render_storyboard(&engine, &source, 3.0)
        .await
        .expect("render a bounded seven-frame moment strip");
    eprintln!(
        "seven-frame moment strip: {} ms",
        storyboard_started.elapsed().as_millis()
    );
    assert_eq!(storyboard.frames.len(), 7);
    assert_ne!(
        storyboard.frames.first().map(|frame| &frame.data_base64),
        storyboard.frames.last().map(|frame| &frame.data_base64),
        "the first and last sampled moments should be visually distinct"
    );
    for (index, frame) in storyboard
        .frames
        .iter()
        .enumerate()
        .filter(|(index, _)| *index == 0 || *index == 6)
    {
        assert_eq!(frame.mime_type, "image/jpeg");
        let frame_path = run.path().join(format!("moment-{index}.jpg"));
        std::fs::write(
            &frame_path,
            BASE64
                .decode(&frame.data_base64)
                .expect("decode moment frame"),
        )
        .expect("write moment frame");
        let frame_probe = inspect_path(&engine, &frame_path)
            .await
            .expect("probe moment frame");
        assert_eq!(frame_probe.media.kind, MediaKind::Image);
        assert_eq!(frame_probe.media.width, Some(160));
        assert_eq!(frame_probe.media.height, Some(90));
    }

    let thumbnail_source = if fixture_root.join("sample.avif").is_file() {
        fixture_root.join("sample.avif")
    } else {
        fixture_root.join("transparent-grid.png")
    };
    let output_thumbnail = render_output_thumbnail(&engine, &thumbnail_source)
        .await
        .expect("render a bounded completed-image preview");
    assert_eq!(output_thumbnail.mime_type, "image/png");
    assert!(!output_thumbnail.data_base64.is_empty());

    let output_poster = render_output_poster(&engine, &source, 0.5)
        .await
        .expect("render a bounded completed-video poster");
    assert_eq!(output_poster.mime_type, "image/jpeg");
    assert!(!output_poster.data_base64.is_empty());

    let clip = render_clip(&engine, &source, 0.0, 3.0)
        .await
        .expect("render a bounded three-second clip");
    assert_eq!(clip.mime_type, "video/mp4");
    let clip_path = run.path().join("preview.mp4");
    std::fs::write(
        &clip_path,
        BASE64
            .decode(clip.data_base64)
            .expect("decode preview clip"),
    )
    .expect("write preview clip");
    let clip_probe = inspect_path(&engine, &clip_path)
        .await
        .expect("probe preview clip");
    assert_eq!(clip_probe.media.kind, MediaKind::Video);
    assert_eq!(clip_probe.media.width, Some(640));
    assert_eq!(clip_probe.media.height, Some(360));
    let preview_duration = clip_probe.media.duration_seconds.expect("preview duration");
    assert!(
        (preview_duration - 3.0).abs() <= 0.15,
        "preview duration was {preview_duration:.3}s"
    );
}

#[tokio::test]
#[ignore = "requires a compatible real FFmpeg/ffprobe pair"]
async fn trimmed_two_stage_gif_is_animated_looped_and_probeable() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .expect("repository root");
    let fixture_root = root.join("fixtures").join("generated");
    let run = tempfile::tempdir_in(&fixture_root).expect("create fixture-scoped run directory");
    let source_path = run.path().join("high motion source.mp4");
    std::fs::copy(
        fixture_root.join("high-motion-gif-source.mp4"),
        &source_path,
    )
    .expect("copy GIF source fixture");
    let engine = EngineService::new()
        .runtime()
        .await
        .expect("discover compatible real engine");
    let source = inspect_path(&engine, &source_path)
        .await
        .expect("inspect GIF source");
    let mut settings = video_settings(OutputFormat::Gif, Resolution::Original);
    settings.gif = GifSettings {
        preset: GifPreset::Web,
        start_seconds: 0.5,
        end_seconds: 2.7,
        width: 540,
        fps: 12,
        quality: Quality::Balanced,
        r#loop: LoopBehavior::Forever,
    };
    let outputs = OutputReservations::default();
    let reservation = outputs
        .reserve(
            &source.path,
            OutputFormat::Gif,
            settings.destination,
            settings.destination_path.as_deref(),
            settings.collision_policy,
        )
        .expect("reserve GIF output");
    let plan = plan_conversion(&engine, &source, &settings, &reservation)
        .expect("build validated two-stage GIF plan");
    assert_eq!(plan.program.stages().len(), 2);
    assert_eq!(
        plan.program.stages()[0].phase,
        morflo_lib::domain::JobPhase::PreparingPalette
    );
    assert_eq!(
        plan.program.stages()[1].phase,
        morflo_lib::domain::JobPhase::Encoding
    );
    assert_eq!(plan.temporary_paths.len(), 1);

    let progress = execute_real_plan(&engine, &plan).await;
    assert!(progress.windows(2).all(|pair| pair[0] <= pair[1]));
    assert_eq!(progress.last().copied(), Some(1.0));
    plan.cleanup_temporary_paths();
    assert!(!plan.temporary_paths[0].exists());
    let gif_probe = inspect_path(&engine, &reservation.partial_path)
        .await
        .expect("probe animated GIF output");
    assert_eq!(gif_probe.media.kind, MediaKind::Image);
    assert_eq!(gif_probe.media.animated, Some(true));
    assert_eq!(gif_probe.media.width, Some(540));
    let duration = gif_probe.media.duration_seconds.expect("GIF duration");
    assert!((duration - 2.2).abs() <= 0.15);
    reservation.finalize().expect("publish verified GIF output");
    let gif_bytes = std::fs::read(&reservation.final_path).expect("read looped GIF");
    assert!(
        gif_bytes
            .windows(b"NETSCAPE2.0".len())
            .any(|window| window == b"NETSCAPE2.0"),
        "forever-loop GIF is missing its loop extension"
    );

    for fixture_name in ["portrait-phone.mov", "sample.webm"] {
        let route_source_path = run.path().join(fixture_name);
        std::fs::copy(fixture_root.join(fixture_name), &route_source_path)
            .expect("copy additional GIF route fixture");
        let route_source = inspect_path(&engine, &route_source_path)
            .await
            .expect("inspect additional GIF route source");
        let mut route_settings = video_settings(OutputFormat::Gif, Resolution::Original);
        route_settings.gif = GifSettings {
            preset: GifPreset::Chat,
            start_seconds: 0.0,
            end_seconds: 1.0,
            width: 360,
            fps: 10,
            quality: Quality::Smaller,
            r#loop: LoopBehavior::Once,
        };
        let route_reservation = outputs
            .reserve(
                &route_source.path,
                OutputFormat::Gif,
                route_settings.destination,
                route_settings.destination_path.as_deref(),
                route_settings.collision_policy,
            )
            .expect("reserve additional GIF output");
        let route_plan =
            plan_conversion(&engine, &route_source, &route_settings, &route_reservation)
                .expect("build additional GIF route plan");
        let route_progress = execute_real_plan(&engine, &route_plan).await;
        assert_eq!(route_progress.last().copied(), Some(1.0));
        route_plan.cleanup_temporary_paths();
        let route_probe = inspect_path(&engine, &route_reservation.partial_path)
            .await
            .expect("probe additional GIF route output");
        assert_eq!(route_probe.media.kind, MediaKind::Image);
        assert_eq!(route_probe.media.animated, Some(true));
        assert_eq!(route_probe.media.width, Some(360));
        route_reservation
            .finalize()
            .expect("publish additional GIF route output");
        let route_bytes =
            std::fs::read(&route_reservation.final_path).expect("read once-only GIF route output");
        assert!(
            !route_bytes
                .windows(b"NETSCAPE2.0".len())
                .any(|window| window == b"NETSCAPE2.0"),
            "once-only GIF unexpectedly includes an infinite loop extension"
        );
    }
}

async fn execute_size_limited_plan(
    engine: &morflo_lib::engine::EngineRuntime,
    plan: &mut ConversionPlan,
    path: &Path,
) -> usize {
    let mut attempts = 0;
    loop {
        execute_real_plan(engine, plan).await;
        attempts += 1;
        let limit = plan.size_limit.as_mut().expect("configured size limit");
        if limit.check_file(path).is_ok() {
            return attempts;
        }
        assert!(
            limit.retry(&mut plan.program, plan.output_format),
            "size limit was unreachable after {attempts} attempts"
        );
    }
}

#[tokio::test]
#[ignore = "requires a compatible real FFmpeg/ffprobe pair"]
async fn size_limited_images_keep_dimensions_and_fit_measured_bytes() {
    let engine = EngineService::new().runtime().await.unwrap();
    let run = tempfile::tempdir().unwrap();
    let path = run.path().join("noise.jpg");
    let pixels = image::RgbImage::from_fn(320, 240, |x, y| {
        let n = x
            .wrapping_mul(1_664_525)
            .wrapping_add(y.wrapping_mul(1_013_904_223));
        image::Rgb([n as u8, (n >> 8) as u8, (n >> 16) as u8])
    });
    pixels.save(&path).unwrap();
    let original = std::fs::read(&path).unwrap();
    let source = inspect_path(&engine, &path).await.unwrap();
    let outputs = OutputReservations::default();
    for format in [OutputFormat::Jpeg, OutputFormat::Webp, OutputFormat::Avif] {
        if !engine.supports(format) {
            assert_eq!(
                format,
                OutputFormat::Avif,
                "JPEG and WebP are required by this test"
            );
            eprintln!(
                "AVIF size-limit runtime case skipped: the probed engine has no AVIF output capability"
            );
            continue;
        }
        let baseline = run_image_conversion(&engine, &path, format).await;
        let maximum = std::fs::metadata(&baseline).unwrap().len() * 2 / 3;
        let mut settings = balanced_settings(format);
        settings.image.max_output_bytes = Some(maximum);
        let output = outputs
            .reserve(
                &path,
                format,
                DestinationMode::Same,
                None,
                CollisionPolicy::Suffix,
            )
            .unwrap();
        let mut plan = plan_conversion(&engine, &source, &settings, &output).unwrap();
        let attempts = execute_size_limited_plan(&engine, &mut plan, &output.partial_path).await;
        assert!(attempts > 1 && attempts <= 7);
        let result = inspect_path(&engine, &output.partial_path).await.unwrap();
        assert_eq!(
            (result.media.width, result.media.height),
            (source.media.width, source.media.height)
        );
        assert!(result.media.size_bytes <= maximum);
        output.finalize().unwrap();
        assert_eq!(std::fs::read(&path).unwrap(), original);
        eprintln!(
            "{format:?}: {} <= {maximum} bytes in {attempts} attempts",
            result.media.size_bytes
        );
    }
}

#[tokio::test]
#[ignore = "requires a compatible real FFmpeg/ffprobe pair"]
async fn size_limited_video_preserves_full_duration_dimensions_and_audio_tracks() {
    let engine = EngineService::new().runtime().await.unwrap();
    let run = tempfile::tempdir().unwrap();
    let path = run.path().join("two audio tracks.mp4");
    let generated = Command::new(&engine.media().unwrap().ffmpeg)
        .args([
            "-hide_banner",
            "-loglevel",
            "error",
            "-nostdin",
            "-f",
            "lavfi",
            "-i",
            "testsrc2=s=320x240:r=24:d=2",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=440:duration=2",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=880:duration=2",
            "-map",
            "0:v",
            "-map",
            "1:a",
            "-map",
            "2:a",
            "-c:v",
            "libx264",
            "-c:a",
            "aac",
        ])
        .arg(&path)
        .output()
        .await
        .unwrap();
    assert!(
        generated.status.success(),
        "{}",
        String::from_utf8_lossy(&generated.stderr)
    );
    let original = std::fs::read(&path).unwrap();
    let source = inspect_path(&engine, &path).await.unwrap();
    let outputs = OutputReservations::default();
    for format in [OutputFormat::Mp4, OutputFormat::Webm] {
        let mut settings = video_settings(format, Resolution::Original);
        settings.video.max_output_bytes = Some(80_000);
        let output = outputs
            .reserve(
                &path,
                format,
                DestinationMode::Same,
                None,
                CollisionPolicy::Suffix,
            )
            .unwrap();
        let mut plan = plan_conversion(&engine, &source, &settings, &output).unwrap();
        let attempts = execute_size_limited_plan(&engine, &mut plan, &output.partial_path).await;
        let result = inspect_path(&engine, &output.partial_path).await.unwrap();
        assert!(result.media.size_bytes <= 80_000);
        assert_eq!(result.media.audio_tracks, Some(2));
        assert_eq!(
            (result.media.width, result.media.height),
            (Some(320), Some(240))
        );
        assert!(
            (result.media.duration_seconds.unwrap() - source.media.duration_seconds.unwrap()).abs()
                < 0.15
        );
        let decoded = Command::new(&engine.media().unwrap().ffmpeg)
            .args(["-v", "error", "-i"])
            .arg(&output.partial_path)
            .args(["-map", "0:v", "-map", "0:a", "-f", "null", "-"])
            .output()
            .await
            .unwrap();
        assert!(
            decoded.status.success(),
            "{}",
            String::from_utf8_lossy(&decoded.stderr)
        );
        output.finalize().unwrap();
        assert_eq!(std::fs::read(&path).unwrap(), original);
        eprintln!(
            "{format:?}: {} <= 80000 bytes in {attempts} attempts",
            result.media.size_bytes
        );
    }
}

/// Convert the way a job does, through the shared execution path.
async fn publish(
    engine: &morflo_lib::engine::EngineRuntime,
    source: &morflo_lib::domain::InspectedSource,
    settings: &ConversionSettings,
) -> std::path::PathBuf {
    let output = OutputReservations::default()
        .reserve(
            &source.path,
            settings.image.output_format,
            settings.destination,
            None,
            settings.collision_policy,
        )
        .expect("reserve output");
    let plan = plan_conversion(engine, source, settings, &output).expect("plan");
    let result = execute_plan(&Execution {
        progress: ProgressSink::silent(),
        engine,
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
#[ignore = "requires a compatible real FFmpeg/ffprobe pair"]
async fn previews_match_what_the_media_engine_then_writes() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .expect("repository root");
    let fixture_root = root.join("fixtures").join("generated");
    let run = tempfile::tempdir_in(&fixture_root).expect("create fixture-scoped run directory");
    let engine = EngineService::new()
        .runtime()
        .await
        .expect("discover compatible real engine");
    let previews = OutcomePreviews::default();
    let mut cases = 0;
    let mut sources = 0;
    for name in [
        "warm-landscape.jpg",
        "exif-orientation-6.jpg",
        "transparent-grid.png",
        "sample.avif",
    ] {
        let fixture = fixture_root.join(name);
        if name.ends_with(".avif") && !fixture.is_file() {
            // The generator skips it on an FFmpeg build that cannot write AVIF.
            eprintln!("skipped={name}: this FFmpeg build could not create the fixture");
            continue;
        }
        let path = run.path().join(name);
        std::fs::copy(fixture, &path).expect("copy fixture");
        sources += 1;
        let source = inspect_path(&engine, &path).await.expect("inspect fixture");
        for format in [
            OutputFormat::Jpeg,
            OutputFormat::Webp,
            OutputFormat::Avif,
            OutputFormat::Png,
        ] {
            if !engine.supports(format) {
                continue;
            }
            let settings = balanced_settings(format);
            let entries = std::fs::read_dir(run.path()).expect("list").count();
            let preview = previews
                .run(
                    "match",
                    &engine,
                    &source,
                    &settings,
                    true,
                    PREVIEW_TIME_LIMIT,
                )
                .await
                .unwrap_or_else(|error| panic!("{name} to {format:?}: {error:?}"));
            assert_eq!(
                std::fs::read_dir(run.path()).expect("list").count(),
                entries,
                "a preview wrote beside the source"
            );
            let pictures = preview
                .pictures
                .unwrap_or_else(|| panic!("{name} to {format:?} has no pictures"));
            assert!(pictures.aligned, "{name} to {format:?} is misaligned");
            for asset in [&pictures.overview.before, &pictures.overview.after] {
                let bytes = BASE64.decode(&asset.data_base64).expect("base64");
                let picture = image::load_from_memory(&bytes).expect("decode picture");
                assert_eq!(
                    (picture.width(), picture.height()),
                    (preview.width, preview.height)
                );
            }
            let output = publish(&engine, &source, &settings).await;
            assert_eq!(
                std::fs::metadata(&output).expect("published").len(),
                preview.size_bytes,
                "{name} to {format:?} promised a different size"
            );
            cases += 1;
        }
    }
    eprintln!("previewed_and_published_cases={cases}");
    // JPEG, WebP and PNG are required of every supported engine.
    assert!(cases >= sources * 3 && sources >= 3);
}

#[tokio::test]
#[ignore = "requires a compatible real FFmpeg/ffprobe pair"]
async fn a_colour_profile_survives_photo_formats_through_the_media_engine() {
    let run = tempfile::tempdir().expect("temporary directory");
    let engine = EngineService::new()
        .runtime()
        .await
        .expect("discover compatible real engine");
    let profile = moxcms::ColorProfile::new_display_p3()
        .encode()
        .expect("encode a real profile");
    let kept = colour_profile::colours_only(&profile).expect("a usable profile");
    for alpha in [false, true] {
        let path = run.path().join(format!("phone-{alpha}.png"));
        let pixels = image::RgbaImage::from_fn(320, 200, |x, y| {
            image::Rgba([x as u8, y as u8, 90, if alpha { 128 } else { 255 }])
        });
        let pixels = image::DynamicImage::ImageRgba8(pixels);
        let picture = image_engine::DecodedImage {
            pixels: if alpha {
                pixels
            } else {
                pixels.to_rgb8().into()
            },
            icc_profile: Some(profile.clone()),
        };
        image_engine::encode_png(
            &picture,
            image::codecs::png::CompressionType::Fast,
            std::fs::File::create(&path).expect("create tagged source"),
        )
        .expect("write tagged source");
        let source = inspect_path(&engine, &path).await.expect("inspect source");
        for format in [OutputFormat::Webp, OutputFormat::Jpeg, OutputFormat::Png] {
            let output = publish(&engine, &source, &balanced_settings(format)).await;
            assert_eq!(
                image_engine::read_icc_profile(&output).as_ref(),
                Some(&kept),
                "{format:?} (alpha {alpha}) lost the colour profile"
            );
            let inspected = inspect_path(&engine, &output)
                .await
                .expect("still readable");
            assert_eq!(inspected.media.width, Some(320));
            if format != OutputFormat::Jpeg {
                assert_eq!(inspected.media.has_alpha, Some(alpha));
            }
        }
    }
}

/// The first part of a file, as an interrupted copy leaves it.
fn cut(source: &Path, name: &str, percent: usize) -> std::path::PathBuf {
    let bytes = std::fs::read(source).expect("read whole file");
    let path = source.with_file_name(name);
    std::fs::write(&path, &bytes[..bytes.len() * percent / 100]).expect("write cut file");
    path
}

async fn make(engine: &morflo_lib::engine::EngineRuntime, args: &[&str], path: &Path) {
    let status = Command::new(&engine.media().expect("real media tools").ffmpeg)
        .args(["-v", "error", "-y", "-f", "lavfi", "-i"])
        .args(args)
        .arg(path)
        .stdin(Stdio::null())
        .status()
        .await
        .expect("start FFmpeg");
    assert!(status.success(), "make {}", path.display());
}

const SCENE: &str = "mandelbrot=size=320x240:rate=12";

#[tokio::test]
#[ignore = "requires a compatible real ffmpeg/ffprobe pair"]
async fn a_picture_that_was_cut_short_is_never_saved_without_a_word() {
    let engine = EngineService::new().runtime().await.expect("real engine");
    let directory = tempfile::tempdir().expect("temporary directory");
    let whole = directory.path().join("whole.jpg");
    make(&engine, &[SCENE, "-frames:v", "1"], &whole).await;
    let still = directory.path().join("whole.gif");
    make(&engine, &[SCENE, "-frames:v", "1"], &still).await;

    for (whole, extension) in [(&whole, "jpg"), (&still, "gif")] {
        for percent in [20, 50, 80, 97] {
            let path = cut(whole, &format!("cut-{percent}.{extension}"), percent);
            let mut source = inspect_added(&engine, &path).await.expect("still readable");
            assert!(source.media.is_cut_short(), "{extension} at {percent}%");
            assert_eq!(source.media.warnings[0].code, "cut-short");
            source.media.animated = Some(false);

            let mut settings = balanced_settings(OutputFormat::Png);
            let outputs = OutputReservations::default();
            let reservation = outputs
                .reserve(
                    &source.path,
                    OutputFormat::Png,
                    settings.destination,
                    None,
                    settings.collision_policy,
                )
                .expect("reserve output");
            let refused = plan_conversion(&engine, &source, &settings, &reservation)
                .expect_err("nobody agreed to this");
            assert_eq!(refused.title, "Part of this picture is missing");
            settings.image.incomplete = morflo_lib::domain::IncompletePolicy::Keep;
            let plan = plan_conversion(&engine, &source, &settings, &reservation)
                .expect("someone chose what is left");
            execute_real_plan(&engine, &plan).await;
        }
    }

    // Formats no engine can finish say so when they are added.
    for (extension, codec) in [
        ("png", &["-frames:v", "1"][..]),
        ("webp", &["-frames:v", "1"]),
        ("avif", &["-frames:v", "1", "-pix_fmt", "yuv420p"]),
        ("bmp", &["-frames:v", "1"]),
    ] {
        let whole = directory.path().join(format!("whole.{extension}"));
        make(&engine, &[&[SCENE], codec].concat(), &whole).await;
        let path = cut(&whole, &format!("cut.{extension}"), 60);
        let error = inspect_added(&engine, &path)
            .await
            .expect_err("nothing usable is left");
        assert_eq!(
            error.code,
            morflo_lib::domain::ConversionErrorCode::DamagedInput,
            "{extension}"
        );
    }
}

#[tokio::test]
#[ignore = "requires a compatible real ffmpeg/ffprobe pair"]
async fn odd_but_whole_files_are_converted_without_a_word() {
    let engine = EngineService::new().runtime().await.expect("real engine");
    let directory = tempfile::tempdir().expect("temporary directory");
    let mut paths = Vec::new();
    for (extension, more) in [
        ("jpg", &[][..]),
        ("png", &[]),
        ("webp", &[]),
        ("gif", &[]),
        ("bmp", &[]),
        ("tiff", &[]),
        ("avif", &["-pix_fmt", "yuv420p"]),
    ] {
        let whole = directory.path().join(format!("whole.{extension}"));
        make(
            &engine,
            &[&[SCENE, "-frames:v", "1"], more].concat(),
            &whole,
        )
        .await;
        // A phone, a chat program or an old tool left something behind the end.
        let mut bytes = std::fs::read(&whole).expect("read whole picture");
        bytes.extend_from_slice(&[0; 700]);
        let trailing = directory.path().join(format!("trailing.{extension}"));
        std::fs::write(&trailing, bytes).expect("write trailing bytes");
        paths.extend([whole, trailing]);
    }
    let jpeg = std::fs::read(directory.path().join("whole.jpg")).expect("read JPEG");
    let endless = directory.path().join("without its end mark.jpg");
    std::fs::write(&endless, &jpeg[..jpeg.len() - 2]).expect("write JPEG");
    paths.push(endless);

    for path in paths {
        let mut source = inspect_added(&engine, &path).await.expect("whole file");
        assert!(!source.media.is_cut_short(), "{}", path.display());
        source.media.animated = Some(false);
        let settings = balanced_settings(OutputFormat::Png);
        let outputs = OutputReservations::default();
        let reservation = outputs
            .reserve(
                &source.path,
                OutputFormat::Png,
                settings.destination,
                None,
                settings.collision_policy,
            )
            .expect("reserve output");
        let plan =
            plan_conversion(&engine, &source, &settings, &reservation).expect("plan whole file");
        execute_real_plan(&engine, &plan).await;
    }
}

#[tokio::test]
#[ignore = "requires a compatible real ffmpeg/ffprobe pair"]
async fn a_video_that_ends_early_says_so_before_it_is_saved() {
    let engine = EngineService::new().runtime().await.expect("real engine");
    let directory = tempfile::tempdir().expect("temporary directory");
    for (name, more) in [
        ("whole.mp4", &["-movflags", "+faststart"][..]),
        ("whole.mkv", &[]),
        ("whole.webm", &["-c:v", "libvpx-vp9", "-cpu-used", "8"]),
    ] {
        let whole = directory.path().join(name);
        let args = [&[SCENE, "-t", "3", "-pix_fmt", "yuv420p"], more].concat();
        make(&engine, &args, &whole).await;
        let source = inspect_added(&engine, &whole).await.expect("whole video");
        assert!(!source.media.is_cut_short(), "{name}");

        let path = cut(&whole, &format!("cut-{name}"), 60);
        let source = inspect_added(&engine, &path).await.expect("still readable");
        assert_eq!(source.media.warnings[0].title, "This video ends early");
    }
    // With its index at the end, nothing can be read at all.
    let whole = directory.path().join("index-last.mp4");
    make(&engine, &[SCENE, "-t", "3", "-pix_fmt", "yuv420p"], &whole).await;
    let path = cut(&whole, "cut-index-last.mp4", 60);
    let error = inspect_added(&engine, &path).await.expect_err("no index");
    assert_eq!(
        error.code,
        morflo_lib::domain::ConversionErrorCode::DamagedInput
    );
}
