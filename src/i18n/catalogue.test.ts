import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { afterEach, describe, expect, test } from "vitest";

import { catalogues, copy, engineText, resolveLanguage, setLanguage } from ".";
import { en } from "./en";
import { engineMessages } from "./engine-messages";
import { readSourceText } from "./source-text";
import { getDemoFiles } from "../lib/demo";
import { failures } from "../lib/failures";

afterEach(() => setLanguage("en"));

/** Every sentence of a catalogue, with sample values filled in. */
function sentences(entry: unknown, path = ""): [string, string][] {
  if (typeof entry === "string") return [[path, entry]];
  if (typeof entry === "function") {
    const say = entry as (...values: unknown[]) => string;
    return [1, 2, 7].map((count) => [`${path}(${count})`, say(count, count + 1, 3, 4)]);
  }
  return Object.entries(entry as object).flatMap(([name, value]) =>
    sentences(value, path ? `${path}.${name}` : name),
  );
}

describe("interface wording", () => {
  const source = readSourceText();

  test("has no entry that nothing shows", () => {
    expect(source.unused).toEqual([]);
  });

  test("has no sentence written into a component", () => {
    expect(source.hardCoded).toEqual([]);
  });

  test.each(["ja", "zh-Hant"] as const)("says everything in %s", (language) => {
    // Names, units and pure punctuation read the same everywhere.
    const shared =
      /^(?:formats\.|units\.|wordmark|engineName|engineCommand|accessibility\.appName|completion\.multiSizeIcon|action\.outputTotal|outcome\.facts|live\.sentence)/u;
    const english = new Map(sentences(en));
    const spoken = sentences(catalogues[language]);
    expect(spoken.map(([path]) => path)).toEqual([...english.keys()]);
    for (const [path, text] of spoken) {
      expect(text.trim(), path).not.toBe("");
      if (!shared.test(path))
        expect(text, path).toMatch(/[\p{Script=Han}\p{Script=Hira}\p{Script=Kana}]/u);
    }
  });

  test("counts one thing as one", () => {
    // "See all" is offered only beside other files.
    const one = sentences(en).filter(
      ([path]) => path.endsWith("(1)") && path !== "yard.seeAll(1)",
    );
    for (const [path, text] of one) {
      expect(text, path).not.toMatch(
        /\ball 1\b|\b1 (?:(?!of )\w+ ){0,2}(?:files|pictures|videos)\b/u,
      );
      expect(text, path).not.toMatch(/\b1 still need\b/u);
    }
    expect(en.yard.washAll(1)).toBe("Wash the picture this way");
    expect(en.ledger.measuredOf(1, 1)).toBe("1 of 1 file measured");
    expect(en.live.retriesReady(0, 1)).toContain("1 still needs attention");
    expect(catalogues.ja.yard.washAll(1)).not.toContain("とも");
    expect(catalogues["zh-Hant"].yard.washAll(1)).not.toContain("都");
  });

  test("keeps Japanese and Chinese apart", () => {
    const chinese = [
      ...sentences(catalogues["zh-Hant"]),
      ...Object.entries(engineMessages).map(([key, text]) => [key, text["zh-Hant"]]),
    ];
    for (const [path, text] of chinese) {
      expect(text, path).not.toMatch(/[\p{Script=Hiragana}\p{Script=Katakana}]/u);
      expect(text, path).not.toMatch(/[这个们档图转换设无发给选择为删输网视频质]/u);
    }
  });
});

