import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

import { expect, test, type Browser, type Page } from "@playwright/test";
import axe from "axe-core";

const screenshotRoot = resolve("screenshots", "release");

function appUrl(query: string): string {
  const baseUrl = process.env.MORFLO_E2E_BASE_URL;
  if (!baseUrl) throw new Error("MORFLO_E2E_BASE_URL is not set by global setup");
  return `${baseUrl}/?${query}`;
}

async function settle(page: Page, query: string): Promise<void> {
  await page.goto(appUrl(query));
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  const expectedTheme = new URLSearchParams(query).get("theme");
  if (expectedTheme) {
    await expect(page.locator("html")).toHaveAttribute("data-theme", expectedTheme);
  }
  await expect(page.locator("#root")).toBeVisible();
  await page.waitForTimeout(260);
}

const openLabel = async (page: Page, name = "Change…") => {
  await page.getByRole("button", { name, exact: true }).click();
  return page.getByRole("dialog", { name: "Your own way" });
};

test.beforeAll(async () => {
  await mkdir(screenshotRoot, { recursive: true });
});

const productStates = [
  { name: "empty-light-1440x900", query: "demo=empty&theme=light", width: 1440, height: 900 },
  { name: "queue-light-1440x900", query: "demo=queue&theme=light", width: 1440, height: 900 },
  { name: "active-1280x800", query: "demo=active&theme=light", width: 1280, height: 800 },
  { name: "video-to-gif-1280x800", query: "demo=gif&theme=light", width: 1280, height: 800 },
  {
    name: "video-to-gif-dark-1280x800",
    query: "demo=gif&theme=dark",
    width: 1280,
    height: 800,
  },
  {
    name: "video-to-gif-narrow-780x620",
    query: "demo=gif&theme=light",
    width: 780,
    height: 620,
  },
  {
    name: "completed-1440x900",
    query: "demo=complete&theme=light",
    width: 1440,
    height: 900,
  },
  {
    name: "partial-completion-1280x800",
    query: "demo=partial&screen=all&theme=light",
    width: 1280,
    height: 800,
  },
  {
    name: "completed-dark-1280x800",
    query: "demo=complete&theme=dark",
    width: 1280,
    height: 800,
  },
  { name: "error-1280x800", query: "demo=error&theme=light", width: 1280, height: 800 },
  { name: "queue-dark-1440x900", query: "demo=queue&theme=dark", width: 1440, height: 900 },
  {
    name: "engine-diagnostics-ready-1280x800",
    query: "demo=queue&panel=diagnostics&theme=light",
    width: 1280,
    height: 800,
  },
  {
    name: "engine-diagnostics-missing-dark-1280x800",
    query: "demo=engine-missing&panel=diagnostics&theme=dark",
    width: 1280,
    height: 800,
  },
  {
    name: "engine-built-in-1280x800",
    query: "demo=engine-native&theme=light",
    width: 1280,
    height: 800,
  },
  {
    name: "engine-diagnostics-built-in-1280x800",
    query: "demo=engine-native&panel=diagnostics&theme=light",
    width: 1280,
    height: 800,
  },
  { name: "narrow-780x620", query: "demo=queue&theme=light", width: 780, height: 620 },
  {
    name: "completed-narrow-780x620",
    query: "demo=complete&theme=light",
    width: 780,
    height: 620,
  },
] as const;

for (const state of productStates) {
  test(`captures ${state.name}`, async ({ page }) => {
    await page.setViewportSize({ width: state.width, height: state.height });
    await settle(page, state.query);
    await page.screenshot({ path: resolve(screenshotRoot, `${state.name}.png`) });
  });
}

async function captureScale(browser: Browser, scale: number, name: string): Promise<void> {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: scale,
    colorScheme: "light",
    reducedMotion: "reduce",
  });
  try {
    const page = await context.newPage();
    await settle(page, "demo=queue&theme=light");
    await page.screenshot({ path: resolve(screenshotRoot, name) });
  } finally {
    await context.close();
  }
}

