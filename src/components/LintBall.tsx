import { useEffect, useRef } from "react";

import { copy } from "../i18n";
import type { Yard } from "../yard/layout";
import { ballRadius, drawBall, lintAmount, type Lint } from "../yard/lint";
import { scene } from "../yard/scene";
import { Phrase } from "./Phrase";

const WIDTH = 160;
const HEIGHT = 150;

/** What the wash took out, rolled up on the ledge. More was lost, more lint. */
export function LintBall({
  lint,
  fewerPixels,
  yard,
  onOpen,
}: {
  lint: Lint;
  /** Lint is measured at the size of the screen, so a loss of pixels is said. */
  fewerPixels: boolean;
  yard: Yard;
  onOpen: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const label = useRef<HTMLSpanElement>(null);
  const radius = ballRadius(lint);
  const amount = copy.yard.lintAmount[lintAmount(lint)];
  useEffect(() => {
    scene.aim("lint", radius, 6);
    const context = canvas.current?.getContext("2d");
    let last = -1;
    return scene.paint(() => {
      const size = Math.max(6, scene.at("lint"));
      if (!context || size === last) return false;
      last = size;
      const x = 6 + size * 1.3;
      context.setTransform(2, 0, 0, 2, 0, 0);
      context.clearRect(0, 0, WIDTH, HEIGHT);
      context.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(
        "--shadow",
      );
      context.beginPath();
      context.ellipse(x + size * 0.45, 146, size * 1.15, Math.max(4, size * 0.14), 0, 0, 7);
      context.fill();
      drawBall(context, lint, x, 148, size);
      if (label.current) label.current.style.left = `${x + size * 1.28 + 14}px`;
      return false;
    });
  }, [lint, radius]);
  return (
    <button
      type="button"
      className="lint-ball"
      style={{ left: yard.tight ? 26 : 92, top: yard.bandTop - HEIGHT }}
      onClick={onOpen}
    >
      <canvas ref={canvas} width={WIDTH * 2} height={HEIGHT * 2} aria-hidden="true" />
      <span ref={label}>
        <Phrase>{fewerPixels ? copy.yard.fewerPixels(amount) : amount}</Phrase>
      </span>
    </button>
  );
}
