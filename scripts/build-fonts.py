"""Cuts the interface fonts down to the characters Morflo shows.

    python scripts/build-fonts.py <folder with caprasimo.ttf, figtree.ttf, dela.ttf,
                                      notosanstc.ttf>

Needs fontTools and brotli. Headings are set whole in
one heavy face per language, so run this again after changing a catalogue; `fonts.test.ts` says when.
"""

import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "src/assets/fonts"
LATIN = (
    "U+0020-007E,U+00A0,U+00B7,U+00D7,U+2013,U+2014,U+2018,U+2019,"
    "U+201C,U+201D,U+2026,U+2192,U+2264"
)


def characters(*names: str) -> str:
    """Every character of these catalogues, so no heading can miss one."""
    found = set("".join((ROOT / f"src/i18n/{name}.ts").read_text("utf-8") for name in names))
    return "".join(sorted(character for character in found if character.isprintable()))


def engine_wording(language: str) -> str:
    text = (ROOT / "src/i18n/engine-messages.ts").read_text("utf-8")
    key = re.escape(language)
    return "".join(re.findall(rf'"?\b{key}"?:\s*"((?:[^"\\]|\\.)*)"', text))


def subset(source: Path, name: str, *choice: str) -> None:
    subprocess.run(
        [
            sys.executable,
            "-m",
            "fontTools.subset",
            str(source),
            "--flavor=woff2",
            f"--output-file={OUTPUT / name}",
            "--layout-features=kern,liga,palt,mark",
            # The licence travels inside the file as well.
            "--name-IDs=*",
            *choice,
        ],
        check=True,
    )


def black(sources: Path) -> Path:
    from fontTools.ttLib import TTFont
    from fontTools.varLib import instancer

    result = sources / "notosanstc-black.ttf"
    if not result.exists():
        font = instancer.instantiateVariableFont(
            TTFont(sources / "notosanstc.ttf"), {"wght": 900}, updateFontNames=True
        )
        font.save(result)
    return result


if __name__ == "__main__":
    from fontTools.ttLib import TTFont

    sources = Path(sys.argv[1])
    subset(sources / "caprasimo.ttf", "caprasimo-latin.woff2", f"--unicodes={LATIN}")
    subset(sources / "figtree.ttf", "figtree-latin.woff2", f"--unicodes={LATIN}")
    heavy = {
        "dela-cjk": (sources / "dela.ttf", characters("ja") + engine_wording("ja")),
        "noto-tc-black": (black(sources), characters("zh-hant") + engine_wording("zh-Hant")),
    }
    # The large Chinese lines keep the sign painter's letters.
    zh = (ROOT / "src/i18n/zh-hant.ts").read_text("utf-8")
    for entry in ("sheet", "letGo", "home", "own"):
        line = re.search(rf'^\s+{entry}: "(.*)",$', zh[zh.index("  yard: {") :], re.M)
        heavy["dela-cjk"] = (heavy["dela-cjk"][0], heavy["dela-cjk"][1] + line[1])
    for name, (source, text) in heavy.items():
        wanted = "".join(sorted(set(text)))
        subset(source, f"{name}.woff2", f"--text={wanted}")
        covered = set(TTFont(OUTPUT / f"{name}.woff2").getBestCmap())
        missing = [character for character in wanted if ord(character) not in covered]
        if missing:
            raise SystemExit(f"{name} has no {''.join(missing)}: reword those lines")
        (OUTPUT / f"{name}.json").write_text(
            json.dumps(wanted, ensure_ascii=False) + "\n", "utf-8", newline="\n"
        )
