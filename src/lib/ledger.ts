import { copy } from "../i18n";
import type { ConversionSettings, MediaFile } from "../types";
import { formatBytes, formatDimensions } from "./format";

export type LedgerView = "all" | "attention" | "completed";

export function needsAttention(file: MediaFile): boolean {
  return file.status === "failed" || file.status === "canceled";
}

export function matchesLedgerView(file: MediaFile, view: LedgerView): boolean {
  return (
    view === "all" ||
    (view === "attention" ? needsAttention(file) : file.status === "succeeded")
  );
}

export function measuredChange(input: number, output: number) {
  const delta = output - input;
  const sign = delta > 0 ? "+" : delta < 0 ? "−" : "";
  return {
    bytes: `${sign}${formatBytes(Math.abs(delta))}`,
    percent: input > 0 ? `${sign}${Math.abs((delta / input) * 100).toFixed(1)}%` : "—",
    tone: delta > 0 ? "larger" : delta < 0 ? "smaller" : "equal",
  };
}

export function measuredBatch(files: MediaFile[]) {
  const measured = files.filter((file) => file.status === "succeeded" && file.output);
  const input = measured.reduce((sum, file) => sum + file.sizeBytes, 0);
  const output = measured.reduce((sum, file) => sum + (file.output?.sizeBytes ?? 0), 0);
  return { count: measured.length, input, output, change: measuredChange(input, output) };
}

// Describes the request, never an estimated output or a promised file size.
export function plannedSettings(file: MediaFile, settings?: ConversionSettings): string {
  const plan = copy.plan;
  if (!settings || file.kind === "unsupported") return plan.unsupported;
  const maximum =
    file.kind === "video" ? settings.video.maxOutputBytes : settings.image.maxOutputBytes;
  const size =
    maximum === undefined
      ? undefined
      : maximum >= 1_000_000
        ? `${maximum / 1_000_000} ${copy.units.megabytes}`
        : `${maximum / 1_000} ${copy.units.kilobytes}`;
  const facts = (...items: string[]) =>
    [...items, ...(size === undefined ? [] : [plan.limit(size)])].join(" · ");
  if (file.kind === "video") {
    if (settings.video.outputFormat === "gif") {
      const { width, fps, startSeconds, endSeconds } = settings.gif;
      return plan.gif(width, fps, startSeconds, endSeconds);
    }
    return facts(
      settings.video.resolution === "original"
        ? plan.originalDimensions
        : settings.video.resolution,
      maximum === undefined ? plan.quality[settings.video.quality] : plan.autoQuality,
    );
  }
  const image = settings.image;
  if (image.outputFormat === "ico") return facts(plan.icon);
  const width = image.width ?? "—";
  const height = image.height ?? "—";
  const dimensions = {
    original:
      file.width && file.height
        ? formatDimensions(file.width, file.height)
        : plan.originalDimensions,
    percentage: plan.percentage(image.percentage ?? "—"),
    width: plan.wide(width),
    height: plan.high(height),
    contain: plan.fitWithin(width, height),
    cover: plan.fill(width, height),
  }[image.resizeMode];
  return facts(
    dimensions,
    image.outputFormat === "png"
      ? plan.lossless
      : maximum === undefined
        ? plan.quality[image.quality]
        : plan.autoQuality,
  );
}
