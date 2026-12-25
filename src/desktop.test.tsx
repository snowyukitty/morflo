import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { App } from "./App";
import { demoCapabilities } from "./lib/demo";
import type { MediaFile } from "./types";

// The window as it is inside the app, with an engine that does what a test says.
type Handler = (event: { payload: unknown }) => void;
interface Registration {
  handler: Handler;
  finish: () => void;
}
interface Engine {
  commands: Record<string, (values: Record<string, unknown>) => unknown>;
  calls: { command: string; values: Record<string, unknown> }[];
  live: Record<string, Set<Handler>>;
  begun: Record<string, Registration[]>;
  slow: boolean;
}
const engine = vi.hoisted((): Engine => ({
  commands: {},
  calls: [],
  live: {},
  begun: {},
  slow: false,
}));

function register(name: string, handler: Handler): Promise<() => void> {
  const live = (engine.live[name] ??= new Set());
  return new Promise((resolve) => {
    const finish = () => {
      live.add(handler);
      resolve(() => live.delete(handler));
    };
    (engine.begun[name] ??= []).push({ handler, finish });
    if (!engine.slow) finish();
  });
}

vi.mock("@tauri-apps/api/core", () => ({
  isTauri: () => true,
  invoke: async (command: string, values: Record<string, unknown> = {}) => {
    engine.calls.push({ command, values });
    return Promise.resolve(engine.commands[command]?.(values));
  },
}));
vi.mock("@tauri-apps/api/event", () => ({ listen: register }));
vi.mock("@tauri-apps/api/webviewWindow", () => ({
  getCurrentWebviewWindow: () => ({
    onDragDropEvent: (handler: Handler) => register("drop", handler),
  }),
}));

const PROGRESS = "morflo://job-progress";
const send = (name: string, payload: unknown) =>
  act(() => {
    for (const handler of engine.live[name] ?? []) handler({ payload });
  });
const called = (command: string) => engine.calls.filter((call) => call.command === command);

const clip: MediaFile = {
  id: "clip",
  name: "harbour.mp4",
  extension: "mp4",
  sizeBytes: 9_000_000,
  kind: "video",
  status: "ready",
  phase: "Waiting",
  width: 1920,
  height: 1080,
  durationSeconds: 6.04,
  warnings: [],
};
/** What the engine says about a run of the clip, the latest one by default. */
const runs = () =>
  called("start_job").map(({ values }) => (values.request as { runId: string }).runId);
const said = (status: string, phase: string, runId = runs().at(-1)) => ({
  jobId: "clip",
  runId,
  status,
  phase,
});

