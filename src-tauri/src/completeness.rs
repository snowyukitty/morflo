//! Whether a file that was added stops before it should.
//!
//! A copy that was interrupted leaves a file that begins well and simply ends.
//! Decoders are kind to such files: they paint what is missing in one colour, or
//! stop early, and report success. Morflo has to notice by itself, before
//! anything is saved.
//!
//! The answer comes from how the file is built: the end mark of a JPEG, the
//! lengths a PNG, WebP or MP4 states about itself. Decoder warnings are no use
//! here, because sound files cause them too. Bytes after the end are normal, a
//! phone puts a second picture or a film there, and so is a missing end mark
//! when the picture itself is all there. Only then is a decoder asked.
//!
//! Damage inside a file of the right length is not looked for. When the
//! structure is not understood, nothing is claimed.

use std::{
    fs::File,
    io::{Cursor, Read, Seek, SeekFrom},
    path::Path,
};

use image::{DynamicImage, ImageFormat, ImageReader};

/// A larger picture is not read whole just to look for its end.
const MAX_PICTURE_BYTES: u64 = 512 * 1024 * 1024;
const PNG_SIGNATURE: &[u8] = b"\x89PNG\r\n\x1a\n";
const PNG_END: &[u8] = b"\0\0\0\0IEND\xaeB`\x82";

/// What is left of a file that was cut short.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CutShort {
    /// The engines still show the part that is there, so a person can decide.
    PartRemains,
    /// The engines refuse what is left.
    Unreadable,
}

/// `None` when the file is whole, or when nobody can tell.
///
/// Blocking work: a picture is read once from beginning to end.
pub fn cut_short(path: &Path) -> Option<CutShort> {
    let mut file = File::open(path).ok()?;
    let length = file.metadata().ok()?.len();
    let mut start = [0_u8; 16];
    let filled = read_up_to(&mut file, &mut start)?;
    let start = &start[..filled];

    if start.starts_with(&[0xff, 0xd8, 0xff]) {
        let bytes = whole(path, length)?;
        return jpeg_is_cut(&bytes).then_some(CutShort::PartRemains);
    }
    if start.starts_with(PNG_SIGNATURE) {
        let bytes = whole(path, length)?;
        return png_is_cut(&bytes).then_some(CutShort::Unreadable);
    }
    if start.starts_with(b"GIF8") {
        let bytes = whole(path, length)?;
        return first_gif_frame_is_cut(&bytes).then_some(CutShort::PartRemains);
    }
    if start.starts_with(b"RIFF") {
        // The padding byte after an odd length is often left out.
        let stated = u64::from(little(&start[4..])?) + 8;
        if length + 1 >= stated {
            return None;
        }
        return match start.get(8..12)? {
            b"WEBP" => {
                (!decodes(&whole(path, length)?, ImageFormat::WebP)).then_some(CutShort::Unreadable)
            }
            b"AVI\x20" => Some(CutShort::PartRemains),
            _ => None,
        };
    }
    if start.starts_with(b"BM") {
        return bitmap_is_cut(&mut file, length)?.then_some(CutShort::Unreadable);
    }
    if start.starts_with(b"II*\0") || start.starts_with(b"MM\0*") {
        let bytes = whole(path, length)?;
        // Some old programs state lengths that are too long, so ask twice.
        return (tiff_is_cut(&bytes)? && !decodes(&bytes, ImageFormat::Tiff))
            .then_some(CutShort::PartRemains);
    }
    if start.starts_with(&[0, 0, 1, 0]) {
        return icon_is_cut(&mut file, length)?.then_some(CutShort::PartRemains);
    }
    if start.get(4..8) == Some(b"ftyp") {
        let still = matches!(
            start.get(8..12)?,
            b"avif" | b"avis" | b"mif1" | b"msf1" | b"heic" | b"heix" | b"heif"
        );
        return boxes_are_cut(&mut file, length)?.then_some(if still {
            CutShort::Unreadable
        } else {
            CutShort::PartRemains
        });
    }
    if start.starts_with(&[0x1a, 0x45, 0xdf, 0xa3]) {
        return matroska_is_cut(&mut file, length)?.then_some(CutShort::PartRemains);
    }
    None
}

