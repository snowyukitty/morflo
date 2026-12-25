/* global Image, document -- used inside the page */
// Renders the small pictures on the empty line from the drawings in the browser
// demo. Run it again after changing one: node scripts/render-journey-pictures.mjs
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";

import { chromium } from "@playwright/test";
import { createServer } from "vite";

const output = join(import.meta.dirname, "..", "src", "assets", "journeys");
const vite = await createServer({
  appType: "custom",
  logLevel: "error",
  server: { middlewareMode: true, ws: false },
});
const browser = await chromium.launch();
try {
  const { dogInJumper, goldfish, nightFerry, puddleJump, watermelon } =
    await vite.ssrLoadModule("/src/lib/demo-pictures.ts");
  const page = await browser.newPage();
  await mkdir(output, { recursive: true });
  for (const [name, drawing] of Object.entries({
    jpeg: dogInJumper(),
    webp: watermelon(),
    mp4: nightFerry(),
    gif: puddleJump(0.24),
    ico: goldfish(),
  })) {
    const encoded = await page.evaluate(async (svg) => {
      const picture = new Image();
      picture.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
      await picture.decode();
      const scale = 280 / Math.max(picture.naturalWidth, picture.naturalHeight);
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(picture.naturalWidth * scale);
      canvas.height = Math.round(picture.naturalHeight * scale);
      canvas.getContext("2d").drawImage(picture, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/webp", 0.82).split(",")[1];
    }, drawing.trim());
    const bytes = Buffer.from(encoded, "base64");
    await writeFile(join(output, `${name}.webp`), bytes);
    process.stdout.write(`${name}.webp ${bytes.length} bytes\n`);
  }
} finally {
  await browser.close();
  await vite.close();
}
