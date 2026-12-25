import { describe, expect, test } from "vitest";

import { formatBytes, formatMomentTime } from "./format";

test("counts a size as the size limit does", () => {
  expect(formatBytes(999)).toBe("999 B");
  expect(formatBytes(1_000)).toBe("1.0 KB");
  // A file just inside 1 MB never looks like more than 1 MB, nor like 1000 KB.
  expect(formatBytes(999_400)).toBe("999 KB");
  expect(formatBytes(999_999)).toBe("1.0 MB");
  expect(formatBytes(9_960)).toBe("10 KB");
  expect(formatBytes(2_500_000_000)).toBe("2.5 GB");
});

describe("formatMomentTime", () => {
  test("keeps tenths for short GIF ranges", () => {
    expect(formatMomentTime(12.4)).toBe("0:12.4");
  });

  test("carries rounded seconds into minutes and hours", () => {
    expect(formatMomentTime(59.96)).toBe("1:00.0");
    expect(formatMomentTime(3_600)).toBe("1:00:00.0");
  });

  test("bounds negative values and rejects non-finite values", () => {
    expect(formatMomentTime(-2)).toBe("0:00.0");
    expect(formatMomentTime(Number.NaN)).toBe("");
  });
});
