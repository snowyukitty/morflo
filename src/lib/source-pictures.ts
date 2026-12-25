import type { MediaFile } from "../types";
import { getImageThumbnail, getPosterFrame } from "./backend";

const KEPT = 64;

interface Entry {
  url?: string;
  viewers: Set<(url: string) => void>;
}

const entries = new Map<string, Entry>();
let chain: Promise<unknown> = Promise.resolve();

function load(file: MediaFile): Promise<string> {
  return file.kind === "video"
    ? getPosterFrame(file.id, Math.min(1, (file.durationSeconds ?? 0) * 0.15))
    : getImageThumbnail(file.id);
}

/**
 * Show a small picture of the untouched source for as long as someone looks.
 *
 * Pictures are decoded one at a time and shared. A request nobody is looking at
 * any more, such as a row scrolled past, is skipped before it starts.
 */
export function viewSourcePicture(file: MediaFile, show: (url: string) => void): () => void {
  let entry = entries.get(file.id);
  if (entry?.url !== undefined) {
    show(entry.url);
    return () => undefined;
  }
  if (!entry) {
    const created: Entry = { viewers: new Set() };
    entry = created;
    entries.set(file.id, created);
    chain = chain.then(async () => {
      if (created.viewers.size === 0) {
        entries.delete(file.id);
        return;
      }
      try {
        const url = await load(file);
        created.url = url;
        for (const viewer of created.viewers) viewer(url);
        created.viewers.clear();
        forgetOldest();
      } catch {
        entries.delete(file.id); // A picture is optional; the file still converts.
      }
    });
  }
  const { viewers } = entry;
  viewers.add(show);
  return () => {
    viewers.delete(show);
  };
}

function forgetOldest(): void {
  const loaded = [...entries].filter(([, entry]) => entry.url !== undefined);
  for (const [id] of loaded.slice(0, Math.max(0, loaded.length - KEPT))) entries.delete(id);
}
