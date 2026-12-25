/** A cloth whose lower part is gone: what hangs there when a file is damaged. */
const EDGE = [
  0.7, 0.63, 0.73, 0.66, 0.78, 0.69, 0.74, 0.6, 0.67, 0.55, 0.64, 0.57, 0.69, 0.62, 0.76, 0.68,
  0.72,
];

/** Corners of the torn cloth as shares of its width and height, clockwise. */
export const tornCorners: readonly (readonly [number, number])[] = [
  [0, 0],
  [1, 0],
  ...EDGE.map((down, index) => [1 - index / (EDGE.length - 1), down] as const),
];

/** A cloth that lost its last corner: part of the picture never arrived. */
export const nippedCorners: readonly (readonly [number, number])[] = [
  [0, 0],
  [1, 0],
  [1, 0.72],
  [0.955, 0.76],
  [0.965, 0.81],
  [0.905, 0.83],
  [0.92, 0.885],
  [0.86, 0.905],
  [0.865, 0.955],
  [0.81, 1],
  [0, 1],
];

const shapeOf = (corners: readonly (readonly [number, number])[]) =>
  `polygon(${corners
    .map(([x, y]) => `${(x * 100).toFixed(1)}% ${(y * 100).toFixed(1)}%`)
    .join(", ")})`;

export const tornShape = shapeOf(tornCorners);
export const nippedShape = shapeOf(nippedCorners);