test("captures scaling evidence", async ({ browser }) => {
  await captureScale(browser, 1, "queue-scale-100.png");
  await captureScale(browser, 1.25, "queue-scale-125.png");
  await captureScale(browser, 1.5, "queue-scale-150.png");
});

test("has no serious browser accessibility violations", async ({ page }) => {
  for (const query of [
    "demo=empty&theme=light",
    "demo=queue&theme=light",
    "demo=queue&theme=dark",
    "demo=queue&panel=label&theme=dark",
    "demo=recovery&screen=all&theme=light",
    "demo=recovery&screen=all&theme=dark",
    "demo=gif&theme=dark",
    "demo=error&theme=light",
    "demo=complete&theme=dark",
    "demo=engine-missing&panel=diagnostics&theme=dark",
  ]) {
    await page.setViewportSize({ width: 1280, height: 800 });
    await settle(page, query);
    await page.addScriptTag({ content: axe.source });
    const violations = await page.evaluate(async () => {
      const axeApi = (
        window as typeof window & {
          axe: { run: () => Promise<{ violations: { impact: string | null; id: string }[] }> };
        }
      ).axe;
      const result = await axeApi.run();
      return result.violations.filter(
        (violation) => violation.impact === "critical" || violation.impact === "serious",
      );
    });
    expect(violations, query).toEqual([]);
  }
});

test("presents measured individual and batch outcomes", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await settle(page, "demo=complete&theme=light");
  await expect(page.getByRole("region", { name: "Saved" })).toContainText("61% lighter");

  await settle(page, "demo=partial&screen=all&theme=light");
  await expect(page.locator(".ledger-total")).toContainText("1 of 2 saved");
  await expect(page.getByRole("button", { name: "Needs attention 1" })).toBeVisible();
});

test("offers image outcomes without an external engine at desktop and minimum sizes", async ({
  page,
}) => {
  for (const theme of ["light", "dark"]) {
    for (const width of [1280, 780]) {
      await page.setViewportSize({ width, height: width === 780 ? 620 : 800 });
      await settle(page, `demo=engine-native&theme=${theme}`);
      await page.getByRole("radio", { name: /^Keep full size/ }).click();
      const webp = page.getByRole("button", { name: "WebP. Smaller web image" });
      await openLabel(page);
      await expect(webp).toHaveAttribute("aria-pressed", "true");
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "Inspect O'Reilly jumper.jpg" }).click();
      await openLabel(page);
      await expect(webp).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByRole("button", { name: /^AVIF/ })).toBeDisabled();
      await page.keyboard.press("Escape");
      const share = page.getByRole("radio", { name: /^Easy to share/ });
      await share.focus();
      await page.keyboard.press("Enter");
      await expect(share).toHaveAttribute("aria-checked", "true");
      await openLabel(page);
      await expect(page.getByLabel("Resize mode")).toHaveValue("contain");
      await expect(page.getByLabel(/^Width/)).toHaveValue("1920");
      await page.keyboard.press("Escape");
      await page.screenshot({
        path: resolve(screenshotRoot, `image-sharing-${theme}-${width}.png`),
      });
    }
  }
});