fn read_up_to(file: &mut File, buffer: &mut [u8]) -> Option<usize> {
    let mut filled = 0;
    while filled < buffer.len() {
        match file.read(&mut buffer[filled..]).ok()? {
            0 => break,
            count => filled += count,
        }
    }
    Some(filled)
}

fn whole(path: &Path, length: u64) -> Option<Vec<u8>> {
    (length <= MAX_PICTURE_BYTES).then(|| std::fs::read(path).ok())?
}

fn at<const N: usize>(file: &mut File, offset: u64) -> Option<[u8; N]> {
    let mut bytes = [0_u8; N];
    file.seek(SeekFrom::Start(offset)).ok()?;
    file.read_exact(&mut bytes).ok()?;
    Some(bytes)
}

fn little(bytes: &[u8]) -> Option<u32> {
    Some(u32::from_le_bytes(bytes.get(..4)?.try_into().ok()?))
}

fn big(bytes: &[u8]) -> Option<u32> {
    Some(u32::from_be_bytes(bytes.get(..4)?.try_into().ok()?))
}

fn decode(bytes: &[u8], format: ImageFormat) -> Option<DynamicImage> {
    let mut reader = ImageReader::with_format(Cursor::new(bytes), format);
    reader.limits(crate::image_engine::decode_limits());
    DynamicImage::from_decoder(reader.into_decoder().ok()?).ok()
}

fn decodes(bytes: &[u8], format: ImageFormat) -> bool {
    decode(bytes, format).is_some()
}

/// What a walk through a JPEG found.
#[derive(Debug, Default)]
struct JpegWalk {
    /// The end mark of the picture itself, not of a preview stored inside.
    ended: bool,
    /// Where the last scan that has begun keeps its data.
    data_from: Option<usize>,
    progressive: bool,
    /// For each component, the lowest bit seen of each coefficient.
    bits_left: Vec<(u8, [u8; 64])>,
}

fn walk_jpeg(bytes: &[u8]) -> JpegWalk {
    let mut walk = JpegWalk::default();
    let mut cursor = 2;
    while let Some(&byte) = bytes.get(cursor) {
        if byte != 0xff {
            cursor += 1;
            continue;
        }
        let Some(&marker) = bytes.get(cursor + 1) else {
            return walk;
        };
        match marker {
            0xd9 => {
                walk.ended = true;
                return walk;
            }
            // Filling before a marker.
            0xff => cursor += 1,
            // Data, a restart mark, or nothing a sound file contains.
            0x00..=0xbf | 0xd0..=0xd8 => cursor += 2,
            _ => {
                let segment = cursor + 2;
                let Some(length) = bytes
                    .get(segment..segment + 2)
                    .map(|size| usize::from(size[0]) << 8 | usize::from(size[1]))
                else {
                    return walk;
                };
                let Some(body) = bytes.get(segment + 2..segment + length.max(2)) else {
                    // The segment itself runs past the end of the file.
                    walk.data_from = None;
                    return walk;
                };
                cursor = segment + length.max(2);
                match marker {
                    0xc0..=0xc3 | 0xc5..=0xc7 | 0xc9..=0xcb | 0xcd..=0xcf => {
                        walk.progressive = matches!(marker, 0xc2 | 0xc6 | 0xca | 0xce);
                        walk.bits_left = body
                            .get(6..)
                            .unwrap_or_default()
                            .chunks_exact(3)
                            .map(|component| (component[0], [u8::MAX; 64]))
                            .collect();
                    }
                    0xda => {
                        walk.data_from = Some(cursor);
                        note_scan(&mut walk, body);
                    }
                    _ => {}
                }
            }
        }
    }
    walk
}

