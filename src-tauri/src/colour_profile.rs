//! ICC colour profiles, reduced to what they say about colour.
//!
//! Without its profile a wide-gamut photo changes colour, so Morflo keeps it.
//! But a profile can also name a device, its maker or its owner, in free text
//! or in private fields, and people who chose to remove metadata do not expect
//! that to travel along. Only the colour data is copied, byte for byte.

/// Larger than any ordinary camera or display profile.
const MAX_PROFILE_BYTES: usize = 1024 * 1024;
const HEADER_BYTES: usize = 128;
const ENTRY_BYTES: usize = 12;
/// The specification asks every profile to have a description and a copyright.
const DESCRIPTION: &str = "RGB colour profile";
const COPYRIGHT: &str = "Not specified";

/// Rebuild an RGB profile from its colour data alone.
///
/// Returns `None` for anything that is not a well-formed RGB profile. Morflo
/// writes RGB pixels, and a CMYK or greyscale profile would corrupt the colours
/// it was meant to protect.
pub fn colours_only(profile: &[u8]) -> Option<Vec<u8>> {
    if profile.len() > MAX_PROFILE_BYTES
        || profile.get(16..20)? != b"RGB "
        || profile.get(36..40)? != b"acsp"
    {
        return None;
    }
    let header = profile.get(..HEADER_BYTES)?;
    let count = usize::try_from(read_u32(profile, HEADER_BYTES)?).ok()?;
    if count > 256 {
        return None;
    }
    let version_4 = header[8] >= 4;
    let mut tags: Vec<([u8; 4], Vec<u8>)> = vec![
        (*b"desc", text(DESCRIPTION, version_4, true)),
        (*b"cprt", text(COPYRIGHT, version_4, false)),
    ];
    for index in 0..count {
        let entry = HEADER_BYTES + 4 + index * ENTRY_BYTES;
        let name: [u8; 4] = profile.get(entry..entry + 4)?.try_into().ok()?;
        let offset = usize::try_from(read_u32(profile, entry + 4)?).ok()?;
        let length = usize::try_from(read_u32(profile, entry + 8)?).ok()?;
        let data = profile.get(offset..offset.checked_add(length)?)?;
        if let Some(data) = colour_data(&name, data) {
            tags.push((name, data));
        }
    }
    let has = |name: &[u8; 4]| tags.iter().any(|(tag, _)| tag == name);
    let matrix = [b"rXYZ", b"gXYZ", b"bXYZ", b"rTRC", b"gTRC", b"bTRC"];
    if !matrix.into_iter().all(has) && !has(b"A2B0") {
        return None;
    }
    assemble(header, &tags)
}

/// Keep a tag only when it is known to hold numbers about colour, and only the
/// bytes its own type accounts for.
fn colour_data(name: &[u8; 4], data: &[u8]) -> Option<Vec<u8>> {
    let kind = data.get(..4)?;
    let length = match name {
        b"rXYZ" | b"gXYZ" | b"bXYZ" | b"wtpt" | b"bkpt" if kind == b"XYZ " => 20,
        b"chad" if kind == b"sf32" => 44,
        b"rTRC" | b"gTRC" | b"bTRC" if kind == b"curv" => usize::try_from(read_u32(data, 8)?)
            .ok()?
            .checked_mul(2)?
            .checked_add(12)?,
        b"rTRC" | b"gTRC" | b"bTRC" if kind == b"para" => {
            let parameters = [1, 3, 4, 5, 7];
            let function = usize::from(u16::from_be_bytes(data.get(8..10)?.try_into().ok()?));
            12 + 4 * parameters.get(function)?
        }
        b"cicp" if kind == b"cicp" => 12,
        b"A2B0" | b"A2B1" | b"A2B2" | b"B2A0" | b"B2A1" | b"B2A2" => table_length(data)?,
        _ => return None,
    };
    let mut kept = data.get(..length)?.to_vec();
    // Reserved in every type, so it can only carry something unrelated.
    kept[4..8].fill(0);
    if matches!(kind, b"mft1" | b"mft2") {
        kept[11] = 0;
    }
    Some(kept)
}

/// The exact size of a classic lookup table, so nothing can trail behind it.
///
/// The newer `mAB ` and `mBA ` types hold their parts at free offsets, with room
/// for anything between them. They are left out rather than half understood.
fn table_length(data: &[u8]) -> Option<usize> {
    let channels = |at: usize| data.get(at).copied().map(usize::from);
    let (inputs, outputs, grid) = (channels(8)?, channels(9)?, channels(10)?);
    if inputs != 3 || outputs != 3 || grid < 2 {
        return None;
    }
    let table = grid.pow(3) * outputs;
    match data.get(..4)? {
        b"mft1" => Some(48 + 256 * inputs + table + 256 * outputs),
        b"mft2" => {
            let entries = |at: usize| {
                let bytes = data.get(at..at + 2)?.try_into().ok()?;
                Some(usize::from(u16::from_be_bytes(bytes)))
            };
            Some(52 + 2 * (entries(48)? * inputs + table + entries(50)? * outputs))
        }
        _ => None,
    }
}