describe("engine sentences", () => {
  /** Seen only in logs, or under Technical details, which stay in English. */
  const technical = [
    /^(?:Preparing palette|Fitting size|Needs attention)$/u, // Phases, worded in the catalogue.
    /^\{(?:title|label|allowed_stem|width)\}/u,
    /^\{[^}]*\}(?:;|:| is | rejected| \()/u,
    /^(?:BUNDLE_|MANIFEST_|SYSTEM\\)/u,
    /^(?:Expected \{|Reviewed bundle|Session engine|Refused an unexpected|No development or)/u,
    /^(?:Development|System|Built-in image) engine$/u,
    /^(?:FFmpeg test adapter|Not specified|Converted file|Unnamed media)$/u,
    /^(?:Morflo failed to start|Morflo could not deliver|The destination reported)/u,
    /^The preview process did not expose/u,
    /^(?:\{stem\}|RGB|XYZ)/u,
  ];

  function spokenByEngine(): string[] {
    const directory = join("src-tauri", "src");
    return readdirSync(directory)
      .filter((name) => name.endsWith(".rs"))
      .flatMap((name) => {
        const [code = ""] = readFileSync(join(directory, name), "utf8").split(
          /#\[cfg\(test\)\]\s*\n(?:#.*\n)*mod /u,
        );
        return [...code.matchAll(/"((?:[^"\\]|\\[\s\S])*)"/gu)]
          .map(([, text = ""]) => text.replaceAll(/\\\r?\n\s*/gu, ""))
          .filter((text) => /^[A-Z{].* /u.test(text) && !/^\w+="/u.test(text));
      });
  }

  test("are all worded, and none is left over", () => {
    const spoken = spokenByEngine();
    expect(spoken.length).toBeGreaterThan(200);
    const wording = new Set(Object.keys(engineMessages));
    const missing = spoken.filter(
      (text) => !wording.has(text) && !technical.some((pattern) => pattern.test(text)),
    );
    expect([...new Set(missing)]).toEqual([]);

    const known = new Set([
      ...spoken,
      ...Object.values(failures).flatMap(({ title, message }) => [title, message]),
      "width",
      "height",
    ]);
    expect([...wording].filter((text) => !known.has(text))).toEqual([]);
  });

  test("are the ones the browser demo uses", () => {
    const states = [
      "queue",
      "active",
      "gif",
      "complete",
      "partial",
      "error",
      "recovery",
      "cut",
    ];
    const files = [...states, "video-unavailable"].flatMap((state) => getDemoFiles(state));
    for (const { error, warnings } of files) {
      for (const said of [...(error ? [error] : []), ...warnings]) {
        expect(engineMessages).toHaveProperty([said.title]);
        expect(engineMessages).toHaveProperty([said.message]);
      }
    }
  });

  test("keep the values the engine filled in", () => {
    for (const [english, text] of Object.entries(engineMessages)) {
      const [value] = /\{\w+\}/u.exec(english) ?? [];
      if (value) for (const said of Object.values(text)) expect(said).toContain(value);
    }
    setLanguage("ja");
    expect(engineText("Add no more than 500 files at once.")).toContain("500 件");
    expect(engineText("Output width must be between 1 and 32,768 pixels.")).toBe(
      "変換後の幅は 1 から 32,768 px の間にしてください。",
    );
    setLanguage("zh-Hant");
    expect(engineText("The detected FFmpeg build is missing WebP encoder.")).toBe(
      "找到的 FFmpeg 缺少 WebP 編碼器。",
    );
    // Something nobody has worded is still shown, as the engine said it.
    expect(engineText("A sentence from the future.")).toBe("A sentence from the future.");
  });
});

describe("choosing a language", () => {
  test("follows the computer, and never shows Simplified readers the wrong script", () => {
    expect(resolveLanguage("system", ["ja-JP", "en-US"])).toBe("ja");
    expect(resolveLanguage("system", ["zh-TW"])).toBe("zh-Hant");
    expect(resolveLanguage("system", ["zh-Hant-HK"])).toBe("zh-Hant");
    expect(resolveLanguage("system", ["zh-CN", "ja"])).toBe("ja");
    expect(resolveLanguage("system", ["zh-CN"])).toBe("en");
    expect(resolveLanguage("system", ["fr-FR"])).toBe("en");
    expect(resolveLanguage("zh-Hant", ["ja"])).toBe("zh-Hant");
  });

  test("changes the wording in use", () => {
    setLanguage("ja");
    expect(copy.yard.save).toBe("保存");
  });
});
