import { chromium } from "@playwright/test";
import { spawnSync, spawn } from "node:child_process";
import { mkdir, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";

import {
  appPage,
  environmentWithoutInheritedEngine,
  reserveLoopbackPort,
  sha256,
  waitForWebViewTarget,
} from "./lib/native-windows.mjs";

// Closes the window while a video is being encoded, as anyone may. Afterwards no
// encoder may run and nothing unfinished may lie beside the original.
const root = resolve(import.meta.dirname, "..");
const appPath = resolve(
  process.env.MORFLO_NATIVE_APP ?? join(root, "src-tauri", "target", "release", "morflo.exe"),
);
if (process.platform !== "win32") throw new Error("This journey is Windows-only.");

function powershell(...values) {
  const result = spawnSync(
    "powershell",
    ["-NoProfile", "-ExecutionPolicy", "Bypass", ...values],
    {
      encoding: "utf8",
      env: environment,
      windowsHide: true,
      timeout: 60_000,
    },
  );
  if (result.status !== 0) throw new Error(`PowerShell failed: ${result.stderr.trim()}`);
  return result.stdout.trim();
}
const encoders = () =>
  JSON.parse(
    powershell(
      "-Command",
      `ConvertTo-Json -Compress @(Get-CimInstance Win32_Process -Filter "Name = 'ffmpeg.exe'" | Where-Object { $_.CommandLine -like '*${runId}*' } | Select-Object -ExpandProperty ProcessId)`,
    ) || "[]",
  );
const isRunning = (id) => {
  try {
    return process.kill(id, 0);
  } catch {
    return false;
  }
};
const until = async (what, limit, check) => {
  const started = performance.now();
  while (!(await check())) {
    if (performance.now() - started > limit) throw new Error(`${what} within ${limit} ms.`);
    await new Promise((done) => setTimeout(done, 50));
  }
  return Math.round(performance.now() - started);
};

const runId = `closing-${Date.now()}`;
/**
 * Asks Morflo's own window to close, as its close button does. A process can have
 * other windows, such as the one for the input language, and Windows may call one of
 * those the main window.
 */
function askToClose(id) {
  const script = `
Add-Type @'
using System; using System.Runtime.InteropServices;
public class Native {
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string kind, string title);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr window, uint message, IntPtr w, IntPtr l);
  public static bool Close(uint wanted) {
    for (IntPtr at = IntPtr.Zero; (at = FindWindowEx(IntPtr.Zero, at, null, "Morflo")) != IntPtr.Zero;) {
      uint process; GetWindowThreadProcessId(at, out process);
      if (process == wanted) return PostMessage(at, 0x0010, IntPtr.Zero, IntPtr.Zero);
    }
    return false;
  }
}
'@
[Native]::Close(${id})`;
  return powershell("-EncodedCommand", Buffer.from(script, "utf16le").toString("base64"));
}

const { environment: clean } = await environmentWithoutInheritedEngine();
const environment = { ...clean };
const report = [];
for (const round of ["first", "second"]) {
  const folder = join(root, "work", "morflo", "native-closing-windows", runId, round);
  await mkdir(folder, { recursive: true });
  const source = join(folder, "long film.mp4");
  const made = spawnSync(
    "ffmpeg",
    [
      ..."-v error -nostdin -y -f lavfi -i testsrc2=s=1280x720:r=30:d=60 -c:v libx264".split(
        " ",
      ),
      ..."-preset ultrafast -pix_fmt yuv420p".split(" "),
      source,
    ],
    { encoding: "utf8", windowsHide: true },
  );
  if (made.status !== 0) throw new Error(`Could not make the video: ${made.stderr}`);
  const before = await sha256(source);
  const port = await reserveLoopbackPort();
  environment.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = `--remote-debugging-port=${port}`;
  let id;
  let browser;
  try {
    id = spawn(appPath, [source], { env: environment, stdio: "ignore" }).pid;
    const endpoint = `http://127.0.0.1:${port}`;
    await waitForWebViewTarget(endpoint, { exitCode: null });
    browser = await chromium.connectOverCDP(endpoint);
    const page = await appPage(browser);
    await page.getByRole("button", { name: /^WebM/u }).click();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page
      .getByRole("region", { name: "Result" })
      .getByText("Encoding", { exact: true })
      .waitFor({ timeout: 30_000 });
    await page.waitForTimeout(1_500);
    if (encoders().length !== 1) throw new Error("There is no encoder to leave behind.");
    await browser.close();
    browser = undefined;

    const closed = askToClose(id);
    if (closed !== "True") throw new Error("The window did not take the request to close.");
    const milliseconds = await until("Morflo did not end", 15_000, () => !isRunning(id));
    const left = (await readdir(folder)).filter((name) => name !== "long film.mp4");
    const running = encoders();
    report.push({ round, milliseconds, left, encodersLeft: running.length });
    for (const encoder of running) process.kill(encoder);
    if ((await sha256(source)) !== before) throw new Error("The original changed.");
  } finally {
    await browser?.close().catch(() => undefined);
    if (id && isRunning(id)) process.kill(id);
  }
}
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
if (report.some(({ left, encodersLeft }) => left.length > 0 || encodersLeft > 0))
  throw new Error("Closing the window left something behind.");
