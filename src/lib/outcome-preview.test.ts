import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { demoCapabilities, getDemoFiles } from "./demo";
import {
  canPreview,
  comparisonFor,
  describeChange,
  outcomeKey,
  OutcomeQueue,
  type MeasuredOutcome,
  type OutcomeState,
  type OutcomeTarget,
} from "./outcome-preview";
import { outcomeTargets } from "./use-outcomes";
import type { ConversionSettings, ImageSettings, MediaFile } from "../types";

const image: ImageSettings = {
  outputFormat: "webp",
  quality: "balanced",
  resizeMode: "original",
  background: "#FFFFFF",
  metadata: "remove",
  animation: "first",
  incomplete: "ask",
};
const defaultSettings: ConversionSettings = {
  image,
  video: {
    outputFormat: "mp4",
    resolution: "original",
    quality: "balanced",
    metadata: "remove",
  },
  gif: {
    preset: "web",
    startSeconds: 0,
    endSeconds: 6,
    width: 540,
    fps: 12,
    quality: "balanced",
    loop: "forever",
  },
  destination: "same",
  collisionPolicy: "suffix",
};

function target(key: string, withPictures = false): OutcomeTarget {
  return {
    key: outcomeKey(key, image, "engine"),
    fileId: key,
    settings: defaultSettings,
    withPictures,
  };
}

const measured: MeasuredOutcome = { sizeBytes: 10, width: 1, height: 1, format: "jpeg" };
const pictures = { aligned: true, overview: { before: "a", after: "b" } };

/** An engine whose runs finish only when the test says so. */
function controlledRunner() {
  const runs: {
    id: string;
    fileId: string;
    finish: (outcome: MeasuredOutcome) => void;
    fail: (code: string) => void;
  }[] = [];
  return {
    runs,
    cancel: vi.fn<(requestId: string) => void>(),
    release: vi.fn(),
    run: vi.fn(
      (id: string, wanted: OutcomeTarget) =>
        new Promise<MeasuredOutcome>((resolve, reject) => {
          runs.push({
            id,
            fileId: wanted.fileId,
            finish: resolve,
            // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- typed command error
            fail: (code) => reject({ code, title: "t", message: "m" }),
          });
        }),
    ),
  };
}

const settle = () => vi.advanceTimersByTimeAsync(400);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("outcome keys", () => {
  test("ignore choices that cannot change the written file", () => {
    const jpeg = { ...image, outputFormat: "jpeg" as const };
    const webp = { ...image, outputFormat: "webp" as const };
    expect(outcomeKey("a", { ...webp, background: "#000000", width: 12 }, "e")).toBe(
      outcomeKey("a", webp, "e"),
    );
    expect(outcomeKey("a", { ...jpeg, background: "#000000" }, "e")).not.toBe(
      outcomeKey("a", jpeg, "e"),
    );
  });

  test.each([
    { quality: "best" as const },
    { metadata: "preserve" as const },
    { maxOutputBytes: 1000 },
    { resizeMode: "width" as const, width: 500 },
    { outputFormat: "avif" as const },
  ])("change with %o", (change) => {
    const base = { ...image, quality: "balanced" as const, metadata: "remove" as const };
    expect(outcomeKey("a", { ...base, ...change }, "e")).not.toBe(outcomeKey("a", base, "e"));
  });

  test("do not survive an engine change", () => {
    expect(outcomeKey("a", image, "bundled:8")).not.toBe(outcomeKey("a", image, "native:1"));
  });
});