fn assemble(header: &[u8], tags: &[([u8; 4], Vec<u8>)]) -> Option<Vec<u8>> {
    let mut output = vec![0_u8; HEADER_BYTES];
    // Version, class, colour space, connection space and signature.
    output[8..24].copy_from_slice(&header[8..24]);
    output[36..40].copy_from_slice(b"acsp");
    // Rendering intent and the fixed connection-space illuminant.
    output[64..80].copy_from_slice(&header[64..80]);
    // A valid but meaningless date: 1 January 2000.
    output[24..36].copy_from_slice(&[0x07, 0xD0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0]);
    output.extend_from_slice(&u32::try_from(tags.len()).ok()?.to_be_bytes());
    let mut offset = HEADER_BYTES + 4 + tags.len() * ENTRY_BYTES;
    let mut body = Vec::new();
    for (name, data) in tags {
        output.extend_from_slice(name);
        output.extend_from_slice(&u32::try_from(offset).ok()?.to_be_bytes());
        output.extend_from_slice(&u32::try_from(data.len()).ok()?.to_be_bytes());
        body.extend_from_slice(data);
        body.resize(body.len().next_multiple_of(4), 0);
        offset = HEADER_BYTES + 4 + tags.len() * ENTRY_BYTES + body.len();
    }
    output.extend_from_slice(&body);
    let length = u32::try_from(output.len()).ok()?;
    output[..4].copy_from_slice(&length.to_be_bytes());
    Some(output)
}

/// Encode one ASCII string in the text type the profile's version requires.
fn text(value: &str, version_4: bool, description: bool) -> Vec<u8> {
    let mut data = Vec::new();
    let length = value.len() as u32;
    if version_4 {
        data.extend_from_slice(b"mluc\0\0\0\0");
        data.extend_from_slice(&1_u32.to_be_bytes());
        data.extend_from_slice(&12_u32.to_be_bytes());
        data.extend_from_slice(b"enUS");
        data.extend_from_slice(&(length * 2).to_be_bytes());
        data.extend_from_slice(&28_u32.to_be_bytes());
        data.extend(value.encode_utf16().flat_map(u16::to_be_bytes));
    } else if description {
        data.extend_from_slice(b"desc\0\0\0\0");
        data.extend_from_slice(&(length + 1).to_be_bytes());
        data.extend_from_slice(value.as_bytes());
        // The terminator, then empty Unicode and Macintosh descriptions.
        data.resize(data.len() + 1 + 8 + 3 + 67, 0);
    } else {
        data.extend_from_slice(b"text\0\0\0\0");
        data.extend_from_slice(value.as_bytes());
        data.push(0);
    }
    data
}

fn read_u32(bytes: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_be_bytes(
        bytes.get(at..at.checked_add(4)?)?.try_into().ok()?,
    ))
}

#[cfg(test)]
mod tests {
    use moxcms::{ColorProfile, Layout, TransformOptions};

    use super::*;

    const SECRET: &[u8] = b"Property of Hanako, serial 12345";

    fn camera_profile() -> Vec<u8> {
        ColorProfile::new_display_p3()
            .encode()
            .expect("encode a real profile")
    }

    /// Add a private tag and fill every identifying header field.
    fn with_secrets(profile: &[u8]) -> Vec<u8> {
        let mut output = with_tag(profile, b"meta", SECRET);
        for field in [4..8, 40..44, 48..56, 80..84, 84..100, 100..128] {
            output[field].fill(b'S');
        }
        output
    }

    fn with_tag(profile: &[u8], name: &[u8; 4], data: &[u8]) -> Vec<u8> {
        let count = read_u32(profile, HEADER_BYTES).expect("tag count");
        let table_end = HEADER_BYTES + 4 + count as usize * ENTRY_BYTES;
        let mut output = profile[..table_end].to_vec();
        for index in 0..count as usize {
            let at = HEADER_BYTES + 4 + index * ENTRY_BYTES + 4;
            let moved = read_u32(profile, at).expect("offset") + ENTRY_BYTES as u32;
            output[at..at + 4].copy_from_slice(&moved.to_be_bytes());
        }
        output.extend_from_slice(name);
        output.extend_from_slice(&((profile.len() + ENTRY_BYTES) as u32).to_be_bytes());
        output.extend_from_slice(&(data.len() as u32).to_be_bytes());
        output.extend_from_slice(&profile[table_end..]);
        output.extend_from_slice(data);
        output[HEADER_BYTES..HEADER_BYTES + 4].copy_from_slice(&(count + 1).to_be_bytes());
        let length = output.len() as u32;
        output[..4].copy_from_slice(&length.to_be_bytes());
        output
    }

