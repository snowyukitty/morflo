import { spawnSync } from "node:child_process";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

/**
 * Writes the licence texts of everything that is compiled into the Windows app to
 * `src-tauri/licenses/THIRD-PARTY-LICENSES.txt`. The installer puts that file beside
 * the app. `--check` only compares the list of components with the lockfiles.
 */
const root = resolve(import.meta.dirname, "..");
const output = join(root, "src-tauri", "licenses", "THIRD-PARTY-LICENSES.txt");
const target = "x86_64-pc-windows-msvc";

function run(command, values) {
  const result = spawnSync(command, values, {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    windowsHide: true,
  });
  if (result.status !== 0) throw new Error(`${command} failed: ${result.stderr}`);
  return result.stdout;
}

const isLicence = (name) =>
  /^(?:licen[cs]e|copying|notice|unlicense|copyright|patents)/iu.test(name);
const tidy = (text) =>
  text
    .replace(/^\uFEFF/u, "")
    .replaceAll("\r\n", "\n")
    .replace(/[ \t]+$/gmu, "")
    .trim();

async function textsIn(directory) {
  const names = (await readdir(directory, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && isLicence(entry.name))
    .map((entry) => entry.name)
    .filter((name) => !name.endsWith(".spdx"))
    .sort();
  return Promise.all(
    names.map(async (name) => tidy(await readFile(join(directory, name), "utf8"))),
  );
}

const mit = (holder) => `MIT License

Copyright (c) ${holder}

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;

const metadata = JSON.parse(
  run("cargo", [
    ...["metadata", "--locked", "--format-version", "1", "--filter-platform", target],
    ...["--manifest-path", join(root, "src-tauri", "Cargo.toml")],
  ]),
);
const packages = new Map(metadata.packages.map((item) => [item.id, item]));
const nodes = new Map(metadata.resolve.nodes.map((node) => [node.id, node]));
const isMacro = (item) => item.targets.some(({ kind }) => kind.includes("proc-macro"));

// What is linked into the app: neither build tools, nor tests, nor macros.
const linked = new Set();
const waiting = [metadata.resolve.root];
while (waiting.length > 0) {
  const id = waiting.pop();
  if (linked.has(id) || isMacro(packages.get(id))) continue;
  linked.add(id);
  for (const { pkg, dep_kinds: kinds } of nodes.get(id).deps)
    if (kinds.some(({ kind }) => kind === null)) waiting.push(pkg);
}
linked.delete(metadata.resolve.root);

const crates = [...linked]
  .map((id) => packages.get(id))
  .sort(
    (a, b) => a.name.localeCompare(b.name, "en") || a.version.localeCompare(b.version, "en"),
  );
const folderOf = (name) => {
  const found = crates.find((item) => item.name === name);
  if (!found) throw new Error(`${name} is not part of the app any more.`);
  return dirname(found.manifest_path);
};
// These crates are published without a licence file. Their manifests name the licence.
const missing = {
  "alloc-stdlib": () => textsIn(folderOf("alloc-no-stdlib")),
  selectors: () => textsIn(folderOf("cssparser")),
  "libwebp-sys": async () => [
    mit("the libwebp-sys authors: XianYou, Kornel Lesiński"),
    ...(await textsIn(join(folderOf("libwebp-sys"), "vendor"))),
  ],
  "webview2-com": async () => [mit("the webview2-com authors")],
  "webview2-com-sys": async () => [
    mit("the webview2-com authors"),
    tidy(await readFile(join(root, "src-tauri", "licenses", "WebView2-SDK.txt"), "utf8")),
  ],
};
for (const name of ["char-property", "char-range", "common", "ucd-ident", "ucd-version"])
  missing[`unic-${name}`] = async () => [mit("The UNIC Project Developers")];

const components = [];
for (const item of crates) {
  let texts = await textsIn(dirname(item.manifest_path));
  if (texts.length === 0) {
    if (!missing[item.name]) throw new Error(`${item.name} has no licence text. Find it.`);
    texts = await missing[item.name]();
  }
  components.push({
    name: `${item.name} ${item.version}`,
    licence: item.license ?? "see text",
    from: `https://crates.io/crates/${item.name}/${item.version}`,
    texts,
  });
}

