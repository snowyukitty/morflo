/* eslint-disable @typescript-eslint/no-non-null-assertion --
   Every index below is computed inside the bounds of the grid it reads. */
import { random } from "./random";

/** What a conversion took out of a picture, measured from the two pictures. */
export interface Lint {
  /** How thick it lies in each cell, from 0 to 1. */
  thick: Float32Array;
  /** Mean difference in each cell, in colour levels from 0 to 255. */
  loss: Float32Array;
  /** The original colour of each cell. */
  tone: Float32Array;
  columns: number;
  rows: number;
  /** Mean difference over the whole picture, in colour levels from 0 to 255. */
  mean: number;
}

const COLUMNS = 210;

/** Measures two pictures of the same width and height, given as RGBA bytes. */
export function measureLint(
  before: Uint8ClampedArray,
  after: Uint8ClampedArray,
  width: number,
  height: number,
): Lint {
  const columns = Math.min(COLUMNS, width);
  const size = width / columns;
  const rows = Math.max(1, Math.ceil(height / size));
  const cells = columns * rows;
  const loss = new Float32Array(cells);
  const count = new Float32Array(cells);
  const tone = new Float32Array(cells * 3);
  let sum = 0;
  for (let y = 0; y < height; y += 1) {
    const row = Math.min(rows - 1, Math.floor(y / size)) * columns;
    for (let x = 0; x < width; x += 1) {
      const pixel = (y * width + x) * 4;
      const cell = row + Math.min(columns - 1, Math.floor(x / size));
      const difference =
        (Math.abs(before[pixel]! - after[pixel]!) +
          Math.abs(before[pixel + 1]! - after[pixel + 1]!) +
          Math.abs(before[pixel + 2]! - after[pixel + 2]!)) /
        3;
      loss[cell]! += difference;
      count[cell]! += 1;
      for (let channel = 0; channel < 3; channel += 1)
        tone[cell * 3 + channel]! += before[pixel + channel]!;
      sum += difference;
    }
  }
  for (let cell = 0; cell < cells; cell += 1) {
    const pixels = count[cell]! || 1;
    loss[cell]! /= pixels;
    for (let channel = 0; channel < 3; channel += 1) tone[cell * 3 + channel]! /= pixels;
  }

  const near = new Float32Array(cells);
  for (let y = 0; y < rows; y += 1)
    for (let x = 0; x < columns; x += 1) {
      let value = 0;
      let weight = 0;
      for (let down = -1; down < 2; down += 1)
        for (let across = -1; across < 2; across += 1) {
          if (x + across < 0 || x + across >= columns || y + down < 0 || y + down >= rows)
            continue;
          const share = across || down ? 1 : 3;
          value += loss[(y + down) * columns + x + across]! * share;
          weight += share;
        }
      near[y * columns + x] = value / weight;
    }
  // The picture's own ordinary loss counts as clean, but never more than five
  // levels of it. The scale is set by its worst places, but never so finely
  // that a nearly perfect copy looks bad.
  const order = Float32Array.from(near).sort();
  const clean = Math.min(5, order[Math.floor(cells * 0.5)]! * 1.15);
  const full = Math.max(4, order[Math.floor(cells * 0.985)]! - clean);
  const thick = near.map((value) => Math.max(0, Math.min(1, (value - clean) / full)) ** 1.6);
  return { thick, loss, tone, columns, rows, mean: sum / (width * height) };
}

export type LintAmount = "hardly" | "some" | "much";

export function lintAmount({ mean }: Lint): LintAmount {
  return mean < 1.6 ? "hardly" : mean < 4 ? "some" : "much";
}

/** The rolled-up ball grows with the measured loss. */
export const ballRadius = ({ mean }: Lint): number => Math.min(66, 9 + 15 * Math.sqrt(mean));

/** Reads two pictures at one size over the colour that lies behind them. */
export function lintOf(
  before: HTMLImageElement,
  after: HTMLImageElement,
  behind: string,
): Lint | undefined {
  const width = Math.min(960, before.naturalWidth);
  const height = Math.round((width * before.naturalHeight) / before.naturalWidth);
  if (!(width > 0 && height > 0)) return undefined;
  const read = (picture: HTMLImageElement) => {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return undefined;
    context.imageSmoothingQuality = "high";
    context.fillStyle = behind;
    context.fillRect(0, 0, width, height);
    context.drawImage(picture, 0, 0, width, height);
    return context.getImageData(0, 0, width, height).data;
  };
  const from = read(before);
  const to = read(after);
  return from && to ? measureLint(from, to, width, height) : undefined;
}

/**
 * Draws the lint as fluff in the colours it came from: bare where little
 * changed, matted where a lot did. The thickest is laid last, so the worst
 * place in the picture is the first thing you see.
 */
