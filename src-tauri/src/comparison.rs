//! Before and after pictures for a measured preview.
//!
//! Works on two files that already exist: the untouched source and a finished
//! encode. It never encodes a result itself, so it cannot make one look better
//! than it is. Pictures leave here as lossless PNG with their colour profile,
//! because a lossy transport would add damage the real output does not have.

use std::path::Path;

use image::{DynamicImage, codecs::png::CompressionType, imageops::FilterType};
use tokio_util::sync::CancellationToken;

use crate::{
    domain::{ConversionError, ConversionErrorCode},
    image_engine::{DecodedImage, decode, encode_png},
};

/// Longest side of the whole-picture view.
pub const OVERVIEW_EDGE: u32 = 1_280;
/// Largest close-up, in output pixels.
pub const CLOSE_UP: (u32, u32) = (960, 640);
/// Longest side of the copy used to look for fine detail.
const DETAIL_SEARCH_EDGE: u32 = 96;
/// Two shapes this close line up when one is drawn over the other.
const ASPECT_TOLERANCE: f64 = 0.01;

#[derive(Debug)]
pub struct Pair {
    pub before: Vec<u8>,
    pub after: Vec<u8>,
}

#[derive(Debug)]
pub struct Comparison {
    /// False when the result is cropped or padded, so laying one picture over
    /// the other would compare different parts of the photo.
    pub aligned: bool,
    pub overview: Pair,
    /// The busiest part of the picture at one output pixel per image pixel,
    /// where compression shows first. Absent when the overview already is that.
    pub close_up: Option<Pair>,
}