    fn contains(haystack: &[u8], needle: &[u8]) -> bool {
        haystack.windows(needle.len()).any(|part| part == needle)
    }

    fn to_srgb(profile: &[u8]) -> Vec<u8> {
        let source = ColorProfile::new_from_slice(profile).expect("a valid profile");
        let transform = source
            .create_transform_8bit(
                Layout::Rgb,
                &ColorProfile::new_srgb(),
                Layout::Rgb,
                TransformOptions::default(),
            )
            .expect("a usable profile");
        let pixels: Vec<u8> = (0..=255).flat_map(|v| [v, 255 - v, v / 2]).collect();
        let mut output = vec![0; pixels.len()];
        transform
            .transform(&pixels, &mut output)
            .expect("transform");
        output
    }

    #[test]
    fn identifying_fields_go_and_every_colour_stays() {
        let original = with_secrets(&camera_profile());
        assert!(contains(&original, SECRET));
        let kept = colours_only(&original).expect("a usable profile");
        assert!(!contains(&kept, SECRET));
        assert!(!contains(&kept, b"SSSS"));
        assert_eq!(to_srgb(&kept), to_srgb(&camera_profile()));
        assert_ne!(
            to_srgb(&kept),
            to_srgb(&ColorProfile::new_srgb().encode().expect("srgb")),
            "the comparison must be able to notice a lost profile"
        );
    }

    #[test]
    fn reducing_twice_changes_nothing() {
        let once = colours_only(&camera_profile()).expect("a usable profile");
        assert_eq!(colours_only(&once), Some(once.clone()));
    }

    #[test]
    fn older_profiles_get_text_in_their_own_form() {
        let mut older = camera_profile();
        older[8..12].copy_from_slice(&[2, 0x10, 0, 0]);
        let kept = colours_only(&older).expect("a usable profile");
        assert!(contains(&kept, DESCRIPTION.as_bytes()));
        assert_eq!(to_srgb(&kept), to_srgb(&camera_profile()));
    }

    #[test]
    fn nothing_can_hide_behind_or_inside_a_lookup_table() {
        // A complete 8-bit table with a two-point grid, then an owner's name.
        let mut table = vec![0_u8; 48 + 768 + 24 + 768];
        table[..4].copy_from_slice(b"mft1");
        table[8..12].copy_from_slice(&[3, 3, 2, b'S']);
        let complete = table.len();
        table.extend_from_slice(SECRET);
        assert_eq!(
            colour_data(b"A2B0", &table).map(|kept| kept.len()),
            Some(complete)
        );
        let kept = colours_only(&with_tag(&camera_profile(), b"A2B0", &table));
        let kept = kept.expect("a usable profile");
        assert!(contains(&kept, b"mft1"));
        assert!(!contains(&kept, SECRET));

        let mut wide = vec![0_u8; 52 + 2 * (6 + 24 + 6)];
        wide[..4].copy_from_slice(b"mft2");
        wide[8..11].copy_from_slice(&[3, 3, 2]);
        wide[48..52].copy_from_slice(&[0, 2, 0, 2]);
        let complete = wide.len();
        wide.extend_from_slice(SECRET);
        assert_eq!(
            colour_data(b"A2B0", &wide).map(|kept| kept.len()),
            Some(complete)
        );

        let mut modern = b"mAB \0\0\0\0\x03\x03\0\0".to_vec();
        modern.extend_from_slice(SECRET);
        assert_eq!(colour_data(b"A2B0", &modern), None);
    }

    #[test]
    fn a_tag_cut_short_is_refused_without_panicking() {
        let names = [b"rXYZ", b"chad", b"rTRC", b"cicp", b"A2B0", b"B2A2"];
        let kinds = [
            b"XYZ ", b"sf32", b"curv", b"para", b"cicp", b"mft1", b"mft2", b"mAB ",
        ];
        for (name, kind) in names.into_iter().flat_map(|n| kinds.map(|k| (n, k))) {
            for length in 0..52 {
                let mut data = kind.to_vec();
                data.resize(52, 0xFF);
                data.truncate(length);
                let _ = colour_data(name, &data);
                let _ = colours_only(&with_tag(&camera_profile(), name, &data));
            }
        }
    }

    #[test]
    fn a_profile_that_cannot_be_trusted_is_dropped() {
        let good = camera_profile();
        for colour_space in [b"CMYK", b"GRAY"] {
            let mut other = good.clone();
            other[16..20].copy_from_slice(colour_space);
            assert_eq!(colours_only(&other), None);
        }
        assert_eq!(colours_only(b"RGB "), None);
        assert_eq!(colours_only(&good[..good.len() / 2]), None);
        assert_eq!(colours_only(&vec![0; MAX_PROFILE_BYTES + 1]), None);
        let mut endless = good;
        endless[HEADER_BYTES..HEADER_BYTES + 4].fill(0xFF);
        assert_eq!(colours_only(&endless), None);
    }
}
