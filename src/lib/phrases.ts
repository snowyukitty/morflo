import { languageNow } from "../i18n";

/** Characters that lean on the word before them. */
const LEANS = /^[\p{Script=Hiragana}\p{P}\p{Zs}ー了的嗎呢吧過到得著完好]+$/u;
/** Characters that lean on the word after them. */
const OPENS = /[\p{Ps}\p{Pi}「『（不沒無已還會太很再這那一每各]$/u;

/**
 * Splits a Chinese or Japanese sentence where a reader would let it break.
 * Chromium breaks between any two characters, or with `keep-all` nowhere.
 */
export function phrases(sentence: string, language = languageNow()): string[] {
  if (language === "en" || !("Segmenter" in Intl)) return [sentence];
  const words = new Intl.Segmenter(language, { granularity: "word" }).segment(sentence);
  const parts: string[] = [];
  for (const { segment } of words) {
    const last = parts.at(-1);
    if (last !== undefined && (LEANS.test(segment) || OPENS.test(last)))
      parts[parts.length - 1] = last + segment;
    else parts.push(segment);
  }
  return parts;
}