describe("outcome queue", () => {
  test("runs one conversion at a time, most important first", async () => {
    const runner = controlledRunner();
    const queue = new OutcomeQueue(runner);
    queue.setTargets([target("a"), target("b")]);
    await settle();
    expect(runner.runs.map((run) => run.fileId)).toEqual(["a"]);
    runner.runs[0]?.finish(measured);
    await settle();
    expect(runner.runs.map((run) => run.fileId)).toEqual(["a", "b"]);
    expect(queue.getSnapshot().get(target("a").key)?.status).toBe("ready");
  });

  test("stops work nobody is waiting for and waits for it to end", async () => {
    const runner = controlledRunner();
    const queue = new OutcomeQueue(runner);
    queue.setTargets([target("a")]);
    await settle();
    queue.setTargets([target("b")]);
    await settle();
    expect(runner.cancel).toHaveBeenCalledExactlyOnceWith(runner.runs[0]?.id);
    expect(runner.runs).toHaveLength(1);
    runner.runs[0]?.fail("canceled");
    await settle();
    expect(runner.runs.map((run) => run.fileId)).toEqual(["a", "b"]);
    expect(queue.getSnapshot().has(target("a").key)).toBe(false);
  });

  test("tries only the last of several quick changes", async () => {
    const runner = controlledRunner();
    const queue = new OutcomeQueue(runner);
    for (const key of ["1", "19", "192", "1920"]) {
      queue.setTargets([target(key)]);
      await vi.advanceTimersByTimeAsync(50);
    }
    await settle();
    expect(runner.runs.map((run) => run.fileId)).toEqual(["1920"]);
  });

  test("keeps a stopped result stopped until it is asked for again", async () => {
    const runner = controlledRunner();
    const queue = new OutcomeQueue(runner);
    const { key } = target("a");
    const wanted = [target("a"), target("b"), target("c")];
    queue.setTargets(wanted);
    await settle();
    queue.stop(key);
    queue.setTargets(wanted);
    expect(runner.cancel).toHaveBeenCalledOnce();
    runner.runs[0]?.fail("canceled");
    await settle();
    expect(queue.getSnapshot().get(key)?.status).toBe("stopped");
    expect(runner.runs).toHaveLength(1);
    queue.retry(key);
    await settle();
    expect(runner.runs.map((run) => run.fileId)).toEqual(["a", "a"]);
  });

  test("resumes after a stop when another photo is chosen", async () => {
    const runner = controlledRunner();
    const queue = new OutcomeQueue(runner);
    queue.setTargets([target("a"), target("b")]);
    await settle();
    queue.stop(target("a").key);
    runner.runs[0]?.fail("canceled");
    queue.setTargets([target("b"), target("a")]);
    await settle();
    expect(runner.runs.map((run) => run.fileId)).toEqual(["a", "b"]);
  });

  test("does not fight whatever else stopped the engine", async () => {
    const runner = controlledRunner();
    const queue = new OutcomeQueue(runner);
    queue.setTargets([target("a")]);
    await settle();
    runner.runs[0]?.fail("canceled");
    await settle();
    expect(runner.runs).toHaveLength(1);
    expect(queue.getSnapshot().get(target("a").key)?.status).toBe("stopped");
  });

  test("reports a failure once and moves on", async () => {
    const runner = controlledRunner();
    const queue = new OutcomeQueue(runner);
    queue.setTargets([target("a"), target("b")]);
    await settle();
    runner.runs[0]?.fail("size_limit_unreachable");
    await settle();
    expect(queue.getSnapshot().get(target("a").key)?.status).toBe("failed");
    expect(runner.runs.map((run) => run.fileId)).toEqual(["a", "b"]);
  });

  test("runs again for pictures, then frees old ones but keeps the sizes", async () => {
    const runner = controlledRunner();
    const queue = new OutcomeQueue(runner);
    queue.setTargets([target("0")]);
    await settle();
    runner.runs[0]?.finish(measured);
    await settle();
    for (let index = 0; index < 7; index += 1) {
      queue.setTargets([target(String(index), true)]);
      await settle();
      runner.runs.at(-1)?.finish({ ...measured, pictures });
      await settle();
    }
    expect(runner.runs).toHaveLength(8);
    expect(runner.release).toHaveBeenCalledOnce();
    expect(queue.getSnapshot().get(target("0").key)).toEqual({
      status: "ready",
      outcome: { ...measured, pictures: undefined },
    });
  });

  test("forgets files that left and frees their pictures", async () => {
    const runner = controlledRunner();
    const queue = new OutcomeQueue(runner);
    queue.setTargets([target("a", true)]);
    await settle();
    runner.runs[0]?.finish({ ...measured, pictures });
    await settle();
    queue.keepOnly(new Set(["b"]));
    expect(queue.getSnapshot().size).toBe(0);
    expect(runner.release).toHaveBeenCalledWith(pictures);
  });
});