/// A progressive picture arrives in passes. Remember how fine each one was.
fn note_scan(walk: &mut JpegWalk, header: &[u8]) {
    let Some((&count, rest)) = header.split_first() else {
        return;
    };
    let components = usize::from(count) * 2;
    let (Some(chosen), Some(&[from, to, bits])) =
        (rest.get(..components), rest.get(components..components + 3))
    else {
        return;
    };
    let last = usize::from(to.min(63));
    for component in chosen.chunks_exact(2) {
        for (id, left) in &mut walk.bits_left {
            if *id == component[0] {
                for bit in left.iter_mut().take(last + 1).skip(usize::from(from)) {
                    *bit = (*bit).min(bits & 0x0f);
                }
            }
        }
    }
}

fn jpeg_is_cut(bytes: &[u8]) -> bool {
    let walk = walk_jpeg(bytes);
    if walk.ended {
        return false;
    }
    if walk.data_from.is_none() {
        return true;
    }
    if walk.progressive
        && walk
            .bits_left
            .iter()
            .any(|(_, left)| left.iter().any(|&bits| bits != 0))
    {
        // Whole passes never arrived.
        return true;
    }
    // Some cameras and old tools leave the end mark out. So put two different
    // fillings behind the data: a finished picture reads neither of them and
    // comes out the same, and an unfinished one goes on into the filling.
    let mut data = bytes.len();
    while data > 2 && bytes[data - 3..data] == [0, 0, 0] {
        data -= 1; // Blank space, as an interrupted copy leaves it.
    }
    if bytes[data - 1] == 0xff {
        data -= 1; // Half of the end mark.
    }
    let filled = |filling: u8| {
        let mut ended = bytes[..data].to_vec();
        ended.extend_from_slice(&[filling; 64]);
        ended.extend_from_slice(&[0xff, 0xd9]);
        decode(&ended, ImageFormat::Jpeg)
    };
    match (filled(0x55), filled(0xa6)) {
        (Some(one), Some(other)) => one != other,
        _ => true,
    }
}

fn png_is_cut(bytes: &[u8]) -> bool {
    let mut cursor = PNG_SIGNATURE.len();
    while let Some(header) = bytes.get(cursor..cursor + 8) {
        let kind = &header[4..8];
        if kind == b"IEND" {
            return false;
        }
        let Some(next) = big(header)
            .and_then(|length| usize::try_from(length).ok())
            .and_then(|length| cursor.checked_add(length)?.checked_add(12))
            .filter(|&next| next <= bytes.len() && kind.iter().all(u8::is_ascii_alphabetic))
        else {
            break;
        };
        cursor = next;
    }
    // Without its end mark, but perhaps with all of its first picture.
    let mut ended = bytes[..cursor.min(bytes.len())].to_vec();
    ended.extend_from_slice(PNG_END);
    !decodes(&ended, ImageFormat::Png)
}

/// Only the first frame is ever used, so frames missing after it do no harm.
fn first_gif_frame_is_cut(bytes: &[u8]) -> bool {
    let walk = || {
        let packed = *bytes.get(10)?;
        let mut cursor = 13;
        if packed & 0x80 != 0 {
            cursor += 3 << ((packed & 7) + 1);
        }
        loop {
            match *bytes.get(cursor)? {
                0x21 => cursor = after_blocks(bytes, cursor + 2)?,
                0x2c => {
                    let local = *bytes.get(cursor + 9)?;
                    cursor += 11;
                    if local & 0x80 != 0 {
                        cursor += 3 << ((local & 7) + 1);
                    }
                    cursor = after_blocks(bytes, cursor)?;
                    // Another block or the end mark follows a finished frame.
                    return matches!(bytes.get(cursor)?, 0x21 | 0x2c | 0x3b).then_some(());
                }
                _ => return None,
            }
        }
    };
    walk().is_none() && !decodes(bytes, ImageFormat::Gif)
}

