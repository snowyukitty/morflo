import { copy } from "../i18n";
import { isHeldBack } from "./cut-short";
import type { ConversionError, ConversionSettings, ImageSettings, MediaFile } from "../types";

/** Previewing a very long list would keep a laptop busy for minutes. */
export const MAX_MEASURED_FILES = 24;
const KEPT_PICTURES = 6;

export interface PicturePair {
  before: string;
  after: string;
}

export interface OutcomePictures {
  aligned: boolean;
  overview: PicturePair;
  closeUp?: PicturePair | undefined;
}

export interface MeasuredOutcome {
  sizeBytes: number;
  width: number;
  height: number;
  format: ImageSettings["outputFormat"];
  /** Identifies the exact bytes that were measured. */
  fingerprint?: string | undefined;
  /** `null` when the size was measured but the pictures cannot be shown. */
  pictures?: OutcomePictures | null | undefined;
}

export type OutcomeState =
  | { status: "ready"; outcome: MeasuredOutcome }
  | { status: "failed"; error: ConversionError }
  | { status: "stopped" };

export interface OutcomeTarget {
  key: string;
  fileId: string;
  settings: ConversionSettings;
  withPictures: boolean;
}

/**
 * Names one exact result. Two settings that would write the same file share a
 * key, so going back to an earlier choice shows its measured size at once.
 */
export function outcomeKey(fileId: string, settings: ImageSettings, engine: string): string {
  const mode = settings.resizeMode;
  return JSON.stringify([
    fileId,
    engine,
    settings.outputFormat,
    settings.quality,
    mode,
    mode === "width" || mode === "contain" || mode === "cover" ? settings.width : null,
    mode === "height" || mode === "contain" || mode === "cover" ? settings.height : null,
    mode === "percentage" ? settings.percentage : null,
    settings.outputFormat === "jpeg" ? settings.background : null,
    settings.metadata,
    settings.animation,
    settings.maxOutputBytes ?? null,
  ]);
}

/** Whether a trial run can answer anything yet. */
export function canPreview(file: MediaFile, settings: ConversionSettings | undefined): boolean {
  return (
    file.kind === "image" &&
    file.status === "ready" &&
    settings !== undefined &&
    !(file.animated && settings.image.animation === "ask") &&
    !isHeldBack(file, settings.image)
  );
}

/**
 * The two pictures to compare, if they can be trusted. The original may have
 * been edited after the trial, so for a saved file they are kept only when it
 * is, byte for byte, the one they were made from.
 */
export function comparisonFor(
  file: MediaFile,
  state: OutcomeState | undefined,
): OutcomePictures | undefined {
  if (file.kind !== "image" || state?.status !== "ready") return undefined;
  const { fingerprint, pictures } = state.outcome;
  if (file.status === "succeeded") {
    if (fingerprint === undefined || file.output?.fingerprint !== fingerprint) return undefined;
  }
  return pictures ?? undefined;
}

export interface OutcomeRunner {
  run: (requestId: string, target: OutcomeTarget) => Promise<MeasuredOutcome>;
  cancel: (requestId: string) => void;
  /** Free pictures that will not be shown again without a new run. */
  release: (pictures: OutcomePictures) => void;
}

interface Running {
  requestId: string;
  key: string;
  withPictures: boolean;
  /** A stopped run keeps its place until the engine confirms it ended. */
  abandoned: boolean;
}

/**
 * Works through wanted results one at a time, most important first.
 *
 * Every run is a real conversion, so doing less matters: results are kept,
 * work nobody is waiting for any more is stopped, and typing in a number field
 * waits for a pause.
 */
export class OutcomeQueue {
  private states: ReadonlyMap<string, OutcomeState> = new Map();
  private targets: OutcomeTarget[] = [];
  private running: Running | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private waitingFor: string | undefined;
  private recentPictures: string[] = [];
  private readonly listeners = new Set<() => void>();
  private nextRequest = 1;
  /** The result being shown when the person asked for quiet. */
  private pausedOn: string | undefined;

