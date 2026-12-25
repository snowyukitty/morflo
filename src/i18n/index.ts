import { en } from "./en";
import { ja } from "./ja";
import { engineMessages } from "./engine-messages";
import { zhHant } from "./zh-hant";

/** The same entries as English, with any wording. */
type Wording<T> = T extends string
  ? string
  : T extends (...values: infer Values) => string
    ? (...values: Values) => string
    : { [Key in keyof T]: Wording<T[Key]> };

export type Copy = Wording<typeof en>;
export type Language = "en" | "ja" | "zh-Hant";
export type LanguagePreference = "system" | Language;

/** Each language is named in itself, so it can be found by whoever reads it. */
export const languageNames: Record<Language, string> = {
  en: "English",
  ja: "日本語",
  "zh-Hant": "繁體中文",
};

export const catalogues: Record<Language, Copy> = { en, ja, "zh-Hant": zhHant };

/** The wording in use. Read it while rendering, never keep a sentence from it. */
export let copy: Copy = en;
let current: Language = "en";

export function setLanguage(language: Language): void {
  copy = catalogues[language];
  current = language;
}

export const languageNow = (): Language => current;

/** Reads a stored or requested language, if it is one Morflo speaks. */
export function languageOf(value: unknown): Language | undefined {
  return (Object.keys(languageNames) as Language[]).find((language) => language === value);
}

/** The first language someone reads that Morflo also speaks. */
export function resolveLanguage(
  preference: LanguagePreference,
  readable: readonly string[] = navigator.languages,
): Language {
  if (preference !== "system") return preference;
  for (const tag of readable) {
    const [language, ...rest] = tag.toLowerCase().split("-");
    if (language === "en" || language === "ja") return language;
    if (language === "zh" && rest.some((part) => ["hant", "tw", "hk", "mo"].includes(part))) {
      return "zh-Hant";
    }
  }
  return "en";
}

/** Say what the engine said in the chosen language, or as it said it. */
export function engineText(sentence: string): string;
export function engineText(sentence: string | undefined): string | undefined;
export function engineText(sentence: string | undefined): string | undefined {
  if (sentence === undefined || current === "en") return sentence;
  const exact = engineMessages[sentence];
  if (exact) return exact[current];
  for (const [pattern, wording] of Object.entries(engineMessages)) {
    const name = /\{\w+\}/u.exec(pattern)?.[0];
    if (name === undefined) continue;
    const [before = "", after = ""] = pattern.split(name);
    if (
      sentence.length <= before.length + after.length ||
      !sentence.startsWith(before) ||
      !sentence.endsWith(after)
    )
      continue;
    const value = sentence.slice(before.length, sentence.length - after.length);
    return wording[current].replace(name, () => engineText(value));
  }
  return sentence;
}
