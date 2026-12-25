import type { ImageSettings, MediaFile } from "../types";

type Source = Partial<Pick<MediaFile, "transparent" | "hasAlpha">>;

/**
 * Whether a picture really lets something through. An alpha channel alone does
 * not count, unless nobody could look at the pixels: then it is treated as real.
 * When nothing at all is known, it may be, and losing it silently is worse than
 * a needless word.
 */
export function isSeeThrough(file: Source): boolean {
  return file.transparent ?? file.hasAlpha ?? true;
}

/** The colour that will replace the see-through parts, if these settings lose them. */
export function filledWith(
  file: Source,
  image: Pick<ImageSettings, "outputFormat" | "background"> | undefined,
): string | undefined {
  return image?.outputFormat === "jpeg" && isSeeThrough(file) ? image.background : undefined;
}
