import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

import { expect, test, type Page } from "@playwright/test";

const screenshotRoot = resolve("screenshots", "languages");
const languages = ["en", "ja", "zh-Hant"] as const;
const states = [
  "demo=empty",
  "demo=empty&panel=diagnostics",
  "demo=engine-missing",
  "demo=engine-native",
  "demo=queue",
  "demo=queue&panel=label",
  "demo=gif&panel=label",
  "demo=queue&screen=all&selection=all",
  "demo=transparency",
  "demo=transparency&screen=all",
  "demo=cut",
  "demo=cut&screen=all",
  "demo=active",
  "demo=gif",
  "demo=error",
  "demo=video-unavailable",
  "demo=complete",
  "demo=partial&screen=all",
  "demo=recovery&screen=all",
  "demo=batch&screen=all",
];

interface Finding {
  text: string;
  problem: string;
}

/** Text that is cut off, leaves its control, or wraps past what a button can hold. */
async function misfits(page: Page): Promise<Finding[]> {
  return page.evaluate(() => {
    const findings: Finding[] = [];
    interface Finding {
      text: string;
      problem: string;
    }
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      const text = node.textContent?.trim() ?? "";
      if (!parent || text === "" || parent.closest(".sr-only, option, script, style")) continue;
      if (!parent.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true })) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const box = range.getBoundingClientRect();
      if (box.width === 0) continue;

      const control = parent.closest("button, select, summary");
      if (control) {
        const edge = control.getBoundingClientRect();
        const past = Math.max(
          edge.left - box.left,
          box.right - edge.right,
          edge.top - box.top,
          box.bottom - edge.bottom,
        );
        const shortened = parent.closest("[title]") !== null;
        if (past > 1 && !shortened) {
          findings.push({ text, problem: `leaves its control by ${Math.round(past)} px` });
        }
      }
      for (let above: HTMLElement | null = parent; above; above = above.parentElement) {
        const style = getComputedStyle(above);
        const edge = above.getBoundingClientRect();
        // A shortened name is fine when the whole name can still be read.
        if (style.textOverflow === "ellipsis" && above.closest("[title]")) break;
        if (/hidden|clip/u.test(style.overflowX) && box.right > edge.right + 1) {
          findings.push({ text, problem: `is cut off by ${above.className}` });
          break;
        }
        if (/hidden|clip/u.test(style.overflowY) && box.bottom > edge.bottom + 1) {
          findings.push({ text, problem: `is cut off below by ${above.className}` });
          break;
        }
        if (/auto|scroll/u.test(style.overflowY)) break;
      }
      const lines = new Set([...range.getClientRects()].map((rect) => Math.round(rect.top)));
      if (parent.closest(".primary-button, .secondary-button, .segmented") && lines.size > 2) {
        findings.push({ text, problem: `needs ${lines.size} lines` });
      }
    }
    for (const facts of document.querySelectorAll(".facts"))
      if (facts.scrollHeight > facts.clientHeight + 1)
        findings.push({ text: facts.textContent, problem: "needs a scrollbar" });
    if (document.documentElement.scrollWidth > window.innerWidth) {
      findings.push({ text: "the window", problem: "scrolls sideways" });
    }
    return findings;
  });
}

/** Words left in English on a page that should be in another language. */
async function untranslated(page: Page): Promise<string[]> {
  const spoken = await page.evaluate(() => {
    const found: string[] = [];
    for (const element of document.querySelectorAll("#root *")) {
      for (const name of ["aria-label", "title", "alt", "aria-valuetext", "placeholder"]) {
        const value = element.getAttribute(name);
        if (value) found.push(value);
      }
      if (element.matches("option[lang], code")) continue;
      for (const child of element.childNodes) {
        if (child.nodeType === Node.TEXT_NODE && child.textContent)
          found.push(child.textContent);
      }
    }
    return found;
  });
  // Names of things: files, formats, engines, units and keys.
  const names =
    /O'Reilly jumper|goldfish sticker|screenshot|Tokyo morning|launch-loop|damaged-scan|Product photo|poster|cover|hero|[Mm]orflo|\bmorf\b|FFmpeg|ffmpeg|ffprobe|JPEG|JPG|PNG|WebP|WEBP|AVIF|ICO|GIF|MP4|MOV|MKV|WebM|WEBM|AV1|BMP|TIFF|HEVC|HEIC|HDR|H\.264|Ctrl|Enter|\b(?:px|KB|MB|GB|fps|jpe?g|png|webp|mov|mp4|gif)\b|\b\d+p\b|\bv?\d[\d.]*\w?\b/gu;
  return [...new Set(spoken)].filter((text) =>
    /[A-Za-z]{2,}/u.test(text.replaceAll(names, "")),
  );
}

test.beforeAll(async () => {
  await mkdir(screenshotRoot, { recursive: true });
});

for (const language of languages) {
  for (const [width, height] of [
    [1240, 800],
    [780, 620],
  ] as const) {
    test(`${language} fits at ${width}x${height}`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width, height });
      const problems: Record<string, unknown> = {};
      for (const state of states) {
        await page.goto(
          `${process.env.MORFLO_E2E_BASE_URL ?? ""}/?${state}&theme=light&lang=${language}`,
        );
        await expect(page.locator("html")).toHaveAttribute("lang", language);
        await page.evaluate(() => document.fonts.ready);
        for (const summary of await page.locator(".care summary").all()) {
          await summary.click();
        }
        const limit = page.locator(".size-limit-toggle input:enabled");
        if (await limit.count()) await limit.check();
        await page.waitForTimeout(150);
        const found = [
          ...(await misfits(page)),
          ...(language === "en" ? [] : await untranslated(page)),
        ];
        if (found.length > 0) problems[state] = found;
        await page.screenshot({
          path: resolve(
            screenshotRoot,
            `${language}-${width}-${state.replaceAll(/demo=|&|=/gu, "-")}.png`,
          ),
        });
      }
      await page.getByRole("banner").getByRole("button").last().click();
      const found = await misfits(page);
      if (found.length > 0) problems.settings = found;
      expect(problems).toEqual({});
    });
  }
}
