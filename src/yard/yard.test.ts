import { describe, expect, test } from "vitest";

import { clothFor, HEM, yardFor } from "./layout";
import { ballRadius, lintAmount, measureLint } from "./lint";
import { ropePath } from "./Rope";

function picture(width: number, height: number, level: (x: number, y: number) => number) {
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1)
      pixels.fill(level(x, y), (y * width + x) * 4, (y * width + x) * 4 + 3);
  return pixels;
}

describe("lint", () => {
  test("is nothing when nothing was removed", () => {
    const same = picture(400, 300, (x) => x % 200);
    const lint = measureLint(same, same, 400, 300);
    expect(lint.mean).toBe(0);
    expect(Math.max(...lint.thick)).toBe(0);
    expect(lintAmount(lint)).toBe("hardly");
  });

  test("lies where the picture changed, and grows with the loss", () => {
    const before = picture(400, 300, () => 100);
    const changed = (by: number) =>
      measureLint(
        before,
        picture(400, 300, (x) => (x < 80 ? 100 + by : 100)),
        400,
        300,
      );
    const lint = changed(40);
    expect(lint.mean).toBeCloseTo(8, 0);
    expect(lint.thick[5 * lint.columns + 10]).toBeGreaterThan(0.9);
    expect(lint.thick[5 * lint.columns + lint.columns - 10]).toBe(0);
    expect(lintAmount(lint)).toBe("much");
    expect(ballRadius(lint)).toBeGreaterThan(ballRadius(changed(10)));
  });
});

describe("the yard", () => {
  test.each([
    [780, 620],
    [1240, 800],
    [1080, 1920],
    [3840, 2160],
  ])("keeps every shape of picture between its ropes at %i by %i", (width, height) => {
    const yard = yardFor(width, height);
    for (const ratio of [1 / 200, 0.5, 0.75, 1, 4 / 3, 16 / 9, 200]) {
      const cloth = clothFor(yard, ratio);
      expect(cloth.left).toBeGreaterThan(yard.tight ? 100 : 180);
      expect(cloth.left + cloth.width).toBeLessThan(yard.width - 100);
      expect(yard.ropeY + 58 + cloth.height).toBeLessThanOrEqual(yard.bandTop);
      expect(cloth.width - cloth.picture.width).toBe(HEM * 2);
    }
  });

  test("a rope passes through each peg", () => {
    expect(ropePath([])).toBe("");
    expect(
      ropePath([
        [0, 0],
        [100, 20],
      ]),
    ).toMatch(/^M0\.0 0\.0Q50\.0 12\.2 100\.0 20\.0$/);
  });
});