const seen = new Set();
async function addPackage(name, from) {
  const manifest = run(process.execPath, [
    "-e",
    `const {createRequire}=require("node:module");const {dirname,join}=require("node:path");const {existsSync,realpathSync}=require("node:fs");
let folder=dirname(createRequire(${JSON.stringify(from)}).resolve(${JSON.stringify(name)}));
while(!existsSync(join(folder,"package.json"))||require(join(folder,"package.json")).name!==${JSON.stringify(name)})folder=dirname(folder);
process.stdout.write(realpathSync(join(folder,"package.json")))`,
  ]);
  if (seen.has(manifest)) return;
  seen.add(manifest);
  const { version, license, dependencies = {} } = JSON.parse(await readFile(manifest, "utf8"));
  let texts = await textsIn(dirname(manifest));
  // The dialog plugin only names its licence; its authors are those of the API package.
  if (texts.length === 0 && name === "@tauri-apps/plugin-dialog")
    texts = await textsIn(join(root, "node_modules", "@tauri-apps", "api"));
  if (texts.length === 0) throw new Error(`${name} has no licence text. Find it.`);
  components.push({
    name: `${name} ${version}`,
    licence: license,
    from: `https://www.npmjs.com/package/${name}/v/${version}`,
    texts,
  });
  for (const next of Object.keys(dependencies)) await addPackage(next, manifest);
}
const { dependencies } = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
for (const name of Object.keys(dependencies))
  await addPackage(name, join(root, "package.json"));

const fonts = join(root, "src", "assets", "fonts");
for (const [name, file] of [
  ["Caprasimo", "Caprasimo-OFL.txt"],
  ["Dela Gothic One", "DelaGothicOne-OFL.txt"],
  ["Figtree", "Figtree-OFL.txt"],
  ["Noto Sans TC", "NotoSansTC-OFL.txt"],
])
  components.push({
    name: `${name}, cut down to the characters Morflo shows`,
    licence: "OFL-1.1",
    from: "a typeface",
    texts: [tidy(await readFile(join(fonts, file), "utf8"))],
  });

const list = components.map(
  ({ name, licence, from }) => `${name}\n    ${licence}\n    ${from}`,
);
const listed = list.join("\n");
if (process.argv.includes("--check")) {
  if (!tidy(await readFile(output, "utf8")).includes(`\n${listed}\n`))
    throw new Error(
      "The licence texts are older than the lockfiles. Run pnpm generate:licenses.",
    );
  process.stdout.write(`Licence texts match: ${components.length} components.\n`);
  process.exit(0);
}

// The Rust compiler brings the notices of its own library.
const sysroot = run("rustc", ["--print", "sysroot"]).trim();
const entities = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " " };
const library = tidy(
  (await readFile(join(sysroot, "share", "doc", "rust", "COPYRIGHT-library.html"), "utf8"))
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gu, "")
    .replace(/<[^>]+>/gu, "")
    .replace(/&#(\d+);/gu, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&(\w+);/gu, (whole, name) => entities[name] ?? whole),
).replace(/\n{3,}/gu, "\n\n");

const byText = new Map();
for (const { name, texts } of components)
  for (const text of texts) byText.set(text, [...(byText.get(text) ?? []), name]);
const line = "=".repeat(78);
const document = `THIRD-PARTY SOFTWARE IN MORFLO FOR WINDOWS

Morflo itself is licensed under MIT OR Apache-2.0; its two licence files lie beside
this one. The components below are part of the app under their own terms. Where a
component offers a choice, Morflo uses it under any one of the licences it offers.

Components under MPL-2.0 are used unchanged. Their source is at the address given with
each of them. FFmpeg is not part of Morflo and is not delivered with it.

${line}
COMPONENTS
${line}

${listed}
The Rust Standard Library
    MIT OR Apache-2.0, with the notices at the end of this file
    https://github.com/rust-lang/rust

${line}
LICENCE TEXTS
${line}

${[...byText].map(([text, names]) => `For: ${[...new Set(names)].join(", ")}\n\n${text}`).join(`\n\n${line}\n\n`)}

${line}
THE RUST STANDARD LIBRARY
${line}

${library}
`;
await writeFile(output, document);
process.stdout.write(`${components.length} components, ${byText.size} licence texts.\n`);
