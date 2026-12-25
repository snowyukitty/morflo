import { spawn, spawnSync } from "node:child_process";
import { copyFile, mkdir, rm, stat } from "node:fs/promises";
import { basename, join, resolve } from "node:path";

import { isolatedEnvironment, isolatedIdentifier } from "./lib/isolated.mjs";

// Opens the real app on disposable copies of made-up pictures, with its own
// settings. `--build` compiles it first and `--fresh` forgets the last run.
const root = resolve(import.meta.dirname, "..");
const options = new Set(process.argv.slice(2).filter((value) => value.startsWith("--")));
const given = process.argv.slice(2).filter((value) => !value.startsWith("--"));
const profile = join(root, "work", "isolated");
const samples = join(root, "work", "showcase", "samples");
const app = join(root, "src-tauri", "target", "isolated", "release", "morflo.exe");

function run(command, values, environment = {}) {
  const result = spawnSync(command, values, {
    cwd: root,
    env: { ...process.env, ...environment },
    shell: false,
    stdio: "inherit",
  });
  if (result.status !== 0) throw new Error(`${command} ${values.join(" ")} failed.`);
}

if (options.has("--build")) {
  run(process.execPath, [join(root, "node_modules", "vite", "bin", "vite.js"), "build"], {
    TAURI_ENV_PLATFORM: "windows",
  });
  run(
    "cargo",
    [
      ...["build", "--release", "-j", "4"],
      ...["--manifest-path", join(root, "src-tauri", "Cargo.toml")],
      ...["--target-dir", join(root, "src-tauri", "target", "isolated")],
    ],
    { TAURI_CONFIG: JSON.stringify({ identifier: isolatedIdentifier }) },
  );
}
if (options.has("--fresh")) await rm(profile, { recursive: true, force: true });

const files = join(profile, "pictures");
await mkdir(files, { recursive: true });
const names = ["Coastal morning.png", "Citrus study.png", "Botanical cutout.png"];
if (given.length === 0 && !(await stat(join(samples, names[0])).catch(() => undefined))) {
  run(process.execPath, [join(root, "scripts", "generate-showcase-samples.mjs"), samples]);
}
const sources = given.length > 0 ? given : names.map((name) => join(samples, name));
const copies = await Promise.all(
  sources.map(async (source) => {
    const copy = join(files, basename(source));
    await copyFile(source, copy);
    return copy;
  }),
);
spawn(app, copies, {
  detached: true,
  env: await isolatedEnvironment(profile),
  shell: false,
  stdio: "ignore",
}).unref();
process.stdout.write(`Morflo is running on copies in ${files}\n`);
