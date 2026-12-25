# Changelog

## 0.4.0 — 2026-12-26

The first Morflo you can download. For Windows 11, 64-bit.

### The washing line

- **New look.** Files hang on a washing line, a file's size is its weight, and
  saving is the wash. It has a day and a night, its own typefaces and drawings,
  and stands still when reduced motion is on. Nothing moves when nothing happens.
- **Transparency is kept by default.** Morflo now looks at the pixels: a picture
  that is really see-through starts with a way that keeps it, so a transparent
  PNG no longer becomes a JPEG unless you choose one. A picture with an alpha
  channel but no clear pixel keeps its earlier default.
- A way that fills the clear parts says so, and its picture shows the filled result.
  Before you save, Morflo also says how many pictures will be filled and how many
  come out heavier than their original.
- **Canceling is fast.** It shows **Stopping…** until the encoder has really
  stopped. On Windows this took about 2 seconds, sometimes 10, and now takes a
  fraction of a second.
- **Closing while converting leaves nothing behind.** Morflo stops its encoder and
  removes the unfinished file before it ends. Before, the file stayed beside the
  original until the next start. If the disk does not answer within ten seconds,
  Morflo leaves, and the next start still removes it.
- Morflo never starts an encoder it could not stop. If Windows refuses that control,
  Morflo says so and converts nothing.
- Sizes count 1 KB as 1,000 bytes everywhere, like the size limit. File Explorer
  counts 1,024 and shows a little less.
- Fixed: a job that ended while the language was being changed could look as if it
  still ran. A GIF preview could belong to a slightly different range. News of an earlier run
  could be taken for news of a retried one.
- **Fixed: a PNG made from a JPEG photo had slightly wrong colours** when FFmpeg did
  the work. Green was about 1 level of 255 too dark across the picture. In a 12
  megapixel example, 1% of the pixels, at coloured edges, were more than 10 levels
  off, and the worst 78. Now none is off by more than 4. Such a PNG is about 8%
  larger. Convert a photo again if its exact colours matter to you.
- PNGs made from lossy WebP and from most AVIF pictures had the same mistake, and it is
  fixed too. In the same photo as WebP the average error goes from 1.2 levels to 0.1 and
  the worst from 62 to 2. Lossless WebP and pictures with full-size colour were right
  already and come out as before.
- The same mistake was smaller in icons made from JPEG photos, in small previews, and
  in GIFs, which came out 1 to 2 levels darker than their video. It is fixed there too.
- **A picture that was cut short is no longer saved as if it were whole.** An
  interrupted download or copy can leave a JPEG that opens with its lower part
  grey or green, and Morflo converted it without a word. Now it says that part of the
  picture is missing as soon as the file is added, tears a corner off its cloth, and
  leaves it out of saving and of washing all until you choose **Use what is left**. A cut
  PNG, WebP, AVIF or BMP cannot be read at all, and says so when it is added.
- A video that ends early says so before it is saved, and is converted as far as it goes.
- When a copy has fewer pixels, the word about lint says so. Lint is measured at the
  size of the screen, where lost pixels do not show.
- In a low window the buttons for a GIF no longer cover the bottom of the film strip.
- The interface speaks English, Japanese and Traditional Chinese.
- Without FFmpeg, a video says what is missing and that pictures work without it, and
  **How to add FFmpeg** shows one line to paste. The button was there before, but a
  real computer never showed it.
- An FFmpeg that winget offers through a link is found. Before, Morflo refused it.
- The licences of everything inside Morflo are installed beside the app, in `licenses`.
- Settings show the version and who made Morflo.
- Fixes from upstream for reading data and addresses (`serde_json`, `url`, `cookie`).
- **Check the lint** shows where the result differs most from the original.
- One button per picture way, each with its real picture and measured size, and one
  way for all pictures at once.
- Closing a dialog no longer takes the keyboard back from a control you have
  already moved to.
- Names changed: Convert is now **Save**, Smaller file is **Keep full size**,
  Close-up is **Up close**, and Manual settings is **Change…**.

### See the result before saving

