import type { CapabilityRegistry, ConversionSettings, MediaFile } from "../types";
import type { PreferencesV1 } from "./preferences";
import { recommendedImageOutput } from "./recommendations";

const defaultSettings: ConversionSettings = {
  image: {
    outputFormat: "jpeg",
    quality: "balanced",
    resizeMode: "original",
    background: "#F5F1E8",
    metadata: "remove",
    animation: "ask",
    incomplete: "ask",
  },
  video: {
    outputFormat: "mp4",
    resolution: "original",
    quality: "balanced",
    metadata: "preserve",
  },
  gif: {
    preset: "web",
    startSeconds: 1.8,
    endSeconds: 6.2,
    width: 540,
    fps: 12,
    quality: "balanced",
    loop: "forever",
  },
  destination: "same",
  collisionPolicy: "suffix",
};

export function settingsFor(
  file: MediaFile,
  demoState: string | null,
  preferences: PreferencesV1,
  capabilities: CapabilityRegistry,
): ConversionSettings {
  const settings = structuredClone(defaultSettings);
  settings.collisionPolicy = preferences.collisionPolicy;
  settings.image.metadata = preferences.imageMetadata;
  settings.video.metadata = preferences.videoMetadata;
  if (file.kind === "image") {
    settings.image.outputFormat = recommendedImageOutput(file, capabilities) ?? "jpeg";
  }
  if (file.kind === "video" && file.durationSeconds !== undefined) {
    settings.gif.startSeconds = 0;
    settings.gif.endSeconds = Math.min(6, file.durationSeconds);
  }
  if (demoState === "gif") settings.video.outputFormat = "gif";
  return settings;
}
