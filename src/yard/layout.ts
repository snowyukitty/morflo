import { useSyncExternalStore } from "react";

/** The smallest window the app allows. Anything smaller scrolls. */
const SMALLEST = { width: 780, height: 620 };

export interface Yard {
  width: number;
  height: number;
  /** A small window: smaller cloths, shorter facts, and no houses. */
  tight: boolean;
  ropeY: number;
  bandHeight: number;
  bandTop: number;
  waysY: number;
  saveWidth: number;
}

export function yardFor(windowWidth: number, windowHeight: number): Yard {
  const width = Math.max(SMALLEST.width, windowWidth);
  const height = Math.max(SMALLEST.height, windowHeight);
  const bandHeight = height < 780 ? 196 : 236;
  const bandTop = height - bandHeight;
  return {
    width,
    height,
    tight: height < 780 || width < 1000,
    ropeY: 84,
    bandHeight,
    bandTop,
    waysY: bandTop + 26,
    saveWidth: width < 1000 ? 206 : 250,
  };
}

/** The linen edge around a picture. */
export const HEM = 12;

/** The picture on the line, as large as the yard allows. */
export function clothFor(yard: Yard, ratio: number) {
  const tallest = yard.bandTop - yard.ropeY - 58 - 20 - HEM * 2;
  const widest = Math.min(yard.width * (yard.tight ? 0.385 : 0.47), 620) - HEM * 2;
  let height = tallest;
  let width = height * ratio;
  if (width > widest) {
    width = widest;
    height = width / ratio;
  }
  // A picture can be a strip a few pixels wide. It still needs room for its pegs.
  const picture = {
    width: Math.max(96, Math.round(width)),
    height: Math.max(48, Math.round(height)),
  };
  const outer = { width: picture.width + HEM * 2, height: picture.height + HEM * 2 };
  return { picture, ...outer, left: Math.round((yard.width - outer.width) / 2) };
}

export type ClothSize = ReturnType<typeof clothFor>;

const subscribe = (changed: () => void) => {
  window.addEventListener("resize", changed);
  return () => window.removeEventListener("resize", changed);
};
let latest: Yard | undefined;
const read = () => {
  const { innerWidth, innerHeight } = window;
  const next = yardFor(innerWidth, innerHeight);
  if (latest?.width !== next.width || latest.height !== next.height) latest = next;
  return latest;
};

export function useYard(): Yard {
  return useSyncExternalStore(subscribe, read);
}
