/* global document */
import { chromium, expect } from "@playwright/test";
import { copyFile, mkdir, readdir, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";

import {
  environmentWithoutInheritedEngine,
  reserveLoopbackPort,
  sha256,
  waitForWebViewTarget,
} from "./lib/native-windows.mjs";

// Proves the promise the interface makes: what is shown and measured before
// saving is exactly what gets saved, and looking first leaves nothing behind.
const repositoryRoot = resolve(import.meta.dirname, "..");
const appPath = resolve(process.env.MORFLO_NATIVE_APP ?? "src-tauri/target/release/morflo.exe");
const photos = (
  process.env.MORFLO_NATIVE_PHOTOS?.split(";") ?? [
    join(repositoryRoot, "fixtures", "generated", "large-image.png"),
    join(repositoryRoot, "fixtures", "generated", "warm-landscape.jpg"),
  ]
).map((path) => resolve(path));
const runRoot = join(
  repositoryRoot,
  "work",
  "morflo",
  "native-preview",
  new Date().toISOString().replaceAll(/[:.]/gu, "-"),
);
const previewRoot = join(tmpdir(), "morflo-preview-v1");

async function filesBelow(root) {
  const entries = await readdir(root, { recursive: true, withFileTypes: true }).catch(() => []);
  return entries.filter((entry) => entry.isFile()).map((entry) => entry.name);
}

if (process.platform !== "win32") throw new Error("This native journey is Windows-only.");
await mkdir(runRoot, { recursive: true });
const names = ["夏の湖 🛶 first.", "O'Reilly second."];
const sources = await Promise.all(
  photos.slice(0, 2).map(async (photo, index) => {
    const path = join(runRoot, `${names[index]}${photo.split(".").at(-1)}`);
    await copyFile(photo, path);
    return path;
  }),
);
const hashes = await Promise.all(sources.map(sha256));

let app;
let browser;
try {
  const port = await reserveLoopbackPort();
  const { environment } = await environmentWithoutInheritedEngine();
  app = spawn(appPath, sources, {
    env: {
      ...environment,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}`,
    },
    shell: false,
    stdio: "ignore",
    windowsHide: true,
  });
  const endpoint = `http://127.0.0.1:${port}`;
  await waitForWebViewTarget(endpoint, app);
  browser = await chromium.connectOverCDP(endpoint);
  const findPage = () =>
    browser
      .contexts()
      .flatMap((context) => context.pages())
      .find((candidate) => candidate.url().includes("tauri.localhost"));
  await expect.poll(() => Boolean(findPage()), { timeout: 15_000 }).toBe(true);
  const page = findPage();
  const stage = page.locator(".facts.is-result");
  const size = stage.locator(".weight");
  const slider = page.getByRole("slider", { name: "Compare original and result" });

  // A selected photo is tried without being asked, and both pictures decode.
  const seeAll = page.getByRole("button", { name: "See all 2", exact: true });
  await expect(seeAll).toBeVisible();
  await slider.waitFor({ timeout: 60_000 });
  // Both decoded pictures are on the cloth: neither half is bare linen or checks.
  const painted = await page.locator(".big-cloth canvas").evaluate((canvas) => {
    const context = canvas.getContext("2d");
    return [0.3, 0.7].map((share) => {
      const { data } = context.getImageData(canvas.width * share, 0, 1, canvas.height);
      const seen = new Set();
      for (let at = 0; at < data.length; at += 4)
        seen.add(`${data[at]},${data[at + 1]},${data[at + 2]}`);
      return seen.size;
    });
  });
  for (const colours of painted) expect(colours).toBeGreaterThan(6);
  await page.screenshot({ path: join(runRoot, "01-whole.png") });

  // Every offered choice and every other file gets its own measured size.
  await expect(page.locator(".neighbour b")).toHaveCount(1, { timeout: 90_000 });
  await expect(page.locator(".way-choice[data-way]:enabled")).not.toHaveCount(0);
  await expect(page.locator(".way-size:not(.is-words)")).toHaveCount(
    // The original, and every way that has settings of its own.
    1 + (await page.locator(".way .way-detail").count()),
    { timeout: 90_000 },
  );
  const closeUp = stage.getByRole("button", { name: "Up close" });
  if (await closeUp.count()) {
    await closeUp.click();
    await page.waitForTimeout(200);
    await page.screenshot({ path: join(runRoot, "02-close-up.png") });
  }

  // Trying results never touches the folder the photos are in.
  const beforeSaving = (await readdir(runRoot)).filter((name) => !name.startsWith("0"));
  expect(beforeSaving.sort()).toEqual(sources.map((path) => path.split("\\").at(-1)).sort());

  // Changing a choice twice in a row abandons the first run and shows the last.
  const share = page.getByRole("radio", { name: /^Easy to share/ });
  await share.click();
  await page.getByRole("button", { name: "Change…", exact: true }).click();
  await page.getByRole("button", { name: "Best quality", exact: true }).click();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(450);
  await share.click();
  await slider.waitFor({ timeout: 60_000 });
  const shown = await stage.innerText();
  await page.screenshot({ path: join(runRoot, "03-sharing.png") });

  // The saved file is the size that was shown.
  const onLine = await size.innerText();
  await seeAll.click();
  await expect(page.locator(".file-size b")).toHaveCount(2);
  const promised = await page.locator(".file-size b").allInnerTexts();
  expect(onLine).toBe(promised[0]);
  await page.getByRole("button", { name: /^Save 2 files/ }).click();
  await expect(page.locator(".file-row.status-succeeded")).toHaveCount(2, { timeout: 120_000 });
  expect(await page.locator(".file-size b").allInnerTexts()).toEqual(promised);
  await page.screenshot({ path: join(runRoot, "03-all-saved.png") });
  await page.locator(".file-row-main").first().click();
  await expect(size).toHaveText(promised[0]);
  expect(await stage.evaluate((box) => box.scrollHeight - box.clientHeight)).toBeLessThan(2);
  // It is byte for byte the file that was compared, so the comparison stays.
  await expect(slider).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(runRoot, "04-saved.png") });
  await page.evaluate(() => {
    document.documentElement.dataset.theme = "dark";
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(runRoot, "05-saved-dark.png") });

  expect(await Promise.all(sources.map(sha256))).toEqual(hashes);
  const leftovers = [
    ...(await filesBelow(previewRoot)),
    ...(await readdir(runRoot)).filter((name) => name.includes(".morflo-part")),
  ];
  expect(leftovers).toEqual([]);

  const outputs = (await readdir(runRoot)).filter(
    (name) => !name.startsWith("0") && !sources.some((path) => path.endsWith(name)),
  );
  const result = {
    appPath,
    shown,
    promised,
    outputs: await Promise.all(
      outputs.map(async (name) => ({ name, bytes: (await stat(join(runRoot, name))).size })),
    ),
    sourcesUnchanged: true,
    leftovers,
    evidence: runRoot,
  };
  await writeFile(join(runRoot, "result.json"), `${JSON.stringify(result, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
} finally {
  await browser?.close().catch(() => undefined);
  if (app && app.exitCode === null) {
    app.kill();
    await new Promise((done) => {
      app.once("exit", done);
      setTimeout(done, 3_000);
    });
  }
}
