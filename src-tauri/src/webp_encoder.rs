//! Lossy WebP output for Morflo's built-in image engine.
//!
//! This is the only place Morflo talks to libwebp, the reference WebP
//! implementation, which is compiled into the application from vendored
//! BSD-3-Clause source. The surface is one function: pixels in, one complete
//! WebP file out, with a stop signal that libwebp polls while it works.
//!
//! The pure-Rust alternative was measured first and not chosen; ADR 0008 keeps
//! the numbers. Everything around the encoder call, including the colour
//! profile container, is ordinary safe Rust.

use std::{ffi::c_int, ffi::c_void};

use image::{DynamicImage, GenericImageView as _};
use libwebp_sys::{
    WebPConfig, WebPEncode, WebPEncodingError, WebPMemoryWrite, WebPMemoryWriter,
    WebPMemoryWriterClear, WebPMemoryWriterInit, WebPPicture, WebPPictureFree,
    WebPPictureImportRGB, WebPPictureImportRGBA, WebPPreset,
};
use tokio_util::sync::CancellationToken;

/// The WebP bitstream stores each side in 14 bits.
pub const MAX_WEBP_DIMENSION: u32 = 16_383;

/// `VP8X` flag announcing an embedded ICC profile.
const ICC_FLAG: u8 = 0b0010_0000;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WebpEncodeError {
    /// The stop signal was observed; no bytes were produced.
    Canceled,
    /// A side is longer than the format can describe.
    TooLarge,
    /// libwebp refused the picture or ran out of memory.
    Failed(&'static str),
}

/// Encode one picture as lossy WebP at `quality` (0 to 100).
///
/// Alpha is kept, and stored without loss, when the picture has any. An ICC
/// profile is embedded unchanged so a wide-gamut photo keeps its colours.
pub fn encode_lossy(
    image: &DynamicImage,
    quality: u8,
    icc_profile: Option<&[u8]>,
    cancellation: &CancellationToken,
) -> Result<Vec<u8>, WebpEncodeError> {
    let (width, height) = image.dimensions();
    if width == 0 || height == 0 || width > MAX_WEBP_DIMENSION || height > MAX_WEBP_DIMENSION {
        return Err(WebpEncodeError::TooLarge);
    }
    let bitstream = if image.color().has_alpha() {
        let pixels = image.to_rgba8();
        encode_pixels(pixels.as_raw(), width, height, 4, quality, cancellation)?
    } else {
        let pixels = image.to_rgb8();
        encode_pixels(pixels.as_raw(), width, height, 3, quality, cancellation)?
    };
    match icc_profile {
        Some(profile) => embed_icc_profile(&bitstream, width, height, profile).ok_or(
            WebpEncodeError::Failed("the encoded picture could not carry its colour profile"),
        ),
        None => Ok(bitstream),
    }
}

/// Owns the C allocations so every early return releases them.
struct Encoding {
    picture: WebPPicture,
    writer: WebPMemoryWriter,
}

impl Drop for Encoding {
    fn drop(&mut self) {
        // SAFETY: both values were initialized by libwebp before this guard
        // existed, and each release function accepts an already empty value.
        unsafe {
            WebPPictureFree(&mut self.picture);
            WebPMemoryWriterClear(&mut self.writer);
        }
    }
}

fn encode_pixels(
    pixels: &[u8],
    width: u32,
    height: u32,
    channels: u32,
    quality: u8,
    cancellation: &CancellationToken,
) -> Result<Vec<u8>, WebpEncodeError> {
    let expected = width as usize * height as usize * channels as usize;
    if pixels.len() != expected {
        return Err(WebpEncodeError::Failed("unexpected pixel buffer length"));
    }
    if cancellation.is_cancelled() {
        return Err(WebpEncodeError::Canceled);
    }
    let mut config =
        WebPConfig::new_with_preset(WebPPreset::WEBP_PRESET_DEFAULT, f32::from(quality.min(100)))
            .map_err(|()| WebpEncodeError::Failed("the encoder settings were refused"))?;
    config.thread_level = 1;

    let picture =
        WebPPicture::new().map_err(|()| WebpEncodeError::Failed("version mismatch in libwebp"))?;
    let mut writer = std::mem::MaybeUninit::<WebPMemoryWriter>::zeroed();
    // SAFETY: a null pointer and zero integers are valid for every field, and the
    // initializer leaves the padding field alone.
    let writer = unsafe {
        WebPMemoryWriterInit(writer.as_mut_ptr());
        writer.assume_init()
    };
    let mut encoding = Encoding { picture, writer };
    // Both sides are at most 16,383, so neither the dimensions nor the stride
    // can overflow a C int.
    encoding.picture.width = width as c_int;
    encoding.picture.height = height as c_int;
    let stride = (width * channels) as c_int;

    // SAFETY: `pixels` holds exactly `stride * height` bytes, checked above,
    // and libwebp copies them into its own planes before returning.
    let imported = unsafe {
        if channels == 4 {
            WebPPictureImportRGBA(&mut encoding.picture, pixels.as_ptr(), stride)
        } else {
            WebPPictureImportRGB(&mut encoding.picture, pixels.as_ptr(), stride)
        }
    };
    if imported == 0 {
        return Err(WebpEncodeError::Failed(
            "not enough memory for this picture",
        ));
    }

    encoding.picture.writer = Some(WebPMemoryWrite);
    encoding.picture.custom_ptr = (&raw mut encoding.writer).cast::<c_void>();
    encoding.picture.progress_hook = Some(continue_encoding);
    encoding.picture.user_data = std::ptr::from_ref(cancellation).cast_mut().cast::<c_void>();

    // SAFETY: `encoding` is not moved until after this call, so `custom_ptr`
    // stays valid, and `cancellation` outlives it. The writer callback is
    // libwebp's own and matches the type behind `custom_ptr`.
    let encoded = unsafe { WebPEncode(&config, &mut encoding.picture) };
    if encoded == 0 {
        return Err(match encoding.picture.error_code {
            WebPEncodingError::VP8_ENC_ERROR_USER_ABORT => WebpEncodeError::Canceled,
            WebPEncodingError::VP8_ENC_ERROR_BAD_DIMENSION => WebpEncodeError::TooLarge,
            WebPEncodingError::VP8_ENC_ERROR_OUT_OF_MEMORY
            | WebPEncodingError::VP8_ENC_ERROR_BITSTREAM_OUT_OF_MEMORY => {
                WebpEncodeError::Failed("not enough memory for this picture")
            }
            _ => WebpEncodeError::Failed("the encoder stopped before finishing"),
        });
    }
    if encoding.writer.mem.is_null() || encoding.writer.size == 0 {
        return Err(WebpEncodeError::Failed("the encoder produced no output"));
    }
    // SAFETY: after a successful encode the writer owns `size` readable bytes,
    // and they are copied here before the guard releases them.
    let bytes = unsafe { std::slice::from_raw_parts(encoding.writer.mem, encoding.writer.size) };
    Ok(bytes.to_vec())
}

/// libwebp calls this between rows. Returning zero stops the encode.
unsafe extern "C" fn continue_encoding(_percent: c_int, picture: *const WebPPicture) -> c_int {
    // SAFETY: `user_data` was set above to a `CancellationToken` that outlives
    // the `WebPEncode` call this hook runs inside.
    let cancellation = unsafe { (*picture).user_data.cast::<CancellationToken>().as_ref() };
    match cancellation {
        Some(cancellation) if cancellation.is_cancelled() => 0,
        _ => 1,
    }
}

/// Rewrite a still WebP so it carries an ICC profile.
///
/// The container is a flat list of chunks. An `ICCP` chunk must directly follow
/// the `VP8X` header, which libwebp has already written when the picture has
/// alpha and has omitted otherwise. A file that already carries a profile, or
/// is not a WebP, is declined.
pub fn embed_icc_profile(file: &[u8], width: u32, height: u32, profile: &[u8]) -> Option<Vec<u8>> {
    if file.get(0..4)? != b"RIFF" || file.get(8..12)? != b"WEBP" {
        return None;
    }
    let (extended, remainder) = if file.get(12..16)? == b"VP8X" {
        let mut header = <[u8; 10]>::try_from(file.get(20..30)?).ok()?;
        if header[0] & ICC_FLAG != 0 {
            return None;
        }
        header[0] |= ICC_FLAG;
        (header, file.get(30..)?)
    } else {
        let mut header = [0_u8; 10];
        header[0] = ICC_FLAG;
        header[4..7].copy_from_slice(&(width - 1).to_le_bytes()[..3]);
        header[7..10].copy_from_slice(&(height - 1).to_le_bytes()[..3]);
        (header, file.get(12..)?)
    };

    let mut body = Vec::with_capacity(file.len() + profile.len() + 32);
    body.extend_from_slice(b"WEBP");
    push_chunk(&mut body, b"VP8X", &extended)?;
    push_chunk(&mut body, b"ICCP", profile)?;
    body.extend_from_slice(remainder);

    let mut output = Vec::with_capacity(body.len() + 8);
    output.extend_from_slice(b"RIFF");
    output.extend_from_slice(&u32::try_from(body.len()).ok()?.to_le_bytes());
    output.extend_from_slice(&body);
    Some(output)
}

fn push_chunk(output: &mut Vec<u8>, name: &[u8; 4], data: &[u8]) -> Option<()> {
    output.extend_from_slice(name);
    output.extend_from_slice(&u32::try_from(data.len()).ok()?.to_le_bytes());
    output.extend_from_slice(data);
    if data.len() % 2 == 1 {
        output.push(0);
    }
    Some(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{ImageDecoder as _, Rgb, RgbImage, Rgba, RgbaImage, codecs::webp::WebPDecoder};
    use std::io::Cursor;

    fn photo(width: u32, height: u32) -> DynamicImage {
        DynamicImage::ImageRgb8(RgbImage::from_fn(width, height, |x, y| {
            let wave = ((x as f32 / 9.0).sin() * 40.0 + (y as f32 / 7.0).cos() * 40.0) as i32;
            Rgb([
                (120 + wave).clamp(0, 255) as u8,
                (x * 255 / width) as u8,
                (y * 255 / height) as u8,
            ])
        }))
    }

    fn decode(bytes: &[u8]) -> (DynamicImage, Option<Vec<u8>>) {
        let mut decoder = WebPDecoder::new(Cursor::new(bytes)).expect("read encoded WebP");
        let profile = decoder.icc_profile().expect("read colour profile");
        let image = DynamicImage::from_decoder(decoder).expect("decode encoded WebP");
        (image, profile)
    }

    #[test]
    fn quality_changes_size_and_stays_close_to_the_picture() {
        let source = photo(320, 200);
        let token = CancellationToken::new();
        let small = encode_lossy(&source, 40, None, &token).expect("encode small");
        let large = encode_lossy(&source, 95, None, &token).expect("encode large");
        assert!(small.len() < large.len());

        let (decoded, profile) = decode(&large);
        assert!(profile.is_none());
        let worst = decoded
            .to_rgb8()
            .pixels()
            .zip(source.to_rgb8().pixels())
            .map(|(left, right)| left.0[0].abs_diff(right.0[0]))
            .max()
            .expect("pixels");
        assert!(worst < 40, "high quality drifted by {worst}");
    }

    #[test]
    fn alpha_survives_exactly_with_and_without_a_profile() {
        let source = DynamicImage::ImageRgba8(RgbaImage::from_fn(33, 21, |x, y| {
            Rgba([200, 60, 90, ((x * 7 + y * 5) % 256) as u8])
        }));
        for profile in [None, Some(&[7_u8; 301][..])] {
            let bytes = encode_lossy(&source, 60, profile, &CancellationToken::new())
                .expect("encode transparent picture");
            let (decoded, found) = decode(&bytes);
            assert_eq!(found.as_deref(), profile);
            assert!(
                decoded
                    .to_rgba8()
                    .pixels()
                    .zip(source.to_rgba8().pixels())
                    .all(|(left, right)| left.0[3] == right.0[3])
            );
        }
    }

    #[test]
    fn a_profile_is_embedded_without_touching_the_picture() {
        let source = photo(64, 47);
        let token = CancellationToken::new();
        let plain = encode_lossy(&source, 80, None, &token).expect("encode plain");
        let tagged = encode_lossy(&source, 80, Some(&[3; 512]), &token).expect("encode tagged");
        let (plain, _) = decode(&plain);
        let (tagged, profile) = decode(&tagged);
        assert_eq!(profile, Some(vec![3; 512]));
        assert_eq!(plain.to_rgb8(), tagged.to_rgb8());
    }

    #[test]
    fn a_stop_signal_ends_the_encode_part_way() {
        let source = photo(3_000, 2_000);
        let token = CancellationToken::new();
        let stopper = token.clone();
        let handle = std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(15));
            stopper.cancel();
        });
        let result = encode_lossy(&source, 90, None, &token);
        handle.join().expect("join stopper");
        assert_eq!(result, Err(WebpEncodeError::Canceled));
    }

    #[test]
    fn a_side_the_format_cannot_describe_is_refused() {
        let source = DynamicImage::ImageRgb8(RgbImage::new(16_384, 1));
        assert_eq!(
            encode_lossy(&source, 80, None, &CancellationToken::new()),
            Err(WebpEncodeError::TooLarge)
        );
    }
}