fn after_blocks(bytes: &[u8], mut cursor: usize) -> Option<usize> {
    loop {
        let size = usize::from(*bytes.get(cursor)?);
        cursor += size + 1;
        if size == 0 {
            return Some(cursor);
        }
    }
}

/// Uncompressed bitmaps say how much there should be. Others are left alone.
fn bitmap_is_cut(file: &mut File, length: u64) -> Option<bool> {
    let header: [u8; 34] = at(file, 0)?;
    if little(&header[14..])? < 40 || !matches!(little(&header[30..])?, 0 | 3) {
        return None;
    }
    let width = u64::from(little(&header[18..])?);
    let height = u64::from(little(&header[22..])?.cast_signed().unsigned_abs());
    let bits = u64::from(u16::from_le_bytes([header[28], header[29]]));
    let used = width.checked_mul(bits)?.div_ceil(8);
    let row = used.div_ceil(4).checked_mul(4)?;
    // The filling after the last row may be left out.
    let end = row
        .checked_mul(height.checked_sub(1)?)?
        .checked_add(used)?
        .checked_add(u64::from(little(&header[10..])?))?;
    Some(length < end)
}

fn icon_is_cut(file: &mut File, length: u64) -> Option<bool> {
    let header: [u8; 6] = at(file, 0)?;
    let count = u64::from(u16::from_le_bytes([header[4], header[5]]));
    if count == 0 {
        return None;
    }
    for index in 0..count {
        let Some(entry) = at::<16>(file, 6 + index * 16) else {
            return Some(true);
        };
        let end = u64::from(little(&entry[8..])?) + u64::from(little(&entry[12..])?);
        if end > length {
            return Some(true);
        }
    }
    Some(false)
}

/// The first page of a TIFF lists where each strip or tile lies.
fn tiff_is_cut(bytes: &[u8]) -> Option<bool> {
    let swapped = bytes.first() == Some(&b'M');
    let short = |offset: usize| {
        let pair = bytes.get(offset..offset.checked_add(2)?)?;
        let pair = [pair[0], pair[1]];
        Some(usize::from(if swapped {
            u16::from_be_bytes(pair)
        } else {
            u16::from_le_bytes(pair)
        }))
    };
    let long = |offset: usize| {
        let four = bytes.get(offset..)?;
        usize::try_from(if swapped { big(four)? } else { little(four)? }).ok()
    };
    let page = long(4)?;
    let Some(entries) = short(page) else {
        return Some(true);
    };
    let (mut offsets, mut lengths) = (Vec::new(), Vec::new());
    for index in 0..entries {
        let entry = page + 2 + index * 12;
        let Some(tag) = short(entry) else {
            return Some(true);
        };
        let list = match tag {
            273 | 324 => &mut offsets,
            279 | 325 => &mut lengths,
            _ => continue,
        };
        let size = match short(entry + 2)? {
            3 => 2,
            4 => 4,
            _ => return None,
        };
        let count = long(entry + 4)?;
        let values = if count.checked_mul(size)? <= 4 {
            entry + 8
        } else {
            long(entry + 8)?
        };
        if values.checked_add(count.checked_mul(size)?)? > bytes.len() {
            return Some(true);
        }
        for value in 0..count {
            let place = values + value * size;
            list.push(if size == 2 {
                short(place)?
            } else {
                long(place)?
            });
        }
    }
    if offsets.is_empty() || offsets.len() != lengths.len() {
        return None;
    }
    Some(
        offsets
            .iter()
            .zip(&lengths)
            .any(|(offset, length)| offset.saturating_add(*length) > bytes.len()),
    )
}