  constructor(
    private readonly runner: OutcomeRunner,
    private readonly pause = 300,
  ) {}

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): ReadonlyMap<string, OutcomeState> => this.states;

  /** Replace what is wanted, in order of importance. */
  setTargets(targets: OutcomeTarget[]): void {
    this.targets = targets;
    // Another photo or another choice is a new question, so work resumes.
    if (targets[0] && targets[0].key !== this.pausedOn) this.pausedOn = undefined;
    this.advance(this.pause);
  }

  /** Stop this result and everything behind it, until something is asked for. */
  stop(key: string): void {
    this.pausedOn = key;
    this.record(key, { status: "stopped" });
    this.advance(0);
  }

  /** Run a stopped or failed result again. */
  retry(key: string): void {
    this.pausedOn = undefined;
    const states = new Map(this.states);
    states.delete(key);
    this.publish(states);
    this.advance(0);
  }

  /** Drop everything known about files that left the queue. */
  keepOnly(fileIds: ReadonlySet<string>): void {
    const stale = [...this.states.keys()].filter(
      (key) => !fileIds.has((JSON.parse(key) as [string])[0]),
    );
    if (stale.length === 0) return;
    const states = new Map(this.states);
    for (const key of stale) {
      this.releasePictures(states.get(key));
      states.delete(key);
    }
    this.recentPictures = this.recentPictures.filter((key) => states.has(key));
    this.publish(states);
  }

  private next(): OutcomeTarget | undefined {
    if (this.pausedOn !== undefined) return undefined;
    return this.targets.find((target) => {
      const state = this.states.get(target.key);
      if (!state) return true;
      return (
        state.status === "ready" && target.withPictures && state.outcome.pictures === undefined
      );
    });
  }

  private advance(pause: number): void {
    const next = this.next();
    if (this.running) {
      const stillWanted =
        next?.key === this.running.key &&
        (this.running.withPictures || !next.withPictures) &&
        !this.running.abandoned;
      if (stillWanted) return;
      if (!this.running.abandoned) {
        this.running.abandoned = true;
        this.runner.cancel(this.running.requestId);
      }
    }
    if (!next) {
      clearTimeout(this.timer);
      this.waitingFor = undefined;
      return;
    }
    if (this.waitingFor === next.key && this.timer !== undefined && pause > 0) return;
    clearTimeout(this.timer);
    this.waitingFor = next.key;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.waitingFor = undefined;
      void this.start();
    }, pause);
  }

  private async start(): Promise<void> {
    if (this.running) return; // Its completion advances the queue.
    const target = this.next();
    if (!target) return;
    const running: Running = {
      requestId: `outcome-${this.nextRequest}`,
      key: target.key,
      withPictures: target.withPictures,
      abandoned: false,
    };
    this.nextRequest += 1;
    this.running = running;
    try {
      const outcome = await this.runner.run(running.requestId, target);
      if (this.states.get(target.key)?.status === "stopped") {
        if (outcome.pictures) this.runner.release(outcome.pictures);
      } else {
        // Even an abandoned run that finished anyway is a true measurement.
        this.record(target.key, {
          status: "ready",
          outcome: target.withPictures
            ? { ...outcome, pictures: outcome.pictures ?? null }
            : { ...outcome, pictures: undefined },
        });
      }
    } catch (error) {
      const failure = error as ConversionError;
      if (!running.abandoned) {
        // Something other than this queue stopped it, such as a conversion
        // starting. Leave it stopped instead of fighting for the engine.
        this.record(
          target.key,
          failure.code === "canceled"
            ? { status: "stopped" }
            : { status: "failed", error: failure },
        );
      }
    } finally {
      this.running = undefined;
      this.advance(0);
    }
  }

  private record(key: string, state: OutcomeState): void {
    const states = new Map(this.states);
    if (state.status === "ready" && state.outcome.pictures) {
      this.recentPictures = [...this.recentPictures.filter((item) => item !== key), key];
      while (this.recentPictures.length > KEPT_PICTURES) {
        const oldest = this.recentPictures.shift();
        const old = oldest === undefined ? undefined : states.get(oldest);
        if (oldest !== undefined && old?.status === "ready") {
          this.releasePictures(old);
          states.set(oldest, { ...old, outcome: { ...old.outcome, pictures: undefined } });
        }
      }
    }
    states.set(key, state);
    this.publish(states);
  }

  private releasePictures(state: OutcomeState | undefined): void {
    if (state?.status === "ready" && state.outcome.pictures) {
      this.runner.release(state.outcome.pictures);
    }
  }

  private publish(states: ReadonlyMap<string, OutcomeState>): void {
    this.states = states;
    for (const listener of this.listeners) listener();
  }
}

/** Say a size change the way a person would. */
export function describeChange(
  input: number,
  output: number,
): { label: string; tone: "smaller" | "larger" | "similar" } {
  if (input <= 0 || output <= 0) {
    return { label: copy.completion.measuredLocally, tone: "similar" };
  }
  const ratio = output / input;
  const percent = Math.round(Math.abs(1 - ratio) * 100);
  if (percent === 0) return { label: copy.completion.similarSize, tone: "similar" };
  if (ratio < 1) return { label: copy.completion.smallerBy(percent), tone: "smaller" };
  return {
    label:
      ratio < 2
        ? copy.completion.largerBy(percent)
        : copy.completion.timesLarger(ratio.toFixed(1)),
    tone: "larger",
  };
}
