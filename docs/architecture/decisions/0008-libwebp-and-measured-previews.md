# ADR 0008: Write WebP with libwebp, and measure a result before saving it

- Status: Accepted
- Date: 2026-12-24
- Amends: [ADR 0007](0007-built-in-image-engine.md), sections "Why WebP and AVIF
  are not offered natively" and the consequence about cancellation

## Context

A person choosing between "Easy to share" and "Smaller file" had to convert the
photo, look, and try again to learn what either one meant. The roadmap asked for
a bounded real encode preview, and separately for a lossy WebP encoder that works
without FFmpeg. They belong together: a preview is only useful if the choices it
compares are available on an ordinary computer.

## Decision

### WebP

Compile Google's libwebp 1.6.0 into Morflo through `libwebp-sys` 0.14.5 and offer
WebP output from the built-in engine.

The pure-Rust alternative, `image-webp` 0.2.5, now has a lossy encoder, so it was
measured first. Same source, closest available file size, PSNR against the source:

| Picture                 | `image-webp`       | libwebp            |
| ----------------------- | ------------------ | ------------------ |
| Kodak 05, about 80 KB   | 28.95 dB           | 33.60 dB           |
| Kodak 23, 22 to 23 KB   | 32.86 dB           | 36.75 dB           |
| 12 MP photo, 1.2/1.4 MB | 31.68 dB in 310 ms | 36.24 dB in 668 ms |

A gap of 4 dB is plainly visible. On the same 12 MP photo JPEG quality 78 gave
35.96 dB at 2.13 MB, so libwebp delivers a similar result in about a third fewer
bytes. PSNR is a simple measure; it was used here because the gap was large.

- **License.** libwebp is BSD-3-Clause and the binding is MIT. Neither is
  copyleft.
- **Patents.** libwebp ships with an explicit patent grant from Google. The grant
  ends for anyone who starts patent litigation over the implementation.
- **Size.** The Windows release executable grew from 12,516,352 to 13,250,048
  bytes, about 0.7 MB. That includes everything else in this milestone.
- **Maintenance.** The binding vendors the C source and was updated in November 2026. It adds C code to the process, reading only pixels that Morflo's own
  decoders have already produced. WebP _input_ still uses the Rust decoder.

AVIF stays with the media engine. HEIC input was reviewed and is **not** shipped:
the `heic` crate is AGPL-3.0 or commercial, and `libheif-rs` wraps the LGPL
libheif, which needs an HEVC decoder. HEVC is covered by patent pools, and no
license for redistribution was found. Windows can decode HEIC when Microsoft's
HEVC extension is installed, but many computers do not have it. Using that
decoder where present is the option worth examining next.

### Preview

`preview_outcome` runs the real plan for one job, measures the file, prepares
comparison pictures and deletes everything.

- It uses the planner, engines and verification that saving uses. There is no
  estimate and no separate preview quality.
- The file lives in a private folder under the system temporary directory, never
  beside the photo. The recovery journal covers it, so a crash is cleaned up at
  the next start.
- One preview runs at a time. A newer request replaces an older one, starting a
  conversion cancels it, and 60 seconds is the limit. The work is always awaited
  after cancellation, so nothing writes to a file that is being removed.
- Two pictures are returned: the whole image, at most 1280 px, and a 960 × 640
  close-up at actual pixels from the busiest part, where compression shows first.
- libwebp reports progress to Morflo, which can stop it. JPEG and PNG encoders
  write through a stream that refuses more bytes after cancellation.

The interface measures the selected photo first, then the other choices offered
for it, then the rest of a queue of up to 24 images. Stop ends all of it until
another photo or choice is made. After saving, the comparison stays only if the
saved file is byte for byte the previewed one, because the original may have been
edited in between. Video is not previewed:
trying it takes as long as converting it.

### Colour profiles

Photos from phones are often tagged with a wide-gamut ICC profile. The built-in
engine dropped it, and FFmpeg drops it when writing WebP, so colours looked dull.
The profile is now carried over for JPEG, PNG and WebP from the built-in engine,
and restored after an FFmpeg WebP encode. This also applies when metadata is
removed.

A profile can also name a device, its maker or its owner. Morflo therefore
rebuilds it (`colour_profile.rs`): colour tags are copied unchanged, while free
text, private tags, dates and device fields are replaced or left out. Classic lookup tables
are cut to their exact size; newer `mAB` tables are left out, so a profile that
relies on them falls back to its matrix or is dropped. Profiles that are malformed
or not RGB are dropped. FFmpeg copies the profile into JPEG
and PNG itself, unchanged, as it did before; that path is not cleaned.

FFmpeg also drops the profile when writing AVIF. That is **not** fixed.

## Consequences

- WebP output, and transparent "Smaller file", work on a computer without FFmpeg.
- Built-in WebP cannot exceed 16,383 px on a side, which is the format's limit.
- Comparing means encoding: selecting a photo now uses the processor for a moment.
- The two engines can give different sizes for the same choice. The preview shows
  the one that will actually be used.
