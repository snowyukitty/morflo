import { spawnSync } from "node:child_process";
import { copyFile, mkdir, rm, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

import { isolatedIdentifier } from "./lib/isolated.mjs";

// Makes a folder that starts Morflo with a double click and leaves an installed
// Morflo alone: another identifier, and settings and temporary files of its own.
// Nothing is installed or registered; deleting the folder removes all of it.
const root = resolve(import.meta.dirname, "..");
const trial = resolve(process.argv[2] ?? join(root, "work", "Morflo trial"));
const target = join(root, "src-tauri", "target", "isolated");

function run(command, values, environment = {}) {
  const result = spawnSync(command, values, {
    cwd: root,
    env: { ...process.env, ...environment },
    shell: false,
    stdio: "inherit",
  });
  if (result.status !== 0) throw new Error(`${command} ${values.join(" ")} failed.`);
}

if (process.platform !== "win32") throw new Error("The trial folder is made on Windows.");
if (await stat(trial).catch(() => undefined)) {
  // Only ever replace a folder this script made.
  if (!(await stat(join(trial, "Start Morflo.cmd")).catch(() => undefined)))
    throw new Error(`${trial} already exists and is not a trial folder.`);
  await rm(join(trial, "app"), { recursive: true, force: true });
}

run(process.execPath, [join(root, "node_modules", "vite", "bin", "vite.js"), "build"], {
  TAURI_ENV_PLATFORM: "windows",
});
run(
  "cargo",
  [
    ...["build", "--release", "-j", "4"],
    ...["--manifest-path", join(root, "src-tauri", "Cargo.toml")],
    ...["--target-dir", target],
  ],
  { TAURI_CONFIG: JSON.stringify({ identifier: isolatedIdentifier }) },
);

await mkdir(join(trial, "app"), { recursive: true });
await copyFile(join(target, "release", "morflo.exe"), join(trial, "app", "morflo.exe"));
const launcher = [
  "@echo off",
  'set "OWN=%~dp0data"',
  'if not exist "%OWN%\\webview" mkdir "%OWN%\\webview"',
  'if not exist "%OWN%\\temp" mkdir "%OWN%\\temp"',
  'set "WEBVIEW2_USER_DATA_FOLDER=%OWN%\\webview"',
  'set "TEMP=%OWN%\\temp"',
  'set "TMP=%OWN%\\temp"',
  'start "" "%~dp0app\\morflo.exe"',
  "",
].join("\r\n");
await writeFile(join(trial, "Start Morflo.cmd"), launcher, "ascii");
process.stdout.write(`Double-click "Start Morflo.cmd" in ${trial}\n`);