/// MP4, MOV, AVIF and HEIF are rows of boxes that state their length.
fn boxes_are_cut(file: &mut File, length: u64) -> Option<bool> {
    let mut cursor = 0;
    while cursor < length {
        // A few stray bytes after the last box mean nothing.
        let header: [u8; 8] = at(file, cursor)?;
        let needed = matches!(
            &header[4..8],
            b"moov" | b"mdat" | b"meta" | b"moof" | b"idat"
        );
        let size = match u64::from(big(&header)?) {
            0 => return Some(false), // Until the end of the file, wherever it is.
            1 => u64::from_be_bytes(at(file, cursor + 8)?),
            size => size,
        };
        let known = matches!(
            &header[4..8],
            b"ftyp" | b"styp" | b"sidx" | b"mfra" | b"free" | b"skip" | b"wide" | b"uuid"
        );
        if size < 8 || !(needed || known) {
            // Something else was put behind the file, or a box nobody knows.
            return Some(false);
        }
        let end = cursor.checked_add(size)?;
        if end > length {
            return Some(needed);
        }
        cursor = end;
    }
    Some(false)
}

/// Matroska and WebM state the length of everything in one place, unless the
/// recording was live.
fn matroska_is_cut(file: &mut File, length: u64) -> Option<bool> {
    let (header, header_from) = element_size(file, 4)?;
    let segment = header_from.checked_add(header?)?;
    if at::<4>(file, segment)? != [0x18, 0x53, 0x80, 0x67] {
        return None;
    }
    let (size, from) = element_size(file, segment + 4)?;
    Some(from.checked_add(size?)? > length)
}

