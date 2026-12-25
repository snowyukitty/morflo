import type { ImageSettings, MediaFile, MediaWarning } from "../types";

/** What the engine said about a file that stops before its picture or film does. */
export const cutShort = (file: Pick<MediaFile, "warnings">): MediaWarning | undefined =>
  file.warnings.find(({ code }) => code === "cut-short");

/** A picture with a missing part is not touched until someone says so. */
export const isHeldBack = (
  file: Pick<MediaFile, "kind" | "status" | "warnings">,
  image: Pick<ImageSettings, "incomplete"> | undefined,
): boolean =>
  file.kind === "image" &&
  file.status === "ready" &&
  cutShort(file) !== undefined &&
  image?.incomplete !== "keep";
