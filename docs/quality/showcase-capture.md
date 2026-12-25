# Pictures of the app

The pictures under `docs/assets/washing-line/` are unretouched captures of the real
application window's contents, without its title bar. The files are real, the
conversions are real, and the sizes are measured. Nothing is painted in later.

## Make them again

On Windows, with the repository's dependencies and the Rust toolchain. If the computer
has FFmpeg, the app uses it and the sizes differ:

```powershell
pnpm install --frozen-lockfile
pnpm samples:showcase
pnpm trial:windows
pnpm capture:showcase
```

`trial:windows` builds the app with an identifier of its own. `capture-showcase.mjs`
starts that build with its own settings and temporary files, so an installed Morflo
is neither read nor changed. It copies the samples, uses the app's own controls,
checks that the originals did not change, and writes `provenance.json` with the
source tree, the executable's hash and the sizes. The size of the window is set
through a debugging port that exists only for that run.

## Sample pictures

The three samples are drawings made for Morflo by
`scripts/generate-showcase-samples.mjs` from SVG shapes in that file. They use no
photographs, no generated-image service and no remote asset, and share this
project's `MIT OR Apache-2.0` license.

| Sample               | Original            | Saved as          | Observed size   |
| -------------------- | ------------------- | ----------------- | --------------- |
| Coastal morning.png  | 2400 × 1600, opaque | JPEG, 2400 × 1600 | 341 KB → 157 KB |
| Citrus study.png     | 1800 × 2200, opaque | JPEG, 1800 × 2200 | 951 KB → 168 KB |
| Botanical cutout.png | 1200 × 1200, clear  | PNG, 1200 × 1200  | 78 KB → 78 KB   |

These are measurements of these drawings on one computer without FFmpeg, not a promise.
With FFmpeg the two JPEGs come out lighter.

## The pictures

- `morflo-1200x750.png`: one photo, for the README and other sites.
- `photo.png`, `photo-night.png`, `photo-780x620.png`: the same by day, at night and
  in the smallest window.
- `transparency-kept.png`, `transparency-filled.png`: what a see-through picture
  starts with, and what choosing JPEG would do to it.
- `all.png`, `all-saved.png`, `saved.png`: several files before and after saving.

Suggested alt text for `morflo-1200x750.png`: **A picture on a washing line. The
original hangs left of a red peg, the JPEG right of it, both with their size. Other
ways to convert it hang below.**

## Limits

The captures come from one Windows computer and an unsigned local build that finds no
FFmpeg, because that is what most people see first. There are no macOS or Linux captures.
