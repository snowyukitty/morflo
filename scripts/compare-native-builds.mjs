/* global window */
import { chromium } from "@playwright/test";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { basename, extname, join, resolve } from "node:path";

import { isolatedEnvironment } from "./lib/isolated.mjs";
import { reserveLoopbackPort, sha256, waitForWebViewTarget } from "./lib/native-windows.mjs";

// Converts the generated fixtures with two builds and compares every byte.
// Both builds need the isolated identifier: `node scripts/run-isolated.mjs --build`.
// A case that must differ is named after them, such as "photo.jpg #1". It fails when
// any other case differs, and also when a named one does not.
// MORFLO_COMPARE_SOURCES names another folder of pictures.
const builds = process.argv.slice(2, 4).map((path) => resolve(path));
const deliberate = process.argv.slice(4);
if (builds.length !== 2) throw new Error("Name two executables to compare.");
const root = resolve("work", "compare-builds");
await rm(root, { recursive: true, force: true });

const image = {
  outputFormat: "jpeg",
  quality: "balanced",
  resizeMode: "original",
  background: "#F5F1E8",
  metadata: "remove",
  animation: "first",
};
const video = {
  outputFormat: "mp4",
  resolution: "original",
  quality: "balanced",
  metadata: "remove",
};
const gif = {
  preset: "web",
  startSeconds: 0,
  endSeconds: 1,
  width: 320,
  fps: 12,
  quality: "balanced",
  loop: "forever",
};
const choices = {
  image: [
    ...["jpeg", "png", "webp", "avif", "ico"].map((outputFormat) => ({ outputFormat })),
    ...["jpeg", "webp"].map((outputFormat) => ({ outputFormat, quality: "smaller" })),
    { resizeMode: "contain", width: 300, height: 300 },
    { outputFormat: "png", resizeMode: "percentage", percentage: 50 },
    { metadata: "preserve" },
    { maxOutputBytes: 60_000 },
    { outputFormat: "webp", maxOutputBytes: 40_000 },
  ].map((choice) => ({ image: { ...image, ...choice }, video, gif })),
  video: ["mp4", "webm", "gif"].map((outputFormat) => ({
    image,
    video: { ...video, outputFormat },
    gif,
  })),
};

/** Every WebM carries random identifiers, so its picture and sound are compared. */
async function content(path) {
  if (!path.endsWith(".webm")) return sha256(path);
  const streams = spawnSync(
    "ffmpeg",
    ["-v", "error", "-i", path, "-map", "0", "-c", "copy", "-f", "streamhash", "-"],
    { shell: false, windowsHide: true },
  );
  if (streams.status !== 0) throw new Error(`Could not read ${path}`);
  return createHash("sha256").update(streams.stdout).digest("hex");
}

async function convertAll(app, name) {
  const folder = join(root, name);
  const inputs = join(folder, "inputs");
  await mkdir(inputs, { recursive: true });
  const fixtures = resolve(process.env.MORFLO_COMPARE_SOURCES ?? "fixtures/generated");
  const sources = [];
  for (const file of (await readdir(fixtures)).sort()) {
    if (!extname(file) || [".json", ".txt", ".md"].includes(extname(file))) continue;
    const copy = join(inputs, file);
    await copyFile(join(fixtures, file), copy);
    sources.push(copy);
  }
  const before = await Promise.all(sources.map(sha256));
  const port = await reserveLoopbackPort();
  const child = spawn(app, [], {
    env: {
      ...(await isolatedEnvironment(join(folder, "profile"))),
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}`,
    },
    shell: false,
    stdio: "ignore",
    windowsHide: true,
  });
  let browser;
  try {
    await waitForWebViewTarget(`http://127.0.0.1:${port}`, child);
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    const page = browser.contexts()[0].pages()[0];
    await page.waitForSelector("#main-content", { state: "attached" });
    const results = {};
    for (const [index, source] of sources.entries()) {
      const media = await page.evaluate(
        async (path) =>
          (await window.__TAURI_INTERNALS__.invoke("inspect_files", { paths: [path] }))[0],
        source,
      );
      const settings = choices[media.kind] ?? [];
      if (settings.length === 0) results[`${basename(source)} inspected`] = media.error?.title;
      for (const [choice, value] of settings.entries()) {
        const destinationPath = join(folder, "outputs", `${index}-${choice}`);
        await mkdir(destinationPath, { recursive: true });
        const outcome = await page.evaluate(
          async ([jobId, chosen]) => {
            const { invoke, transformCallback } = window.__TAURI_INTERNALS__;
            let settle;
            const done = new Promise((resolveDone) => (settle = resolveDone));
            const eventId = await invoke("plugin:event|listen", {
              event: "morflo://job-progress",
              target: { kind: "Any" },
              handler: transformCallback(({ payload }) => {
                if (payload.jobId !== jobId) return;
                if (["succeeded", "failed", "canceled"].includes(payload.status))
                  settle(payload);
              }),
            });
            const limit = new Promise((resolveLimit) =>
              setTimeout(() => resolveLimit({ status: "timed out" }), 120_000),
            );
            try {
              // Older builds know no runs and ignore the field.
              const runId = crypto.randomUUID();
              await invoke("start_job", { request: { jobId, runId, settings: chosen } });
              return await Promise.race([done, limit]);
            } catch (error) {
              return { status: "refused", error };
            } finally {
              await invoke("plugin:event|unlisten", {
                event: "morflo://job-progress",
                eventId,
              });
            }
          },
          [
            media.id,
            { ...value, destination: "custom", destinationPath, collisionPolicy: "suffix" },
          ],
        );
        const written = await readdir(destinationPath);
        results[`${basename(source)} #${choice}`] =
          written.length === 0
            ? `${outcome.status}: ${outcome.error?.title}`
            : `${written.join()} ${await content(join(destinationPath, written[0]))}`;
      }
    }
    if (JSON.stringify(before) !== JSON.stringify(await Promise.all(sources.map(sha256)))) {
      throw new Error("A source file changed.");
    }
    return results;
  } finally {
    await browser?.close();
    child.kill();
  }
}

const first = await convertAll(builds[0], "first");
const second = await convertAll(builds[1], "second");
const names = Object.keys(first);
const different = names.filter((name) => first[name] !== second[name]);
const saved = names.filter((name) => / [0-9a-f]{64}$/u.test(first[name] ?? ""));
await writeFile(join(root, "result.json"), JSON.stringify({ first, second }, null, 2));
const surprising = different.filter((name) => !deliberate.includes(name));
const unchanged = deliberate.filter((name) => !different.includes(name));
console.log(
  `${names.length} cases, ${saved.length} files written, ${different.length} differ: ${different.length - surprising.length} on purpose, ${surprising.length} not. Sources unchanged.`,
);
for (const name of different)
  console.log(
    surprising.includes(name) ? "UNEXPECTED" : "on purpose",
    name,
    "\n ",
    first[name],
    "\n ",
    second[name],
  );
for (const name of unchanged) console.log("did not change", name);
process.exitCode =
  surprising.length + unchanged.length > 0 || names.length !== Object.keys(second).length
    ? 1
    : 0;
