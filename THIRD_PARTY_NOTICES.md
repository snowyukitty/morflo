# Third-party notices

Morflo's own source is dual licensed `MIT OR Apache-2.0`; see [LICENSING.md](LICENSING.md). This file records third-party components used by the source tree or local validation, under their own terms.

**In the Windows app:** the full licence text of every component compiled into it is in
[THIRD-PARTY-LICENSES.txt](src-tauri/licenses/THIRD-PARTY-LICENSES.txt). The installer
puts that file, and Morflo's own two licences, into the `licenses` folder beside the
app. `pnpm generate:licenses` writes it from the lockfiles, and `pnpm check` fails when a
component changed.

## Runtime source dependencies

The runtime npm packages declare only MIT, Apache-2.0, and ISC terms:

- Tauri JavaScript API and dialog plugin — Apache-2.0 OR MIT
- React, React DOM, and Scheduler — MIT
- Lucide React — ISC (glyphs are interface aids, not the Morflo identity)

The locked Rust graph contains 501 registry packages for the recorded
all-platform metadata resolution and no missing declared license field. Direct
runtime crates include Tauri, serde/serde_json, SHA-2, Tokio/tokio-util, thiserror,
base64, UUID, which, dunce, libc, windows-sys, the Tauri single-instance
plugin, and the `image` crate under their individual lock-resolved terms. `tauri-plugin-single-instance`
declares Apache-2.0 OR MIT. `dunce` declares CC0-1.0 OR MIT-0 OR Apache-2.0.
`src-tauri/Cargo.lock` and `pnpm-lock.yaml` remain the exact component inventories;
this summary does not replace their upstream license texts.

## Fonts in the interface

Morflo carries four typefaces, cut down to the characters it shows by
`scripts/build-fonts.py`. All are licensed under the SIL Open Font License 1.1.
The full licence text of each is beside it in `src/assets/fonts`.

| File                    | Typeface                 | Copyright                                                                               |
| ----------------------- | ------------------------ | --------------------------------------------------------------------------------------- |
| `caprasimo-latin.woff2` | Caprasimo                | 2023 The Caprasimo Project Authors (https://github.com/docrepair-fonts/caprasimo-fonts) |
| `figtree-latin.woff2`   | Figtree, variable weight | 2022 The Figtree Project Authors (https://github.com/erikdkennedy/figtree)              |
| `dela-cjk.woff2`        | Dela Gothic One          | 2020 The Dela Gothic Project Authors (https://github.com/syakuzen/DelaGothic)           |
| `noto-tc-black.woff2`   | Noto Sans TC, Black      | 2014-2021 Adobe (http://www.adobe.com/), with Reserved Font Name 'Source'               |

Running Japanese and Chinese text uses the fonts already on the computer. Only
headings and buttons are set in Dela Gothic One and Noto Sans TC.

## Built-in image engine

Morflo compiles its own image engine from `image` 0.25 and that crate's decoder
and encoder graph, so common image conversion works with no external media
engine installed. Unlike FFmpeg, every one of these components is permissively
licensed and can be redistributed inside Morflo. The terms resolved on
2026-09-03 were:

| Component                               | License                              |
| --------------------------------------- | ------------------------------------ |
| `image`                                 | MIT OR Apache-2.0                    |
| `image-webp`                            | MIT OR Apache-2.0                    |
| `zune-jpeg`, `zune-core`                | MIT OR Apache-2.0 OR Zlib            |
| `gif`, `weezl`                          | MIT OR Apache-2.0                    |
| `half`, `byteorder-lite`                | MIT OR Apache-2.0 / Unlicense OR MIT |
| `tiff`, `fax`, `color_quant`, `crunchy` | MIT                                  |
| `quick-error`                           | MIT/Apache-2.0                       |
| `moxcms`, `pxfm`                        | BSD-3-Clause OR Apache-2.0           |
| `zerocopy`, `zerocopy-derive`           | BSD-2-Clause OR Apache-2.0 OR MIT    |
| `libwebp-sys` 0.14.5                    | MIT                                  |
| libwebp 1.6.0, compiled from its source | BSD-3-Clause, with a patent grant    |

libwebp is Copyright (c) 2010, Google Inc. Its license text and the separate
`PATENTS` grant are both in THIRD-PARTY-LICENSES.txt.

None of these is copyleft, so the redistribution constraint recorded below for
FFmpeg does not apply to them. `src-tauri/Cargo.lock` remains the exact
inventory.

## Development/test dependencies

- Vite — MIT
- Vitest — MIT
- Testing Library packages — MIT
- Playwright — Apache-2.0
- axe-core — MPL-2.0

## External media engines

FFmpeg and ffprobe are executed as external programs when a compatible
installation is discovered. Since ADR 0007 they are optional: without them
Morflo converts images on its built-in engine, and video, animated GIF and
AVIF report that they need a media engine. They are not committed to this repository. The observed local development build reports GPLv3-or-later because GPL components are enabled. See `docs/legal/media-engine-distribution.md` for exact local evidence and release obligations.

Morflo includes a versioned technical intake schema and offline verifier for a
future reviewed sidecar, but no sidecar manifest digest or media-engine binary
is approved, committed, or included at this checkpoint. A verifier pass would
not itself establish license, patent, commercial-use, or redistribution safety.
The candidate dossier command records explicitly unreviewed file, build,
library, and capability observations only. It does not generate a notice,
source offer, license declaration, approval, or right to distribute any
observed component.

gifski and libvips were researched but are not included in Morflo v0.1.

## Known advisories

Checked on 2026-12-26 with `pnpm audit` and `cargo-audit 0.22.2`. No known vulnerability
affects a component of the Windows app. In the npm development tools, two moderate
advisories remain against `minimatch`, which only the linter uses. RustSec lists some
unmaintained crates: `unic-*` is part of the Windows app through Tauri, and the others
are build tools or belong to the Linux desktop libraries.
