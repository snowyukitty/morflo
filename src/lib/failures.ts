import type { ConversionError } from "../types";

function failure(title: string, message: string): ConversionError {
  return { code: "engine_failed", title, message };
}

/**
 * What to say when a command fails without explaining itself.
 *
 * Like the engine's own messages these stay in English until they are shown, so
 * an error that is already on screen follows a change of language.
 */
export const failures = {
  preview: failure("The preview did not work", "You can still convert this file."),
  engineCheck: failure(
    "Morflo could not check the local engine",
    "Try again, or choose a folder containing ffmpeg and ffprobe.",
  ),
  inspection: failure("Morflo could not inspect those files", "Add them again."),
  conversionStart: failure(
    "Conversion could not start",
    "Morflo could not start the local media engine.",
  ),
  clipPreview: failure("Preview unavailable", "You can still convert this range."),
  inspectionRestart: failure(
    "Inspection could not restart",
    "Remove the file and add it again.",
  ),
} satisfies Record<string, ConversionError>;