describe("what is worth trying", () => {
  const files = getDemoFiles("queue");
  const settings = Object.fromEntries(files.map((file) => [file.id, defaultSettings]));
  const targets = (list: MediaFile[], active?: string) =>
    outcomeTargets(list, settings, active, demoCapabilities, "engine");

  test("puts the picture on screen first, then its other choices, then the queue", () => {
    const wanted = targets(files, "summer-poster");
    expect(wanted[0]).toMatchObject({ fileId: "summer-poster", withPictures: true });
    expect(wanted.slice(1).every((item) => !item.withPictures)).toBe(true);
    expect(wanted.at(-1)?.fileId).toBe("product-photo");
    expect(new Set(wanted.map((item) => item.key)).size).toBe(wanted.length);
    expect(wanted.some((item) => item.fileId === "portrait-mov")).toBe(false);
  });

  test("leaves the computer to a running conversion", () => {
    const [first, ...rest] = files;
    if (!first) throw new Error("demo queue is empty");
    expect(targets([{ ...first, status: "running" }, ...rest], "product-photo")).toEqual([]);
  });

  test("measures only the active file of a very long queue", () => {
    const [first] = files;
    if (!first) throw new Error("demo queue is empty");
    const many = Array.from({ length: 30 }, (_, index) => ({ ...first, id: `f${index}` }));
    for (const file of many) settings[file.id] = defaultSettings;
    expect(new Set(targets(many, "f3").map((item) => item.fileId))).toEqual(new Set(["f3"]));
  });

  test("waits for the choice about animation", () => {
    const [first] = files;
    if (!first) throw new Error("demo queue is empty");
    const animated = { ...first, animated: true };
    const ask = { ...defaultSettings, image: { ...image, animation: "ask" as const } };
    expect(canPreview(animated, ask)).toBe(false);
    expect(canPreview(animated, { ...ask, image: { ...image, animation: "first" } })).toBe(
      true,
    );
  });

  test("waits for a word about a missing part", () => {
    const [cut] = getDemoFiles("cut");
    if (!cut) throw new Error("demo is empty");
    expect(canPreview(cut, { ...defaultSettings, image })).toBe(false);
    const keep = { ...image, incomplete: "keep" as const };
    expect(canPreview(cut, { ...defaultSettings, image: keep })).toBe(true);
  });
});

test.each([
  [100, 16, "84% lighter", "smaller"],
  [100, 130, "30% heavier", "larger"],
  [100, 340, "3.4× as heavy", "larger"],
])("describes %d to %d as %s", (input, output, label, tone) => {
  expect(describeChange(input, output)).toEqual({ label, tone });
});

describe("a comparison with a saved file", () => {
  const pictures = { aligned: true, overview: { before: "red", after: "red" } };
  const state: OutcomeState = {
    status: "ready",
    outcome: {
      sizeBytes: 900,
      width: 32,
      height: 32,
      format: "png",
      fingerprint: "a",
      pictures,
    },
  };
  const saved = (fingerprint: string | undefined): MediaFile => {
    const [photo] = getDemoFiles("queue");
    if (!photo) throw new Error("demo queue is empty");
    const output = { name: "icon.png", format: "png", sizeBytes: 900, fingerprint } as const;
    return { ...photo, status: "succeeded", output };
  };

  test("is kept for the exact file that was measured", () => {
    expect(comparisonFor(saved("a"), state)).toBe(pictures);
  });

  test.each(["b", undefined])("is dropped when the original changed (%s)", (fingerprint) => {
    expect(comparisonFor(saved(fingerprint), state)).toBeUndefined();
  });
});
