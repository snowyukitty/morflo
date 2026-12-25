import { copy } from "../i18n";

/**
 * 1 KB is 1,000 bytes, the same as in the size limit, so a file that fits its
 * limit also looks like it. File Explorer counts 1,024 and shows a little less.
 */
export function formatBytes(bytes: number): string {
  if (bytes < 1_000) return `${bytes} B`;
  const round = (value: number) => (value < 9.95 ? value.toFixed(1) : value.toFixed(0));
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1_000;
  let unit = units[0] ?? "KB";
  for (let index = 1; index < units.length && Number(round(value)) >= 1_000; index += 1) {
    value /= 1_000;
    unit = units[index] ?? unit;
  }
  return `${round(value)} ${unit}`;
}

export function formatDuration(seconds?: number): string {
  if (seconds === undefined || !Number.isFinite(seconds)) return "";
  const safeSeconds = Math.max(0, Math.round(seconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const remainder = safeSeconds % 60;
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`
    : `${minutes}:${String(remainder).padStart(2, "0")}`;
}

export function formatMomentTime(seconds: number): string {
  if (!Number.isFinite(seconds)) return "";
  const tenths = Math.round(Math.max(0, seconds) * 10);
  const hours = Math.floor(tenths / 36_000);
  const minutes = Math.floor((tenths % 36_000) / 600);
  const remaining = ((tenths % 600) / 10).toFixed(1).padStart(4, "0");
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${remaining}`
    : `${minutes}:${remaining}`;
}

export function formatDimensions(width?: number, height?: number): string {
  return width && height ? `${width} × ${height}` : "";
}

export function extensionLabel(extension: string): string {
  return extension.replace(/^\./u, "").toUpperCase() || copy.technical.unknownType;
}

export function basename(path: string): string {
  return path.split(/[\\/]/u).pop() ?? path;
}
