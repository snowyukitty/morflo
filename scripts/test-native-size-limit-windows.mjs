import { chromium, expect } from "@playwright/test";
import { copyFile, mkdir, readdir, stat, writeFile } from "node:fs/promises";
import { spawn, spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import {
  appPage,
  processIdsForExecutable,
  reserveLoopbackPort,
  sha256,
  waitForWebViewTarget,
} from "./lib/native-windows.mjs";

const root = resolve(import.meta.dirname, "..");
const appPath = resolve(
  process.env.MORFLO_NATIVE_APP ?? join(root, "src-tauri/target/release/morflo.exe"),
);
if (process.platform !== "win32") throw new Error("This native journey requires Windows.");
if (!(await stat(appPath).catch(() => undefined))?.isFile())
  throw new Error("A current release executable is required.");
if (processIdsForExecutable(appPath).length)
  throw new Error("Close Morflo before running this test.");
const runRoot = join(
  root,
  "work/morflo/native-size-limit-windows",
  new Date().toISOString().replaceAll(":", "-").replaceAll(".", "-"),
);
await mkdir(runRoot, { recursive: true });
const image = join(runRoot, "JPEG limit.jpg");
const video = join(runRoot, "Video limit.mp4");
const png = join(runRoot, "PNG impossible.png");
const collision = join(runRoot, "JPEG limit (2).jpg");
await writeFile(collision, "Existing output must remain untouched.\n");
function ffmpeg(args) {
  const result = spawnSync(
    "ffmpeg",
    ["-hide_banner", "-loglevel", "error", "-nostdin", ...args],
    {
      shell: false,
      windowsHide: true,
      encoding: "utf8",
      timeout: 30_000,
      maxBuffer: 4 * 1024 * 1024,
    },
  );
  if (result.error || result.status !== 0)
    throw new Error(result.error?.message ?? result.stderr);
}
ffmpeg(["-f", "lavfi", "-i", "testsrc2=s=640x480:r=1", "-frames:v", "1", "-q:v", "2", image]);
ffmpeg([
  "-f",
  "lavfi",
  "-i",
  "testsrc2=s=320x240:r=24:d=2",
  "-f",
  "lavfi",
  "-i",
  "sine=frequency=440:duration=2",
  "-f",
  "lavfi",
  "-i",
  "sine=frequency=880:duration=2",
  "-map",
  "0:v",
  "-map",
  "1:a",
  "-map",
  "2:a",
  "-c:v",
  "libx264",
  "-c:a",
  "aac",
  video,
]);
await copyFile(join(root, "fixtures/generated/transparent-grid.png"), png);
const sources = [image, video, png];
const before = await Promise.all([...sources, collision].map(sha256));
const port = await reserveLoopbackPort();
const app = spawn(appPath, sources, {
  shell: false,
  windowsHide: true,
  stdio: "ignore",
  env: {
    ...process.env,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}`,
  },
});
let browser;
try {
  await waitForWebViewTarget(`http://127.0.0.1:${port}`, app);
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const page = await appPage(browser);
  await page.getByRole("button", { name: "See all 3", exact: true }).click();
  await expect(page.locator(".file-row.status-ready")).toHaveCount(3, { timeout: 30_000 });
  async function setLimit(name, kb, format) {
    await page.getByRole("button", { name: `Inspect ${name}`, exact: true }).click();
    await page.getByRole("button", { name: /^(?:Change…|Quality, size and sound…)$/ }).click();
    const label = page.getByRole("dialog", { name: "Your own way" });
    if (format) await label.getByRole("button", { name: format, exact: true }).click();
    await label.getByRole("checkbox", { name: "Limit output file size" }).check();
    await label.getByLabel("Output size unit").selectOption("KB");
    await label.getByLabel("Maximum output size", { exact: true }).fill(String(kb));
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "See all 3", exact: true }).click();
  }
  await setLimit("JPEG limit.jpg", 15, "JPEG. Easy to share");
  await setLimit("Video limit.mp4", 80);
  await setLimit("PNG impossible.png", 1, "PNG. Keeps transparency");
  await page.screenshot({ path: join(runRoot, "native-ready.png") });
  await page.getByRole("button", { name: /^Save 3 files/ }).click();
  await expect(page.locator(".file-row.status-succeeded")).toHaveCount(2, { timeout: 120_000 });
  await expect(page.locator(".file-row.status-failed")).toHaveCount(1, { timeout: 120_000 });
  await expect(
    page.getByText("The output could not fit the size limit", { exact: true }),
  ).toBeVisible();
  const imageOutput = join(runRoot, "JPEG limit (3).jpg");
  const videoOutput = join(runRoot, "Video limit (2).mp4");
  const imageBytes = (await stat(imageOutput)).size;
  const videoBytes = (await stat(videoOutput)).size;
  if (imageBytes > 15_000 || videoBytes > 80_000)
    throw new Error("An oversized result was published");
  if (
    (await Promise.all([...sources, collision].map(sha256))).some(
      (hash, i) => hash !== before[i],
    )
  )
    throw new Error("A source or existing output changed");
  const leftovers = (await readdir(runRoot)).filter((name) => name.includes(".morflo-part"));
  if (leftovers.length) throw new Error(`Temporary outputs remain: ${leftovers}`);
  const probe = spawnSync(
    "ffprobe",
    ["-v", "error", "-show_streams", "-show_format", "-of", "json", videoOutput],
    {
      shell: false,
      windowsHide: true,
      encoding: "utf8",
      timeout: 30_000,
      maxBuffer: 4 * 1024 * 1024,
    },
  );
  if (probe.error || probe.status !== 0) throw new Error(probe.stderr);
  const facts = JSON.parse(probe.stdout);
  const videoStream = facts.streams.find((stream) => stream.codec_type === "video");
  if (videoStream?.width !== 320 || videoStream.height !== 240)
    throw new Error("Video dimensions changed");
  const imageProbe = spawnSync(
    "ffprobe",
    ["-v", "error", "-show_streams", "-of", "json", imageOutput],
    { shell: false, windowsHide: true, encoding: "utf8", timeout: 30_000 },
  );
  if (imageProbe.error || imageProbe.status !== 0)
    throw new Error(imageProbe.error?.message ?? imageProbe.stderr);
  const imageStream = JSON.parse(imageProbe.stdout).streams[0];
  if (
    imageStream.codec_name !== "mjpeg" ||
    imageStream.width !== 640 ||
    imageStream.height !== 480
  )
    throw new Error("JPEG format or dimensions changed");
  if ((await readdir(runRoot)).some((name) => /^PNG impossible \(\d+\)\.png$/u.test(name)))
    throw new Error("An impossible PNG was published");
  if (facts.streams.filter((s) => s.codec_type === "audio").length !== 2)
    throw new Error("An audio track was lost");
  if (Math.abs(Number(facts.format.duration) - 2) > 0.15)
    throw new Error("Video duration changed");
  const decoded = spawnSync(
    "ffmpeg",
    ["-v", "error", "-i", videoOutput, "-map", "0:v", "-map", "0:a", "-f", "null", "-"],
    {
      shell: false,
      windowsHide: true,
      encoding: "utf8",
      timeout: 30_000,
      maxBuffer: 4 * 1024 * 1024,
    },
  );
  if (decoded.error || decoded.status !== 0) throw new Error(decoded.stderr);
  await page.screenshot({ path: join(runRoot, "native-complete.png") });
  const result = {
    app: appPath,
    imageBytes,
    imageLimit: 15_000,
    videoBytes,
    videoLimit: 80_000,
    audioTracks: 2,
    sourceAndCollisionHashesPreserved: true,
    impossiblePngRejected: true,
    partialOutputsRemaining: leftovers.length,
    processLocalDebuggingOnly: true,
  };
  await writeFile(join(runRoot, "native-result.json"), `${JSON.stringify(result, null, 2)}\n`);
  console.log(JSON.stringify({ ...result, evidence: runRoot }, null, 2));
} finally {
  await browser?.close().catch(() => {});
  if (app.exitCode === null) {
    app.kill();
    await Promise.race([
      new Promise((r) => app.once("exit", r)),
      new Promise((r) => setTimeout(r, 3_000)),
    ]);
  }
}
