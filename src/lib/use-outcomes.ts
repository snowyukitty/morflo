import { useEffect, useMemo, useSyncExternalStore } from "react";

import type {
  CapabilityRegistry,
  ConversionSettings,
  ImageSettings,
  MediaFile,
} from "../types";
import {
  canPreview,
  MAX_MEASURED_FILES,
  outcomeKey,
  OutcomeQueue,
  type OutcomeRunner,
  type OutcomeState,
  type OutcomeTarget,
} from "./outcome-preview";
import { imageOutcomes, imageOutcomeSettings } from "./recommendations";

export interface Outcomes {
  /** What is known about converting this file with these settings. */
  find: (file: MediaFile, settings: ConversionSettings | undefined) => OutcomeState | undefined;
  stop: (file: MediaFile, settings: ConversionSettings) => void;
  retry: (file: MediaFile, settings: ConversionSettings) => void;
}

/**
 * Decide which results are worth trying, in order: the one on screen, then the
 * other choices offered beside it, then the rest of a modest queue.
 */
export function outcomeTargets(
  files: MediaFile[],
  settingsById: Record<string, ConversionSettings>,
  activeId: string | undefined,
  capabilities: CapabilityRegistry,
  engine: string,
  /** The other ways offered for the file on screen. */
  ways?: readonly { image?: ImageSettings | undefined }[],
): OutcomeTarget[] {
  // Real work is running or about to; a preview would only slow it down.
  if (files.some((file) => ["queued", "running", "probing"].includes(file.status))) return [];
  const targets: OutcomeTarget[] = [];
  const seen = new Set<string>();
  const want = (file: MediaFile, settings: ConversionSettings, withPictures: boolean) => {
    if (!canPreview(file, settings)) return;
    const key = outcomeKey(file.id, settings.image, engine);
    if (seen.has(key)) return;
    seen.add(key);
    targets.push({ key, fileId: file.id, settings, withPictures });
  };

  const active = files.find((file) => file.id === activeId);
  const activeSettings = active && settingsById[active.id];
  if (active && activeSettings) {
    want(active, activeSettings, true);
    const offered =
      ways ??
      imageOutcomes.map((outcome) => ({
        image: imageOutcomeSettings(outcome, active, activeSettings.image, capabilities),
      }));
    for (const { image } of offered) {
      if (image) want(active, { ...activeSettings, image }, false);
    }
  }
  const waiting = files.filter((file) => file.kind === "image" && file.status === "ready");
  if (waiting.length <= MAX_MEASURED_FILES) {
    for (const file of waiting) {
      const settings = settingsById[file.id];
      if (settings) want(file, settings, false);
    }
  }
  return targets;
}

export function useOutcomes(
  runner: OutcomeRunner | undefined,
  files: MediaFile[],
  settingsById: Record<string, ConversionSettings>,
  activeId: string | undefined,
  capabilities: CapabilityRegistry,
  /** Changes whenever an engine is chosen again: two can share a version. */
  engineEpoch: number,
  ways?: readonly { image?: ImageSettings | undefined }[],
): Outcomes {
  const queue = useMemo(() => (runner ? new OutcomeQueue(runner) : undefined), [runner]);
  const states = useSyncExternalStore(
    queue?.subscribe ?? subscribeToNothing,
    queue?.getSnapshot ?? nothingKnown,
  );
  const engine = `${engineEpoch}:${capabilities.engine.source}:${capabilities.engine.version ?? ""}`;

  useEffect(() => {
    if (!queue) return;
    queue.keepOnly(new Set(files.map((file) => file.id)));
    queue.setTargets(outcomeTargets(files, settingsById, activeId, capabilities, engine, ways));
  }, [queue, files, settingsById, activeId, capabilities, engine, ways]);

  useEffect(
    () => () => {
      queue?.setTargets([]);
      queue?.keepOnly(new Set());
    },
    [queue],
  );

  return useMemo(
    () => ({
      find: (file, settings) =>
        settings && states.get(outcomeKey(file.id, settings.image, engine)),
      stop: (file, settings) => queue?.stop(outcomeKey(file.id, settings.image, engine)),
      retry: (file, settings) => queue?.retry(outcomeKey(file.id, settings.image, engine)),
    }),
    [engine, queue, states],
  );
}

const known: ReadonlyMap<string, OutcomeState> = new Map();
const nothingKnown = () => known;
const subscribeToNothing = () => () => undefined;