beforeEach(() => {
  engine.calls.length = 0;
  engine.live = {};
  engine.begun = {};
  engine.slow = false;
  let given = ["C:\\Videos\\harbour.mp4"];
  engine.commands = {
    get_capabilities: () => demoCapabilities,
    startup_report: () => ({ recoveredFiles: 0, failedFiles: 0 }),
    pending_files: () => {
      const paths = given;
      given = [];
      return paths;
    },
    inspect_files: () => [clip],
    job_endings: () => [],
    video_storyboard: () => ({ frames: [] }),
    poster_frame: () => ({ mimeType: "image/jpeg", dataBase64: "" }),
    preview_clip: () => ({ mimeType: "video/mp4", dataBase64: "" }),
  };
  window.history.replaceState({}, "", "/");
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

async function openWindow() {
  const user = userEvent.setup();
  render(<App />);
  await screen.findByRole("heading", { name: "harbour.mp4" });
  return user;
}

const changeLanguage = (language: string) =>
  fireEvent.change(screen.getByRole("combobox", { name: /Language|言語/ }), {
    target: { value: language },
  });

test("a job that ends while the language changes is still heard", async () => {
  const user = await openWindow();
  await user.click(screen.getByRole("button", { name: "Save" }));
  await user.click(screen.getByRole("button", { name: "Settings" }));
  // From here on, listening again would take a while, as it does in the app.
  engine.slow = true;
  changeLanguage("ja");
  expect(document.documentElement).toHaveAttribute("lang", "ja");
  send(PROGRESS, said("canceled", "Canceled"));
  changeLanguage("en");
  await user.keyboard("{Escape}");
  await waitFor(() => {
    expect(screen.getByRole("region", { name: "Result" })).toHaveTextContent("Canceled");
  });
  expect(engine.begun[PROGRESS]).toHaveLength(1);
});

test("an ending that was never heard is read from the engine", async () => {
  const user = await openWindow();
  await user.click(screen.getByRole("button", { name: "Save" }));
  engine.commands.job_endings = () => [said("canceled", "Canceled")];
  await user.click(screen.getByRole("button", { name: "Cancel harbour.mp4" }));
  await waitFor(() => {
    expect(screen.getByRole("region", { name: "Result" })).toHaveTextContent("Canceled");
  });
  expect(screen.queryByRole("button", { name: /Stopping/ })).toBeNull();
});

test("a dropped file is added once, however late the window started to listen", async () => {
  engine.slow = true;
  engine.commands.pending_files = () => [];
  const { unmount } = render(<App />);
  await waitFor(() => expect(engine.begun.drop).toHaveLength(1));
  fireEvent.click(screen.getByRole("button", { name: "Settings" }));
  changeLanguage("ja");
  changeLanguage("en");
  await act(async () => Promise.resolve());
  for (const { finish } of engine.begun.drop ?? []) finish();
  await act(async () => Promise.resolve());
  send("drop", { type: "drop", paths: ["C:\\Videos\\harbour.mp4"] });
  await screen.findByRole("heading", { name: "harbour.mp4" });
  expect(called("inspect_files")).toHaveLength(1);

  // And one that was still starting when the window went away never stays.
  unmount();
  engine.live = {};
  engine.begun = {};
  const late = render(<App />);
  await waitFor(() => expect(engine.begun.drop).toHaveLength(1));
  late.unmount();
  for (const { finish } of engine.begun.drop ?? []) finish();
  await waitFor(() => expect(engine.live.drop?.size).toBe(0));
});

test("a GIF preview belongs to exactly the range that will be saved", async () => {
  const user = await openWindow();
  await user.click(screen.getByRole("button", { name: /^GIF/ }));
  await user.click(screen.getByRole("button", { name: "Play" }));
  await waitFor(() => expect(document.querySelector("video")).not.toBeNull());
  expect(called("preview_clip").at(-1)?.values).toMatchObject({ endSeconds: 6 });

  // The very end lies in the same tenth. It is another range all the same.
  const strip = document.querySelector(".moment-strip");
  if (!strip) throw new Error("There is no strip.");
  strip.getBoundingClientRect = () => new DOMRect(0, 0, 604, 80);
  const end = screen.getByRole("slider", { name: "GIF end time" });
  end.setAttribute("step", "any");
  fireEvent.change(end, { target: { value: "6.04" } });
  await waitFor(() => expect(document.querySelector("video")).toBeNull());

  // The pointer picks the tenth that is shown, not something between two.
  fireEvent.pointerDown(strip, { clientX: 433 });
  await user.click(screen.getByRole("button", { name: "Play" }));
  await waitFor(() => expect(called("preview_clip")).toHaveLength(2));
  expect(called("preview_clip").at(-1)?.values).toMatchObject({
    startSeconds: 0,
    endSeconds: 4.3,
  });
});

test("news of an earlier run never touches a retried job", async () => {
  const user = await openWindow();
  await user.click(screen.getByRole("button", { name: "Save" }));
  // Its ending is asked for, and the answer takes its time.
  let answer: (endings: unknown[]) => void = () => undefined;
  engine.commands.job_endings = () =>
    new Promise((resolve) => {
      answer = resolve;
    });
  await user.click(screen.getByRole("button", { name: "Cancel harbour.mp4" }));
  send(PROGRESS, said("canceled", "Canceled"));
  const result = () => screen.getByRole("region", { name: "Result" });
  await waitFor(() => {
    expect(result()).toHaveTextContent("Canceled");
  });

  await user.click(screen.getByRole("button", { name: "Try again" }));
  await user.click(screen.getByRole("button", { name: "Save" }));
  const [first, second] = runs();
  expect(second).not.toBe(first);
  send(PROGRESS, said("running", "Encoding"));
  expect(result()).toHaveTextContent("Encoding");

  await act(async () => {
    answer([said("canceled", "Canceled", first)]);
    await Promise.resolve();
  });
  expect(result()).toHaveTextContent("Encoding");
  send(PROGRESS, said("running", "Finalizing", first));
  expect(result()).toHaveTextContent("Encoding");
  expect(screen.getByRole("button", { name: "Cancel harbour.mp4" })).toBeEnabled();

  // And progress that trails behind its own ending does not wake it again.
  send(PROGRESS, said("canceled", "Canceled"));
  send(PROGRESS, said("running", "Encoding"));
  expect(result()).toHaveTextContent("Canceled");
});