#[derive(Debug, Clone, Copy, PartialEq)]
struct Region {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

/// Compare a source with its finished encode. Blocking work.
pub fn compare(
    source: &Path,
    output: &Path,
    output_size: (u32, u32),
    cancellation: &CancellationToken,
) -> Result<Comparison, ConversionError> {
    let before = decode(source)?;
    stop_if_canceled(cancellation)?;
    let aligned = same_shape((before.pixels.width(), before.pixels.height()), output_size);
    let region = (aligned && output_size.0.max(output_size.1) > OVERVIEW_EDGE)
        .then(|| busiest_region(&before.pixels, output_size));
    let before_overview = overview(&before)?;
    stop_if_canceled(cancellation)?;
    let before_close_up = region
        .map(|region| close_up(&before, region, output_size))
        .transpose()?;
    // Release the source surface before materializing the output's.
    drop(before);
    stop_if_canceled(cancellation)?;

    let after = decode(output)?;
    stop_if_canceled(cancellation)?;
    let after_overview = overview(&after)?;
    let after_close_up = region
        .map(|region| close_up(&after, region, output_size))
        .transpose()?;

    Ok(Comparison {
        aligned,
        overview: Pair {
            before: before_overview,
            after: after_overview,
        },
        close_up: before_close_up
            .zip(after_close_up)
            .map(|(before, after)| Pair { before, after }),
    })
}

fn stop_if_canceled(cancellation: &CancellationToken) -> Result<(), ConversionError> {
    if cancellation.is_cancelled() {
        return Err(canceled());
    }
    Ok(())
}

pub fn canceled() -> ConversionError {
    ConversionError::new(
        ConversionErrorCode::Canceled,
        "Preview stopped",
        "Nothing was saved and the source stayed untouched.",
    )
}

fn same_shape(left: (u32, u32), right: (u32, u32)) -> bool {
    if [left.0, left.1, right.0, right.1].contains(&0) {
        return false;
    }
    let left = f64::from(left.0) / f64::from(left.1);
    let right = f64::from(right.0) / f64::from(right.1);
    (left / right - 1.0).abs() <= ASPECT_TOLERANCE
}

fn overview(image: &DecodedImage) -> Result<Vec<u8>, ConversionError> {
    if image.pixels.width().max(image.pixels.height()) <= OVERVIEW_EDGE {
        return png(image);
    }
    png(&DecodedImage {
        pixels: image
            .pixels
            .resize(OVERVIEW_EDGE, OVERVIEW_EDGE, FilterType::CatmullRom),
        icc_profile: image.icc_profile.clone(),
    })
}

/// Cut the same part of the photo from either picture, at output scale.
fn close_up(
    image: &DecodedImage,
    region: Region,
    output_size: (u32, u32),
) -> Result<Vec<u8>, ConversionError> {
    let (width, height) = close_up_size(output_size);
    let (full_width, full_height) = (image.pixels.width(), image.pixels.height());
    let crop_width = pixels(region.width * f64::from(full_width), full_width);
    let crop_height = pixels(region.height * f64::from(full_height), full_height);
    let x = ((region.x * f64::from(full_width)).round() as u32).min(full_width - crop_width);
    let y = ((region.y * f64::from(full_height)).round() as u32).min(full_height - crop_height);
    let cropped = image.pixels.crop_imm(x, y, crop_width, crop_height);
    let pixels = if (cropped.width(), cropped.height()) == (width, height) {
        cropped
    } else {
        cropped.resize_exact(width, height, FilterType::Lanczos3)
    };
    png(&DecodedImage {
        pixels,
        icc_profile: image.icc_profile.clone(),
    })
}

fn pixels(value: f64, limit: u32) -> u32 {
    (value.round() as u32).clamp(1, limit)
}

fn close_up_size(output_size: (u32, u32)) -> (u32, u32) {
    (
        output_size.0.clamp(1, CLOSE_UP.0),
        output_size.1.clamp(1, CLOSE_UP.1),
    )
}

fn png(image: &DecodedImage) -> Result<Vec<u8>, ConversionError> {
    let mut encoded = Vec::new();
    encode_png(image, CompressionType::Fast, &mut encoded)?;
    Ok(encoded)
}

/// Find the window with the most fine detail.
///
/// A close-up of clear sky proves nothing. Edges are summed over a small copy
/// of the picture, and the first window with the highest sum wins, so the same
/// photo always shows the same place.
fn busiest_region(image: &DynamicImage, output_size: (u32, u32)) -> Region {
    let (close_width, close_height) = close_up_size(output_size);
    let width = f64::from(close_width) / f64::from(output_size.0);
    let height = f64::from(close_height) / f64::from(output_size.1);

    let small = image
        .thumbnail(DETAIL_SEARCH_EDGE, DETAIL_SEARCH_EDGE)
        .to_luma8();
    let (columns, rows) = small.dimensions();
    let window_columns = pixels(width * f64::from(columns), columns);
    let window_rows = pixels(height * f64::from(rows), rows);

    // Summed-area table, one cell larger on each side than the small copy.
    let stride = columns as usize + 1;
    let mut sums = vec![0_u64; stride * (rows as usize + 1)];
    for row in 0..rows {
        for column in 0..columns {
            let here = small.get_pixel(column, row).0[0];
            let right = small.get_pixel((column + 1).min(columns - 1), row).0[0];
            let below = small.get_pixel(column, (row + 1).min(rows - 1)).0[0];
            let edge = u64::from(here.abs_diff(right)) + u64::from(here.abs_diff(below));
            let index = (row as usize + 1) * stride + column as usize + 1;
            sums[index] = edge + sums[index - 1] + sums[index - stride] - sums[index - stride - 1];
        }
    }
    let sum = |column: u32, row: u32| {
        let (left, top) = (column as usize, row as usize);
        let (right, bottom) = (left + window_columns as usize, top + window_rows as usize);
        sums[bottom * stride + right] + sums[top * stride + left]
            - sums[top * stride + right]
            - sums[bottom * stride + left]
    };
    let mut best = (0_u64, 0_u32, 0_u32);
    for row in 0..=rows - window_rows {
        for column in 0..=columns - window_columns {
            let total = sum(column, row);
            if total > best.0 {
                best = (total, column, row);
            }
        }
    }
    Region {
        x: (f64::from(best.1) / f64::from(columns)).min(1.0 - width),
        y: (f64::from(best.2) / f64::from(rows)).min(1.0 - height),
        width,
        height,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{GenericImageView as _, Rgb, RgbImage};
    use tempfile::tempdir;

    /// Smooth everywhere except one textured corner.
    fn landscape(width: u32, height: u32) -> DynamicImage {
        DynamicImage::ImageRgb8(RgbImage::from_fn(width, height, |x, y| {
            if x > width * 3 / 4 && y > height * 3 / 4 {
                let shade = if (x / 40 + y / 40) % 2 == 0 { 20 } else { 230 };
                Rgb([shade, shade, shade])
            } else {
                Rgb([90, 130, 180])
            }
        }))
    }

    fn open(bytes: &[u8]) -> DynamicImage {
        image::load_from_memory(bytes).expect("decode comparison picture")
    }

    #[test]
    fn a_large_photo_gets_an_overview_and_a_close_up_of_its_busiest_part() {
        let directory = tempdir().expect("temporary directory");
        let source = directory.path().join("source.png");
        let output = directory.path().join("output.jpg");
        landscape(2_400, 1_600).save(&source).expect("source");
        landscape(2_400, 1_600)
            .to_rgb8()
            .save(&output)
            .expect("output");

        let comparison =
            compare(&source, &output, (2_400, 1_600), &CancellationToken::new()).expect("compare");
        assert!(comparison.aligned);
        assert_eq!(open(&comparison.overview.before).dimensions(), (1_280, 853));
        assert_eq!(open(&comparison.overview.after).dimensions(), (1_280, 853));
        let close_up = comparison.close_up.expect("close-up");
        for bytes in [&close_up.before, &close_up.after] {
            let picture = open(bytes).to_luma8();
            assert_eq!(picture.dimensions(), CLOSE_UP);
            assert!(
                picture.get_pixel(CLOSE_UP.0 - 1, CLOSE_UP.1 - 1).0[0].abs_diff(130) > 60,
                "the close-up missed the textured corner"
            );
        }
    }

    #[test]
    fn a_smaller_result_is_compared_at_its_own_scale() {
        let directory = tempdir().expect("temporary directory");
        let source = directory.path().join("source.png");
        let output = directory.path().join("output.png");
        landscape(4_000, 3_000).save(&source).expect("source");
        landscape(2_000, 1_500).save(&output).expect("output");
        let comparison =
            compare(&source, &output, (2_000, 1_500), &CancellationToken::new()).expect("compare");
        let close_up = comparison.close_up.expect("close-up");
        assert_eq!(open(&close_up.before).dimensions(), CLOSE_UP);
        assert_eq!(open(&close_up.after).dimensions(), CLOSE_UP);
    }

    #[test]
    fn a_cropped_result_is_not_presented_as_the_same_picture() {
        let directory = tempdir().expect("temporary directory");
        let source = directory.path().join("source.png");
        let output = directory.path().join("output.png");
        landscape(3_000, 2_000).save(&source).expect("source");
        landscape(2_000, 2_000).save(&output).expect("output");
        let comparison =
            compare(&source, &output, (2_000, 2_000), &CancellationToken::new()).expect("compare");
        assert!(!comparison.aligned);
        assert!(comparison.close_up.is_none());
    }

    #[test]
    fn a_small_picture_is_shown_whole_without_enlargement() {
        let directory = tempdir().expect("temporary directory");
        let source = directory.path().join("source.png");
        landscape(300, 200).save(&source).expect("source");
        let comparison =
            compare(&source, &source, (300, 200), &CancellationToken::new()).expect("compare");
        assert_eq!(open(&comparison.overview.after).dimensions(), (300, 200));
        assert!(comparison.close_up.is_none());
    }

    #[test]
    fn a_plain_picture_and_a_one_pixel_strip_still_have_a_region() {
        let plain = DynamicImage::ImageRgb8(RgbImage::from_pixel(3_000, 1, Rgb([5, 5, 5])));
        let region = busiest_region(&plain, (3_000, 1));
        assert_eq!((region.x, region.y), (0.0, 0.0));
        assert!(region.width > 0.0 && region.height > 0.0);
    }
}