/// An EBML size and where the content begins. A live recording has no size.
fn element_size(file: &mut File, offset: u64) -> Option<(Option<u64>, u64)> {
    let [first] = at::<1>(file, offset)?;
    let width = first.leading_zeros() + 1;
    if width > 8 {
        return None;
    }
    let mut value = u64::from(first) & ((1 << (8 - width)) - 1);
    for index in 1..u64::from(width) {
        value = value << 8 | u64::from(at::<1>(file, offset + index)?[0]);
    }
    let unknown = (1_u64 << (7 * width)) - 1;
    Some((
        (value != unknown).then_some(value),
        offset + u64::from(width),
    ))
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use image::{Rgb, RgbImage, codecs::jpeg::JpegEncoder};

    use super::*;

    fn picture() -> RgbImage {
        RgbImage::from_fn(160, 120, |x, y| {
            Rgb([
                (x * 3 % 251) as u8,
                (y * 5 % 241) as u8,
                ((x * y) % 239) as u8,
            ])
        })
    }

    fn encoded(format: ImageFormat) -> Vec<u8> {
        let mut bytes = Cursor::new(Vec::new());
        picture().write_to(&mut bytes, format).expect("encode");
        bytes.into_inner()
    }

    fn look(bytes: &[u8]) -> Option<CutShort> {
        let directory = tempfile::tempdir().expect("temporary directory");
        let path: PathBuf = directory.path().join("picture");
        std::fs::write(&path, bytes).expect("write picture");
        cut_short(&path)
    }

    const FORMATS: [ImageFormat; 6] = [
        ImageFormat::Jpeg,
        ImageFormat::Png,
        ImageFormat::Gif,
        ImageFormat::WebP,
        ImageFormat::Bmp,
        ImageFormat::Tiff,
    ];

    #[test]
    fn a_whole_picture_is_left_alone_whatever_follows_it() {
        for format in FORMATS {
            let bytes = encoded(format);
            assert_eq!(look(&bytes), None, "{format:?}");
            for tail in [
                &b"\0\0\0\0\0\0\0\0\0"[..],
                b"\r\n",
                b"made by a tool",
                &bytes,
            ] {
                let more = [&bytes[..], tail].concat();
                assert_eq!(look(&more), None, "{format:?} and {} more", tail.len());
            }
        }
    }

    #[test]
    fn a_picture_that_stops_early_is_noticed_wherever_it_stops() {
        for format in FORMATS {
            let bytes = encoded(format);
            for share in [15, 30, 50, 70, 90, 99] {
                let cut = &bytes[..bytes.len() * share / 100];
                assert!(look(cut).is_some(), "{format:?} at {share}%");
            }
        }
    }

    #[test]
    fn only_what_an_engine_would_paint_over_is_offered() {
        let half = |format| {
            let bytes = encoded(format);
            look(&bytes[..bytes.len() / 2])
        };
        assert_eq!(half(ImageFormat::Jpeg), Some(CutShort::PartRemains));
        assert_eq!(half(ImageFormat::Gif), Some(CutShort::PartRemains));
        assert_eq!(half(ImageFormat::Png), Some(CutShort::Unreadable));
        assert_eq!(half(ImageFormat::WebP), Some(CutShort::Unreadable));
    }

    #[test]
    fn a_missing_end_mark_is_not_a_missing_picture() {
        let jpeg = encoded(ImageFormat::Jpeg);
        assert!(jpeg.ends_with(&[0xff, 0xd9]));
        assert_eq!(look(&jpeg[..jpeg.len() - 2]), None);
        assert_eq!(look(&jpeg[..jpeg.len() - 1]), None);
        let png = encoded(ImageFormat::Png);
        assert_eq!(look(&png[..png.len() - PNG_END.len()]), None);
        let gif = encoded(ImageFormat::Gif);
        assert_eq!(look(&gif[..gif.len() - 1]), None);
    }

    #[test]
    fn the_end_of_a_preview_is_not_the_end_of_the_picture() {
        let jpeg = encoded(ImageFormat::Jpeg);
        let mut small = Vec::new();
        JpegEncoder::new(&mut small)
            .encode_image(&image::imageops::thumbnail(&picture(), 32, 24))
            .expect("encode preview");
        let length = u16::try_from(small.len() + 2).expect("small preview");
        let camera = [
            &jpeg[..2],
            &[0xff, 0xe1],
            &length.to_be_bytes(),
            &small,
            &jpeg[2..],
        ]
        .concat();
        assert_eq!(look(&camera), None);
        assert_eq!(
            look(&camera[..camera.len() * 2 / 3]),
            Some(CutShort::PartRemains)
        );
    }

    #[test]
    fn a_film_is_measured_by_the_lengths_it_states() {
        let piece = |kind: &[u8; 4], length: u32| {
            let mut bytes = (length + 8).to_be_bytes().to_vec();
            bytes.extend_from_slice(kind);
            bytes.extend(vec![1; length as usize]);
            bytes
        };
        let mut start = piece(b"ftyp", 16);
        start[8..12].copy_from_slice(b"isom");
        let film = [start, piece(b"moov", 40), piece(b"mdat", 900)].concat();
        assert_eq!(look(&film), None);
        assert_eq!(look(&[&film[..], &piece(b"free", 30)].concat()), None);
        assert_eq!(look(&[&film[..], b"anything else at all"].concat()), None);
        assert_eq!(look(&film[..500]), Some(CutShort::PartRemains));

        // A segment of known length, and one of a live recording without any.
        let known = [
            &[0x1a, 0x45, 0xdf, 0xa3, 0x81, 0][..],
            &[0x18, 0x53, 0x80, 0x67, 0x88],
            &[7; 8],
        ]
        .concat();
        assert_eq!(look(&known), None);
        assert_eq!(look(&known[..16]), Some(CutShort::PartRemains));
        let live = [&known[..10], &[0xff], &[7; 5]].concat();
        assert_eq!(look(&live), None);
    }

    #[test]
    fn nothing_is_claimed_about_what_is_not_understood() {
        for bytes in [
            &b""[..],
            b"GIF",
            b"\xff\xd8",
            b"words in a text file",
            &[0; 64],
        ] {
            assert_eq!(look(bytes), None);
        }
    }
}