test("compares the original and the result with a pointer or the keyboard", async ({
  page,
}) => {
  await page.setViewportSize({ width: 780, height: 620 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await settle(page, "demo=queue&theme=light");
  await page.getByRole("radio", { name: /^Easy to share/ }).click();
  const slider = page.getByRole("slider", { name: "Compare original and result" });
  await expect(slider).toHaveAttribute("aria-valuetext", "50% original, 50% result");

  // The cloth hugs a 3:4 picture, so the peg never crosses empty space.
  const cloth = await page.locator(".big-cloth").boundingBox();
  if (!cloth) throw new Error("The comparison was not measurable.");
  const [width, height] = [cloth.width - 24, cloth.height - 24];
  expect(width / height).toBeCloseTo(0.75, 1);

  const plumb = page.locator(".plumb i");
  const box = await slider.boundingBox();
  if (!box) throw new Error("The slider was not measurable.");
  await slider.click({ position: { x: 8 + width * 0.25, y: box.height / 2 } });
  const line = await plumb.boundingBox();
  if (!line) throw new Error("The peg was not measurable.");
  expect(Math.abs(line.x + line.width / 2 - (cloth.x + 12 + width * 0.25))).toBeLessThan(3);

  // The checks of the untouched original end where the peg hangs, and the flat
  // colour behind the JPEG begins there.
  for (const percent of [25, 75]) {
    await slider.fill(String(percent));
    const screenshot = `data:image/png;base64,${(await page.screenshot()).toString("base64")}`;
    const seam = cloth.x + 12 + (width * percent) / 100;
    const shades = await page.evaluate(
      async ({ source, seam, top, tall }) => {
        const image = new Image();
        image.src = source;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext("2d");
        context?.drawImage(image, 0, 0);
        return [-5, 5].map((step) => {
          let checked = 0;
          for (let y = 0; y < tall; y += 1) {
            const { data } = context?.getImageData(Math.round(seam + step), top + y, 1, 1) ?? {
              data: [],
            };
            const colour = Array.from(data).slice(0, 3).join();
            if (colour === "191,226,248" || colour === "234,246,254") checked += 1;
          }
          return checked;
        });
      },
      { source: screenshot, seam, top: Math.round(cloth.y + 14), tall: Math.floor(height) },
    );
    expect(shades[0], `original at ${percent}%`).toBeGreaterThan(20);
    expect(shades[1], `result at ${percent}%`).toBe(0);
  }

  await slider.press("End");
  await expect(slider).toHaveAttribute("aria-valuetext", "100% original, 0% result");
  await expect(page.locator(".side.is-right")).toBeHidden();

  const facts = page.getByRole("region", { name: "Result" });
  await facts.getByRole("button", { name: "Check the lint" }).click();
  await expect(page.locator(".side.is-right")).toHaveText("Lint");
  await facts.getByRole("button", { name: "Up close" }).click();
  await expect(facts).toContainText("pixel for pixel");
});

test("keeps queue rows in reach in a narrow, tall window", async ({ page }) => {
  for (const [width, height] of [
    [960, 1200],
    [1080, 1920],
    [780, 620],
  ] as const) {
    await page.setViewportSize({ width, height });
    await settle(page, "demo=queue&screen=all&theme=light");
    const list = await page.locator(".file-list").boundingBox();
    expect(list?.height ?? 0, `${width}x${height}`).toBeGreaterThan(214);
    await page.getByRole("checkbox", { name: "Select O'Reilly jumper.jpg" }).click();
  }
});

test("keeps the GIF choices clear of the film in a low window", async ({ page }) => {
  for (const [width, height] of [
    [780, 620],
    [1000, 700],
    [1200, 750],
    [1920, 770],
  ] as const) {
    await page.setViewportSize({ width, height });
    await settle(page, "demo=gif&theme=light");
    const film = await page.locator(".moment-frame").first().boundingBox();
    const choices = await page.locator(".moment-choices").boundingBox();
    if (!film || !choices) throw new Error("The GIF band was not measurable.");
    expect(choices.y).toBeGreaterThanOrEqual(film.y + film.height);
    expect(choices.y + choices.height).toBeLessThanOrEqual(height);
  }
});

test("keeps the GIF range direct, constrained, and keyboard ordered", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await settle(page, "demo=gif&theme=light");
  const start = page.getByRole("slider", { name: "GIF start time" });
  const end = page.getByRole("slider", { name: "GIF end time" });
  await expect(start).toHaveAttribute("max", "5.5");
  await expect(end).toHaveAttribute("min", "0.5");

  const strip = page.locator(".moment-strip");
  const bounds = await strip.boundingBox();
  if (!bounds) throw new Error("The GIF moment strip was not measurable.");
  await strip.click({ position: { x: bounds.width * 0.75, y: bounds.height / 2 } });
  await expect(end).toHaveValue("9.3");
  await expect(page.getByText("9.3 sec selected")).toBeVisible();

  await start.focus();
  await page.keyboard.press("Tab");
  await expect(end).toBeFocused();
});

test("keeps the completed-output action reachable at the minimum window size", async ({
  page,
}) => {
  await page.setViewportSize({ width: 780, height: 620 });
  await settle(page, "demo=complete&theme=light");
  const reveal = page.getByRole("button", { name: /^Reveal output for/ });
  await reveal.scrollIntoViewIfNeeded();
  await expect(reveal).toBeVisible();
  await expect(reveal).toBeEnabled();
});

test("remains operable at 200 percent text zoom", async ({ page }) => {
  await page.setViewportSize({ width: 780, height: 620 });
  await settle(page, "demo=queue&theme=light");
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  await expect(page.getByRole("button", { name: /^Save 3 files/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /add files/i })).toBeVisible();
});

test("ledger keeps facts and recovery actions reachable across window sizes", async ({
  page,
}) => {
  for (const width of [1280, 960, 780]) {
    for (const theme of ["light", "dark"]) {
      await page.setViewportSize({
        width,
        height: width === 1280 ? 800 : width === 960 ? 640 : 620,
      });
      await settle(page, `demo=partial&screen=all&theme=${theme}`);
      await expect(page.locator(".ledger-total")).toContainText("1 of 2 saved");
      await expect(page.getByRole("button", { name: /^Reveal output for/ })).toBeVisible();
      const retry = page.getByRole("button", { name: /^Retry / });
      await retry.scrollIntoViewIfNeeded();
      await retry.focus();
      await page.keyboard.press("Enter");
      await expect(page.locator(".file-row.status-ready")).toHaveCount(1);
      expect(
        await page
          .locator(".file-list")
          .evaluate((node) => node.scrollWidth <= node.clientWidth + 1),
      ).toBe(true);
    }
  }
});

test("unavailable video offers setup and preserves a recoverable source", async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 });
  await settle(page, "demo=video-unavailable&theme=light");
  await expect(page.getByRole("alert")).toContainText("This file needs FFmpeg");
  await expect(page.getByRole("alert")).toContainText("Nothing was saved");
  await page.getByRole("button", { name: "How to add FFmpeg" }).click();
  await expect(page.getByRole("dialog", { name: "Conversion engine" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "How to add FFmpeg" })).toBeFocused();
});

