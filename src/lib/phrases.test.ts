import { expect, test } from "vitest";

import { phrases } from "./phrases";

test("turns a line between phrases and never loses a character", () => {
  const damaged = phrases("這個檔案似乎損壞了", "zh-Hant");
  expect(damaged).toContain("似乎");
  expect(damaged.at(-1)).toBe("損壞了");
  const japanese = phrases("このファイルは壊れているようです", "ja");
  expect(japanese.join("")).toBe("このファイルは壊れているようです");
  expect(japanese.length).toBeGreaterThan(1);
  // No part starts with a particle or a mark.
  for (const part of japanese.slice(1)) expect(part).not.toMatch(/^[はがをにでと。、]/u);
  expect(phrases("Stays one piece", "en")).toEqual(["Stays one piece"]);
});
