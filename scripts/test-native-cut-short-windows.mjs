import { chromium, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

import {
  environmentWithoutInheritedEngine,
  reserveLoopbackPort,
  sha256,
  waitForWebViewTarget,
} from "./lib/native-windows.mjs";

// A picture that was cut short is never saved as if it were whole: the person hears
// of it first, saving the others leaves it alone, and it is saved only when chosen.
if (process.platform !== "win32") throw new Error("This native journey is Windows-only.");
const appPath = resolve(process.env.MORFLO_NATIVE_APP ?? "src-tauri/target/release/morflo.exe");
const photo = resolve("fixtures", "generated", "warm-landscape.jpg");
const runRoot = resolve(
  "work",
  "morflo",
  "native-cut-short",
  new Date().toISOString().replaceAll(/[:.]/gu, "-"),
);
await mkdir(runRoot, { recursive: true });
const bytes = await readFile(photo);
const sources = await Promise.all(
  [
    ["half a photo.jpg", bytes.subarray(0, Math.floor(bytes.length / 2))],
    ["whole photo.jpg", bytes],
    // A chat program left something behind the end, which harms nothing.
    ["photo with a tail.jpg", Buffer.concat([bytes, Buffer.alloc(900)])],
  ].map(async ([name, content]) => {
    const path = join(runRoot, name);
    await writeFile(path, content);
    return path;
  }),
);
const hashes = await Promise.all(sources.map(sha256));
const saved = async () =>
  (await readdir(runRoot)).filter(
    (name) => !name.startsWith("0") && !sources.some((path) => path.endsWith(`\\${name}`)),
  );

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
  page.setDefaultTimeout(60_000);

  const stage = page.locator(".facts.is-result");
  await expect(stage).toContainText("Part of this picture is missing", { timeout: 60_000 });
  await expect(page.getByText("1 picture with a missing part is left out.")).toBeVisible();
  await expect(page.locator(".thumb-nipped")).toHaveCount(0);
  await page.waitForTimeout(1_000);
  await page.screenshot({ path: join(runRoot, "01-told-before-saving.png") });

  await page.getByRole("button", { name: /^Save 2 files/ }).click();
  await expect(page.locator(".file-row.status-succeeded")).toHaveCount(2, { timeout: 120_000 });
  const others = await saved();
  expect(others).toHaveLength(2);
  expect(others.some((name) => name.startsWith("half"))).toBe(false);
  await expect(page.locator(".thumb-nipped")).toHaveCount(1);
  await page.screenshot({ path: join(runRoot, "02-left-out.png") });

  await page.getByRole("button", { name: "Use it anyway" }).click();
  await page.getByRole("button", { name: /^Save 1 file/ }).click();
  await expect(page.locator(".file-row.status-succeeded")).toHaveCount(3, { timeout: 120_000 });
  expect(await saved()).toHaveLength(3);
  await page.locator(".file-row-main").first().click();
  await expect(stage).toContainText("Part of this picture is missing");
  await page.waitForTimeout(1_000);
  await page.screenshot({ path: join(runRoot, "03-saved-and-still-marked.png") });

  expect(await Promise.all(sources.map(sha256))).toEqual(hashes);
  const result = { appPath, outputs: await saved(), sourcesUnchanged: true, evidence: runRoot };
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
