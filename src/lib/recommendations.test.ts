import { describe, expect, test } from "vitest";

import { demoCapabilities, missingDemoCapabilities, nativeDemoCapabilities } from "./demo";
import { imageOutcomeSettings, recommendedImageOutput } from "./recommendations";
import { filledWith, isSeeThrough } from "./transparency";
import type { ImageSettings } from "../types";

const settings: ImageSettings = {
  outputFormat: "jpeg",
  quality: "best",
  resizeMode: "cover",
  width: 100,
  height: 100,
  background: "#FFFFFF",
  metadata: "preserve",
  animation: "ask",
  incomplete: "ask",
};

const photo = { extension: "jpg", hasAlpha: false, width: 4032, height: 3024 };
const alpha = { extension: "png", hasAlpha: true, width: 640, height: 420 };

// Reading WebP is common; writing it is not something to assume.
const withoutWebp = {
  ...nativeDemoCapabilities,
  outputs: nativeDemoCapabilities.outputs.filter((output) => output.format !== "webp"),
};

describe("capability-aware image recommendations", () => {
  test("keeps verified media-engine recommendations", () => {
    expect(recommendedImageOutput(alpha, demoCapabilities)).toBe("png");
    expect(recommendedImageOutput(photo, demoCapabilities)).toBe("webp");
    expect(
      recommendedImageOutput({ extension: ".WEBP", hasAlpha: true }, demoCapabilities),
    ).toBe("png");
  });

  test("offers working defaults on a computer without FFmpeg", () => {
    expect(recommendedImageOutput(photo, nativeDemoCapabilities)).toBe("webp");
    expect(recommendedImageOutput(photo, withoutWebp)).toBe("jpeg");
    expect(recommendedImageOutput({ extension: "tiff", hasAlpha: true }, withoutWebp)).toBe(
      "png",
    );
    expect(recommendedImageOutput({ extension: "avif", hasAlpha: false }, withoutWebp)).toBe(
      "jpeg",
    );
  });

  test("keeps only real transparency, and trusts the channel when nobody could look", () => {
    const png = (transparent?: boolean) =>
      recommendedImageOutput(
        { extension: "png", hasAlpha: true, transparent },
        demoCapabilities,
      );
    expect(png(true)).toBe("png");
    expect(png(false)).toBe("jpeg");
    expect(png()).toBe("png");
    expect(
      recommendedImageOutput({ extension: "png", hasAlpha: false }, demoCapabilities),
    ).toBe("jpeg");
  });

  test("does not invent support when no suitable output is available", () => {
    expect(recommendedImageOutput(photo, missingDemoCapabilities)).toBeUndefined();
    expect(
      recommendedImageOutput(alpha, {
        ...nativeDemoCapabilities,
        outputs: [{ format: "jpeg", available: true }],
      }),
    ).toBeUndefined();
    expect(
      recommendedImageOutput(
        { extension: "tiff", hasAlpha: true },
        { ...nativeDemoCapabilities, outputs: [{ format: "jpeg", available: true }] },
      ),
    ).toBeUndefined();
  });
});

describe("image outcomes", () => {
  test("fits a sharing photo without crop and preserves explicit safety choices", () => {
    const result = imageOutcomeSettings("share", photo, settings, nativeDemoCapabilities);
    expect(result).toMatchObject({
      outputFormat: "jpeg",
      quality: "balanced",
      resizeMode: "contain",
      width: 1920,
      height: 1920,
      metadata: "preserve",
      animation: "ask",
      incomplete: "ask",
      background: "#FFFFFF",
    });
    expect(settings.resizeMode).toBe("cover");
  });

  test("never enlarges a small image or guesses unknown dimensions", () => {
    expect(
      imageOutcomeSettings("share", alpha, settings, nativeDemoCapabilities),
    ).toMatchObject({ resizeMode: "original", width: undefined, height: undefined });
    expect(
      imageOutcomeSettings("share", { extension: "jpg" }, settings, nativeDemoCapabilities)
        ?.resizeMode,
    ).toBe("original");
  });

  test("compresses opaque images as JPEG and protects alpha in the same batch", () => {
    expect(
      imageOutcomeSettings("smaller", photo, settings, nativeDemoCapabilities),
    ).toMatchObject({ outputFormat: "jpeg", quality: "smaller", resizeMode: "original" });
    expect(imageOutcomeSettings("smaller", alpha, settings, withoutWebp)?.outputFormat).toBe(
      "png",
    );
    expect(
      imageOutcomeSettings("smaller", alpha, settings, nativeDemoCapabilities)?.outputFormat,
    ).toBe("webp");
    expect(
      imageOutcomeSettings("smaller", alpha, settings, demoCapabilities)?.outputFormat,
    ).toBe("webp");
  });

  test("applies transparency only where present and requires a proven encoder", () => {
    expect(
      imageOutcomeSettings("transparent", alpha, settings, nativeDemoCapabilities)
        ?.outputFormat,
    ).toBe("png");
    expect(
      imageOutcomeSettings("transparent", photo, settings, nativeDemoCapabilities),
    ).toBeUndefined();
    expect(
      imageOutcomeSettings("share", photo, settings, missingDemoCapabilities),
    ).toBeUndefined();
  });
});

test("a picture nobody could look at is treated as see-through", () => {
  const unknown = { extension: "png", hasAlpha: undefined };
  expect(isSeeThrough(unknown)).toBe(true);
  expect(recommendedImageOutput(unknown, demoCapabilities)).toBe("png");
  expect(filledWith(unknown, { outputFormat: "jpeg", background: "#fff" })).toBe("#fff");
  expect(isSeeThrough({ hasAlpha: false })).toBe(false);
});
