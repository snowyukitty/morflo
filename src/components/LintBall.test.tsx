import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { yardFor } from "../yard/layout";
import { measureLint } from "../yard/lint";
import { LintBall } from "./LintBall";

const flat = new Uint8ClampedArray(16 * 16 * 4).fill(120);
const lint = measureLint(flat, flat, 16, 16);

describe("LintBall", () => {
  it.each([
    [false, "Hardly any lint"],
    [true, "Hardly any lint, and fewer pixels"],
  ])("says so when the result has fewer pixels: %s", (fewerPixels, name) => {
    render(
      <LintBall
        lint={lint}
        fewerPixels={fewerPixels}
        yard={yardFor(1200, 750)}
        onOpen={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name })).toBeInTheDocument();
  });
});
