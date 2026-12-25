import { expect, test } from "vitest";

import { catalogues } from ".";
import japanese from "../assets/fonts/dela-cjk.json";
import chinese from "../assets/fonts/noto-tc-black.json";
import { engineMessages } from "./engine-messages";

function sentences(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "function")
    return [String((value as (...values: number[]) => unknown)(2, 3, 4, 5))];
  return value && typeof value === "object" ? Object.values(value).flatMap(sentences) : [];
}

const missing = (lines: string[], covered: string) => [
  ...new Set(lines.flatMap((line) => Array.from(line).filter((one) => !covered.includes(one)))),
];

// A heading with one letter from another font looks broken.
// When this fails, run scripts/build-fonts.py again.
test("the heavy fonts have every character a heading can show", () => {
  const engine = Object.values(engineMessages);
  const { yard } = catalogues["zh-Hant"];
  expect(
    missing([...sentences(catalogues.ja), ...engine.map(({ ja }) => ja)], japanese),
  ).toEqual([]);
  expect(missing([yard.sheet, yard.letGo, yard.home, yard.ways.own], japanese)).toEqual([]);
  expect(
    missing(
      [...sentences(catalogues["zh-Hant"]), ...engine.map((line) => line["zh-Hant"])],
      chinese,
    ),
  ).toEqual([]);
});