- Selecting a photo shows the original and the result side by side under one
  slider, with the real size of the converted file. A close-up shows actual
  pixels. Nothing is saved until you choose Convert.
- Each offered choice, and each photo in a queue of up to 24, shows its measured
  size. Previews stop when a conversion starts and can be stopped by hand.
- WebP output works without FFmpeg, including for transparent images.
- Colour profiles are kept in JPEG, PNG and WebP. Wide-gamut phone photos no
  longer turn dull. AVIF written by FFmpeg still loses the profile.
- Queue rows are more compact, small text is larger, and the selected photo is
  the largest thing on the screen.

### Output size limits, conversion ledger and batch recovery

- Optional per-file KB/MB ceilings for images and MP4/WebM, including same-format
  recompression. Quality/bitrate attempts are bounded; only inspected results
  within the byte limit are published. Unreachable limits fail with cleanup.
- Built-in JPEG fitting works without FFmpeg. PNG/ICO preserve their lossless
  behavior and do not silently resize. GIF byte limits remain unavailable.
- Fitting reports an indeterminate phase until validation, preserving clear
  progress across repeated encodes. Video keeps full duration and mapped audio
  tracks; source, metadata, animation and collision choices remain in effect.
- Decimal input, unit conversion, mixed-media batch scoping, minimum-size
  layout, typed validation and final publication safety have regression coverage.
- Refreshed vulnerable development dependencies and their locked transitive
  graph without adding a runtime dependency or weakening the advisory gate.

- Source-to-output rows pair recognizable previews with planned settings, actual
  dimensions, measured bytes, signed size changes and direct Reveal actions.
- Honest batch totals compare only successful measured files, including larger
  outputs. Row positions remain stable when planned targets become results.
- All files, Needs attention and Completed views make mixed batches navigable.
  Hidden files are excluded from selection edits and keyboard removal.
- Prepare retries restores failed/canceled jobs for settings review, serially
  reinspecting unreadable sources when needed. It preserves successful results,
  does not start conversion, and retains existing animation consent decisions.
- Refined responsive layout, paired thumbnails, progressive manual settings,
  explicit unavailable-video recovery, keyboard focus and light/dark themes.
- Real native screenshots and 1200/480/320-pixel showcase assets replace
  illustrative results, with original sample provenance and repeatable capture.
- Expanded Windows batch evidence covers multiple failures, failed reinspection,
  recovery without reprocessing successful files, and unchanged source hashes.

## 0.3.0 source checkpoint

### Added

- Image outcomes for Easy to share, Smaller file and Keep transparency.
- Sharing fits known large images within 1920 × 1920 px without enlargement
  or cropping. Smaller-file processing preserves alpha and explains PNG growth.
- Per-image outcome resolution in mixed selections, with unchanged video,
  metadata, animation, destination and collision choices.
- English guides for offline compression, resizing, PNG to JPEG and WebP to
  PNG, plus contribution guidance and privacy-conscious issue forms.

### Fixed

- Default image recommendations now use the active capability registry. JPEG
  input no longer defaults to unavailable WebP on a computer without FFmpeg.
- Intake and inspection retry obtain current capabilities before choosing defaults.
- The version badge reads the package version instead of a hard-coded 0.1.
- Windows packaging validates the current version's installer while preserving
  older installer artifacts in the same output directory.
- Patched development-tool transitive dependencies and expanded the quality
  gate's npm audit to include development dependencies.
- README and distribution guidance distinguish built-in images from optional
  media-engine capabilities and no longer treat the application license as undecided.

This is a source checkpoint, not a published signed installer release.

## 0.2.2

- Compatibility retry for legacy ffprobe metadata sections.
- Legacy video frame-synchronization flags and native image-inspection fallback.
- Capability-aware fixture generation and version-aware installer testing.

## 0.2.1

- Header-based decode budgets protect the built-in engine from oversized
  declared image surfaces before materializing them.

## 0.2.0

- Built-in image inspection and PNG, JPEG and multi-resolution ICO output.
- Common image work can run without an external media engine.