test("twenty-file ledger retains keyboard selection and all queue actions", async ({
  page,
}) => {
  await page.setViewportSize({ width: 960, height: 640 });
  await settle(page, "demo=batch&screen=all&theme=dark");
  await expect(page.locator(".file-row")).toHaveCount(20);
  const last = page.locator(".file-row").last().getByRole("checkbox");
  await last.focus();
  await page.keyboard.press("Space");
  await expect(last).toBeChecked();
  await expect(page.getByRole("button", { name: /^Save 20 files/ })).toBeVisible();
  await page.screenshot({ path: resolve(screenshotRoot, "ledger-20-dark-960.png") });
});

test("filtered batch recovery keeps successful receipts and prepares only unfinished files", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await settle(page, "demo=recovery&screen=all&theme=light&selection=all");
  const total = (await page.locator(".ledger-total").textContent()) ?? "";
  const attention = page.getByRole("button", { name: "Needs attention 2", exact: true });
  await attention.focus();
  await page.keyboard.press("Enter");
  await expect(attention).toHaveAttribute("aria-pressed", "true");
  await expect(attention).toBeFocused();
  await expect(page.locator(".file-row")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Change settings of 2" })).toBeVisible();
  await expect(page.locator(".ledger-total")).toHaveText(total);
  await page.getByRole("button", { name: "Prepare 2 retries", exact: true }).click();
  await expect(page.getByRole("button", { name: "All files 4", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator(".file-row.status-ready")).toHaveCount(3);
  await expect(page.locator(".file-row.status-succeeded")).toHaveCount(1);
  await expect(page.locator(".file-row.is-selected")).toHaveCount(2);
  await expect(page.locator(".file-row.is-selected .file-row-main").first()).toBeFocused();
  await page.getByRole("button", { name: "Easy to share", exact: true }).click();
  for (const row of await page.locator(".file-row.is-selected").all()) {
    await expect(row).toContainText(/JPEG(?: · Not measured|, not see-through)/);
  }
  await expect(page.locator('[data-file-id="canceled-image"] .file-reason')).toHaveAttribute(
    "title",
    /Fit within 1920 × 1920/,
  );
  const untouched = page
    .locator(".file-row")
    .filter({ has: page.getByRole("checkbox", { name: "Select O'Reilly jumper.jpg" }) });
  await expect(untouched.locator(".file-reason")).toHaveAttribute("title", /4032 × 3024/);
  await expect(page.locator(".ledger-total")).toHaveText(total);
  // Filtering never narrows the explicitly queue-wide Save action.
  await page.getByRole("button", { name: "Saved 1", exact: true }).click();
  await expect(page.locator(".file-row")).toHaveCount(1);
  await page.getByRole("button", { name: /^Save 3 files/ }).click();
  await expect(page.getByRole("button", { name: /^Cancel all/ })).toBeVisible();
  await expect(page.locator(".file-row.status-succeeded")).toHaveCount(1);
});

test("empty filters, keyboard removal and recovery stay usable at minimum size", async ({
  page,
}) => {
  await page.setViewportSize({ width: 780, height: 620 });
  await settle(page, "demo=recovery&screen=all&theme=dark&selection=all");
  await page.getByRole("button", { name: "Needs attention 2", exact: true }).click();
  await page.keyboard.press("Delete");
  await expect(
    page.getByRole("button", { name: "Needs attention 0", exact: true }),
  ).toBeFocused();
  await expect(page.getByText("No files need attention", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save 1 file", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Show all files", exact: true }).click();
  await expect(page.locator(".file-row")).toHaveCount(2);
  await expect(page.locator(".file-row.status-succeeded")).toHaveCount(1);
  await expect(page.locator(".file-row.status-ready")).toHaveCount(1);
  expect(
    await page
      .locator(".file-list")
      .evaluate((node) => node.scrollWidth <= node.clientWidth + 1),
  ).toBe(true);
  await page.screenshot({ path: resolve(screenshotRoot, "recovery-minimum-dark.png") });
});

test("size limits remain usable at desktop and minimum window sizes", async ({ page }) => {
  for (const [width, height, theme] of [
    [1280, 800, "light"],
    [780, 620, "dark"],
  ] as const) {
    await page.setViewportSize({ width, height });
    await settle(page, `demo=engine-native&theme=${theme}`);
    await page
      .getByRole("button", { name: "Inspect O'Reilly jumper.jpg", exact: true })
      .click();
    const label = await openLabel(page);
    await page.getByRole("checkbox", { name: "Limit output file size" }).check();
    await label.getByLabel("Output size unit").selectOption("KB");
    await label.getByLabel("Maximum output size", { exact: true }).fill("250");
    await expect(label.getByLabel("Maximum output size", { exact: true })).toHaveValue("250");
    await label.getByLabel("Maximum output size", { exact: true }).scrollIntoViewIfNeeded();
    await expect(label.getByLabel("Output size unit")).toBeInViewport();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await page.screenshot({
      path: resolve(screenshotRoot, `size-limit-${width}-${theme}.png`),
    });
    await page.addScriptTag({ content: axe.source });
    const violations = await page.evaluate(async () => {
      const axeApi = (window as typeof window & { axe: typeof axe }).axe;
      return (
        await axeApi.run(document, {
          runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
        })
      ).violations;
    });
    expect(violations).toEqual([]);
  }
});
