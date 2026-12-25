import { chromium, expect } from "@playwright/test";
import { copyFile, mkdir, mkdtemp, readdir, rm, stat, writeFile } from "node:fs/promises";
import { spawn, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { isolatedEnvironment } from "./lib/isolated.mjs";
import {
  appPage,
  reserveLoopbackPort,
  sha256,
  waitForWebViewTarget,
} from "./lib/native-windows.mjs";

// Photographs the real app for the documentation, with real conversions of the
// project's own drawings and its own settings. Nothing is painted in later.
const appPath = resolve(
  process.env.MORFLO_NATIVE_APP ?? "src-tauri/target/isolated/release/morflo.exe",
);
const out = resolve(process.argv[2] ?? "docs/assets/washing-line");
const samples = resolve("work/showcase/samples");
const names = ["Coastal morning.png", "Citrus study.png", "Botanical cutout.png"];
const root = await mkdtemp(join(tmpdir(), "morflo-showcase-"));
const media = join(root, "media");
await mkdir(media);
await mkdir(out, { recursive: true });
const sources = names.map((name) => join(media, name));
for (const [index, name] of names.entries())
  await copyFile(join(samples, name), sources[index]);
const before = await Promise.all(sources.map(sha256));

const port = await reserveLoopbackPort();
const app = spawn(appPath, sources, {
  shell: false,
  stdio: "ignore",
  windowsHide: true,
  env: {
    ...(await isolatedEnvironment(root)),
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}`,
  },
});
let browser;
try {
  await waitForWebViewTarget(`http://127.0.0.1:${port}`, app);
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const page = await appPage(browser);
  const session = await page.context().newCDPSession(page);
  const capture = async (name, width = 1280, height = 800, scale = 1.5) => {
    await session.send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: scale,
      mobile: false,
    });
    await page.mouse.move(width / 2, 4);
    await page.waitForTimeout(900);
    await page.screenshot({ path: join(out, `${name}.png`) });
  };
  const weighed = async () => {
    await slider.waitFor({ timeout: 60_000 });
    await expect(page.locator(".ways").getByText("Weighing…")).toHaveCount(0, {
      timeout: 60_000,
    });
  };
  const slider = page.getByRole("slider", { name: "Compare original and result" });

  await page.locator(".neighbour b").nth(1).waitFor({ timeout: 90_000 });
  await weighed();
  await capture("photo");
  await capture("morflo-1200x750", 1200, 750, 1);
  await capture("photo-780x620", 780, 620);
  await page.getByRole("button", { name: "Night", exact: true }).click();
  await capture("photo-night");
  await page.getByRole("button", { name: "Day", exact: true }).click();

  // See-through pictures: kept by default, and shown filled before saving.
  await page.getByRole("button", { name: "See all 3", exact: true }).click();
  await page.getByRole("button", { name: `Inspect ${names[2]}` }).click();
  await weighed();
  await capture("transparency-kept");
  await page.getByRole("radio", { name: /^Easy to share/ }).click();
  await page.getByText("JPEG can’t be see-through", { exact: false }).waitFor();
  await weighed();
  await capture("transparency-filled");
  await page.getByRole("radio", { name: /^Keep transparency/ }).click();
  await page.getByRole("button", { name: "See all 3", exact: true }).click();
  await capture("all");
  await page.getByRole("button", { name: /^Save 3 files/ }).click();
  await expect(page.locator(".file-row.status-succeeded")).toHaveCount(3, {
    timeout: 120_000,
  });
  await capture("all-saved");
  await page.locator(".file-row-main").first().click();
  await slider.waitFor({ timeout: 60_000 });
  await capture("saved");

  const after = await Promise.all(sources.map(sha256));
  if (JSON.stringify(before) !== JSON.stringify(after)) throw new Error("A source changed.");
  const outputs = [];
  for (const name of (await readdir(media)).filter((name) => !names.includes(name)).sort())
    outputs.push({ name, bytes: (await stat(join(media, name))).size });
  const git = (...values) =>
    spawnSync("git", values, { encoding: "utf8", windowsHide: true }).stdout.trim();
  const provenance = {
    method:
      "Unretouched client captures of the real Tauri window, sized through its own WebView.",
    application: {
      src: git("rev-parse", "HEAD:src"),
      srcTauri: git("rev-parse", "HEAD:src-tauri"),
    },
    executableSha256: await sha256(appPath),
    sources: await Promise.all(
      names.map(async (name, index) => ({
        name,
        bytes: (await stat(sources[index])).size,
        sha256: before[index],
      })),
    ),
    sourcesUnchanged: true,
    outputs,
  };
  await writeFile(join(out, "provenance.json"), `${JSON.stringify(provenance, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify(outputs, null, 2)}\n`);
} finally {
  await browser?.close().catch(() => undefined);
  if (app.exitCode === null) {
    const exited = new Promise((done) => app.once("exit", done));
    app.kill();
    await Promise.race([exited, new Promise((done) => setTimeout(done, 3_000))]);
  }
  await rm(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }).catch(
    () => undefined,
  );
}
