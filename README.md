# Morflo

**Convert, resize, and compress images on your Windows desktop. Your files stay local.**

Morflo helps you prepare a photo for sharing, turn WebP into PNG, convert PNG to
JPEG, or process a batch without touching the originals. Common image work uses
an image engine built into the app: no account, upload, or FFmpeg setup required.
Video conversion and animated GIF creation use a compatible locally installed
FFmpeg/ffprobe pair when one is available.

**[Download Morflo 0.4.0 for Windows](https://github.com/snowyukitty/morflo/releases/latest)** ·
[See the introduction page](https://morflo.pages.dev/)

[Getting started](docs/guides/getting-started.md) ·
[Compress images](docs/guides/compress-images-offline.md) ·
[Output size limits](docs/guides/output-size-limit.md) ·
[Supported formats](#supported-formats) ·
[Roadmap](docs/product/roadmap.md) ·
[Contribute](CONTRIBUTING.md)

![A photo on the washing line: the original on the left of the peg, the JPEG on the right, both sizes, and the other ways to convert it hanging below](docs/assets/washing-line/morflo-1200x750.png)

_The real app with one of the project's own drawings, really converted and not
yet saved, on a computer without FFmpeg. [At night](docs/assets/washing-line/photo-night.png) ·
[Several files](docs/assets/washing-line/all-saved.png) ·
[How the pictures are made](docs/quality/showcase-capture.md)._

## The washing line

A file hangs on a line. Its size is its weight, so a heavy file pulls the line
down, and saving is the wash. The original is never washed: it stays as it was.

- **See it first.** The selected picture is converted for real in temporary
  storage and hung beside the original, with its measured size. Slide the red
  peg to compare, look **Up close**, or **Check the lint** to see where the
  picture changed most. Nothing is saved until **Save**.
- **Easy to share** makes a balanced JPEG and fits large pictures within
  1920 × 1920 px. Small pictures are not enlarged.
- **Keep full size** keeps the dimensions and makes the file lighter: JPEG, or
  WebP for a picture you can see through.
- **Keep transparency** writes a PNG. A see-through picture starts with a way that
  keeps it. A way that fills the clear parts says so and shows the filled result
  before you save.
- **Under … MB** sets a maximum for a picture. Limits for MP4 and WebM, and
  limits in KB, are under **Change…**. Only results that fit are saved, and an
  impossible limit reports an error. PNG and ICO stay lossless; GIF has no limit.
- **Your own way** opens format, size, quality, metadata, destination and what to
  do when a file already exists.
- **Every way shows its own measured size.** A result can be heavier than its
  original. Morflo says so before you save.
- **Several files** hang side by side. Wash them all the same way, or choose a way
  for each. Totals count only measured files.
- **Interrupted batches** keep what was saved. Canceled and failed files wait
  under **Needs attention** and can be prepared again together.
- **Video** becomes MP4, WebM or a short GIF. Slide two pegs along real frames to
  choose the moment.

Everything works from the keyboard. The interface speaks English, Japanese and
Traditional Chinese, and has a day and a night.

**Save** converts all ready files. An animated picture asks before it becomes its
first frame.

## Download

[Get Morflo 0.4.0](https://github.com/snowyukitty/morflo/releases/latest), a Windows
installer for one person's account. No administrator is needed.

- **Windows 11, 64-bit.** Windows 10, macOS and Linux builds are not offered.
- **The file is not signed.** Windows may warn, and a PC with Smart App Control turned
  on will not open it. The release page lists the SHA-256 to compare.
- **Videos, GIFs and AVIF need FFmpeg**, a free program that does not come with Morflo.
  JPEG, PNG, WebP and ICO pictures do not, though JPEGs come out lighter with it. In Morflo, **Settings → Open engine
  diagnostics** shows how to add it.
- **WebView2** is part of Windows 11. If it is missing, the installer downloads it from
  Microsoft.

You can also [build it from source](docs/development.md).

## Supported formats

Availability comes from the active Rust capability registry. A filename
extension alone never makes an output available.

| Work                        | Built into Morflo                     | With a compatible local media engine                   |
| --------------------------- | ------------------------------------- | ------------------------------------------------------ |
| Read common images          | PNG, JPEG, WebP, GIF, BMP, TIFF, ICO  | Additional formats depend on the engine                |
| Write images                | PNG, JPEG, WebP, multi-resolution ICO | AVIF as well, when a validated encoder is available    |
| Resize and batch images     | Yes                                   | Yes                                                    |
| Preserve transparency       | PNG, WebP and ICO                     | PNG, WebP, AVIF and ICO as supported                   |
| Keep source metadata        | Unavailable; choose Remove explicitly | Best-effort mapping, not byte-identical preservation   |
| Convert video               | Unavailable                           | MP4 and WebM when required codecs are available        |
| Create a short animated GIF | Unavailable                           | Local moment strip, range preview and palette pipeline |
| HEIC/HEIF                   | Not verified                          | Not advertised as supported                            |

[Conversion evidence](docs/media/conversion-matrix.md) separates
built-in tests from development-engine tests. No media-engine binary is included
in the source repository or ordinary package.

## Privacy and safe outputs

- Media, names, paths, metadata and thumbnails stay on your device.
- There are no accounts, ads, analytics, crash uploads or conversion-time
  network calls. Runtime assets are local.
- Original files stay unchanged. Existing outputs receive a numeric suffix
  by default; replacement is never silent.
- Output is written to an owned temporary file and published only after a
  successful conversion and output inspection.
- The list of files and their previews last only for the session. Thumbnails load
  one at a time and are released offscreen.
- On Windows, Morflo can be an **Open with** candidate for its conservative
  handler set. It does not take over your default apps.

## Learn and help

- [Convert PNG to JPEG and WebP to PNG](docs/guides/convert-images.md)
- [Compress and resize images offline](docs/guides/compress-images-offline.md)
- [Fit images and videos within an output size limit](docs/guides/output-size-limit.md)
- [Recover an interrupted batch](docs/guides/batch-recovery.md)
- [Report a bug](https://github.com/snowyukitty/morflo/issues/new?template=bug_report.yml)
- [Suggest an improvement](https://github.com/snowyukitty/morflo/issues/new?template=feature_request.yml)
- [Security reporting](SECURITY.md)
- [Build, test and package](docs/development.md)
- [Changelog](CHANGELOG.md), [credits](CREDITS.md) and [roadmap](docs/product/roadmap.md)

## License

Morflo's source, including its built-in image engine, is dual licensed under
[MIT](LICENSE-MIT) OR [Apache-2.0](LICENSE-APACHE), at your option.
See [LICENSING.md](LICENSING.md) and [third-party notices](THIRD_PARTY_NOTICES.md).
The drawings, the icon and the name Morflo are Snowy's own and not under those
licenses; [ARTWORK.md](ARTWORK.md) says what you may do with them.
An external FFmpeg build has its own terms. Redistributing an engine requires
separate review of the exact build; see
[media-engine distribution](docs/legal/media-engine-distribution.md).

## Credit

Made by [Snowy](https://github.com/snowyukitty), who designed, drew and wrote it.
つくった人：[Snowy](https://github.com/snowyukitty) · 作者：[Snowy](https://github.com/snowyukitty)

A ready-made credit line, and everybody whose work is inside Morflo, is in
[CREDITS.md](CREDITS.md).