export function drawLint(
  context: CanvasRenderingContext2D,
  lint: Lint,
  width: number,
  height: number,
): void {
  context.fillStyle = "#2b0a12";
  context.fillRect(0, 0, width, height);
  const next = random(9);
  const size = width / lint.columns;
  const tint = (cell: number, bright: number, alpha: number) => {
    const level = (channel: number, lift: number) =>
      Math.floor(Math.min(255, lint.tone[cell * 3 + channel]! * bright + lift));
    return `rgba(${level(0, 26)},${level(1, 22)},${level(2, 24)},${alpha.toFixed(2)})`;
  };
  const order = Array.from(lint.thick.keys())
    .filter((cell) => lint.thick[cell]! > 0.03)
    .sort((left, right) => lint.thick[left]! - lint.thick[right]!);
  context.lineCap = "round";
  for (const cell of order) {
    const thick = lint.thick[cell]!;
    const x = cell % lint.columns;
    const y = Math.floor(cell / lint.columns);
    if (thick > 0.3) {
      context.fillStyle = tint(cell, 0.62, Math.min(0.85, thick));
      context.beginPath();
      context.arc((x + 0.5) * size, (y + 0.5) * size, size * (0.7 + thick * 0.9), 0, 6.3);
      context.fill();
    }
    const fibres = Math.floor(thick * 5 + next());
    for (let index = 0; index < fibres; index += 1)
      fibre(
        context,
        (x + next()) * size,
        (y + next()) * size,
        size * (0.8 + next() * 1.1 + thick * 1.5),
        tint(cell, 0.8 + next() * 0.55, 0.92),
        Math.max(0.7, size * (0.14 + thick * 0.12)),
        next,
      );
  }
}

function fibre(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  length: number,
  colour: string,
  width: number,
  next: () => number,
): void {
  const from = next() * 6.28;
  const to = from + 0.7 + next() * 0.9;
  context.strokeStyle = colour;
  context.lineWidth = width;
  context.beginPath();
  context.moveTo(x, y);
  context.quadraticCurveTo(
    x + Math.cos(from) * length,
    y + Math.sin(from) * length,
    x + Math.cos(to) * length * 1.5,
    y + Math.sin(to) * length * 1.5,
  );
  context.stroke();
}

/** The lint rolled up. It is a little embarrassed when it gets big. */
export function drawBall(
  context: CanvasRenderingContext2D,
  lint: Lint,
  x: number,
  floor: number,
  radius: number,
): void {
  const next = random(21);
  const y = floor - radius * 0.93;
  const picks: number[] = [];
  for (let tries = 0; picks.length < 90 && tries < 6000; tries += 1) {
    const cell = Math.floor(next() * lint.loss.length);
    if (lint.loss[cell]! > lint.mean * (0.6 + next() * 1.6)) picks.push(cell);
  }
  if (picks.length === 0) picks.push(0);
  const tone = (bright: number, alpha: number) => {
    const cell = picks[Math.floor(next() * picks.length)]! * 3;
    const level = (channel: number) =>
      Math.floor(Math.min(255, lint.tone[cell + channel]! * bright + 34));
    return `rgba(${level(0)},${level(1)},${level(2)},${alpha})`;
  };
  for (let index = 0; index < 160; index += 1) {
    const angle = next() * 6.28;
    const away = Math.sqrt(next()) * radius * 0.86;
    context.fillStyle = tone(0.92, 0.75);
    context.beginPath();
    context.arc(
      x + Math.cos(angle) * away * 1.08,
      y + Math.sin(angle) * away * 0.94,
      radius * (0.14 + next() * 0.14),
      0,
      6.3,
    );
    context.fill();
  }
  context.lineCap = "round";
  for (let index = 0; index < 260 + radius * 14; index += 1) {
    const angle = next() * 6.28;
    const away = next() ** 0.42 * radius;
    fibre(
      context,
      x + Math.cos(angle) * away * 1.08,
      Math.min(floor, y + Math.sin(angle) * away * 0.94),
      5 + next() * (4 + radius * 0.13),
      tone(0.75 + next() * 0.55, 0.9),
      1.1 + next() * 0.8,
      next,
    );
  }
  const eye = Math.max(4.4, radius * 0.17);
  const apart = Math.max(radius * 0.3, eye * 1.7);
  const eyes = y - radius * 0.08;
  for (const side of [-1, 1]) {
    context.fillStyle = "#fffaf0";
    context.beginPath();
    context.ellipse(x + side * apart, eyes, eye * 1.35, eye * 1.5, 0, 0, 6.3);
    context.fill();
    context.fillStyle = "#40100f";
    context.beginPath();
    context.arc(x + side * apart + eye * 0.3, eyes + eye * 0.15, eye * 0.8, 0, 6.3);
    context.fill();
  }
  context.strokeStyle = "#40100f";
  context.lineWidth = Math.max(1.6, radius * 0.055);
  context.beginPath();
  const mouth = eyes + radius * 0.34;
  const wide = radius * 0.13;
  if (radius > 44) context.ellipse(x, mouth + 2, wide * 0.8, wide, 0, 0, 6.3);
  else context.arc(x, mouth - wide * 0.6, wide, 0.35, 2.8);
  context.stroke();
}
