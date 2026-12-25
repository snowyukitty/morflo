import type { CapabilityRegistry, ImageSettings, MediaFile } from "../types";
import { imageOutcomes, imageOutcomeSettings, type ImageOutcome } from "./recommendations";

/** The ways one picture can come out, each on its own stretch of rope. */
export type Way = ImageOutcome | "limit" | "own";

export interface WayChoice {
  way: Way;
  /** Missing only for "own", before anyone has chosen anything of their own. */
  image?: ImageSettings | undefined;
}

export const DEFAULT_LIMIT = 1_000_000;

/** Two settings that ask for the same picture. */
export function sameWish(left: ImageSettings, right: ImageSettings): boolean {
  return (
    left.outputFormat === right.outputFormat &&
    left.quality === right.quality &&
    left.resizeMode === right.resizeMode &&
    left.width === right.width &&
    left.height === right.height &&
    left.percentage === right.percentage &&
    left.maxOutputBytes === right.maxOutputBytes
  );
}

/** What one way asks for. Metadata, background and animation stay as set. */
export function waySettings(
  way: Exclude<Way, "own">,
  file: MediaFile,
  settings: ImageSettings,
  registry: CapabilityRegistry,
  limitBytes: number,
): ImageSettings | undefined {
  if (way !== "limit") {
    const image = imageOutcomeSettings(way, file, settings, registry);
    return image && { ...image, maxOutputBytes: undefined };
  }
  const image = imageOutcomeSettings("smaller", file, settings, registry);
  return image && { ...image, quality: "best", maxOutputBytes: limitBytes };
}

/**
 * Every way on offer, and the one in use. Settings that match none of the
 * recipes are the person's own way.
 */
export function waysFor(
  file: MediaFile,
  settings: ImageSettings,
  registry: CapabilityRegistry,
  own: ImageSettings | undefined,
  limitBytes: number,
): { ways: WayChoice[]; chosen: Way } {
  const ways: WayChoice[] = [];
  let chosen: Way = "own";
  for (const way of [...imageOutcomes, "limit"] as const) {
    const image = waySettings(way, file, settings, registry, limitBytes);
    if (!image) continue;
    ways.push({ way, image });
    if (sameWish(image, settings)) chosen = way;
  }
  const kept = chosen === "own" ? settings : own && { ...settings, ...recipeOf(own) };
  const repeated = kept && ways.some(({ image }) => image && sameWish(image, kept));
  ways.push({ way: "own", image: repeated ? undefined : kept });
  return { ways, chosen };
}

/** The part of the settings a way decides. */
export function recipeOf(image: ImageSettings) {
  const { outputFormat, quality, resizeMode, width, height, percentage, maxOutputBytes } =
    image;
  return { outputFormat, quality, resizeMode, width, height, percentage, maxOutputBytes };
}
