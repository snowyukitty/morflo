import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

import { copy } from "../i18n";
import { isSeeThrough } from "../lib/transparency";
import type { MediaFile } from "../types";
import { Bird, Peg } from "../yard/drawings";
import { HEM, type ClothSize, type Yard } from "../yard/layout";
import { drawLint, type Lint } from "../yard/lint";
import { scene } from "../yard/scene";
import { nippedCorners, nippedShape, tornCorners, tornShape } from "../yard/torn";

export type View = "whole" | "close" | "lint";

/** What is on the cloth. Only decoded, finished pictures get this far. */
export interface ClothPicture {
  before?: HTMLImageElement | undefined;
  after?: HTMLImageElement | undefined;
  /** Whether both show the same part of the picture, so one can cover the other. */
  aligned: boolean;
  lint?: Lint | undefined;
}

const MARGIN = 30;

export function BigCloth({
  file,
  yard,
  size,
  picture,
  view,
  split,
  onSplit,
  comparable,
  lighter,
  clip,
  torn,
  nipped,
}: {
  file: MediaFile;
  yard: Yard;
  size: ClothSize;
  picture: ClothPicture;
  view: View;
  /** How much of the original is showing, from 0 to 100. */
  split: number;
  onSplit: (split: number) => void;
  comparable: boolean;
  /** The bird sits on the line only when the result is lighter. */
  lighter: boolean;
  /** A few seconds of the chosen moment, playing on the cloth. */
  clip?: string | undefined;
  /** The file is damaged: its cloth is ripped, not blank. */
  torn: boolean;
  /** Part of the picture is missing: a corner of the cloth is gone. */
  nipped: boolean;
}) {
  const { stage, shadow, bird } = useSwinging(yard, size);
  const canvas = useDrawing({ file, size, picture, view, split, comparable, torn, nipped });

  const inLint = view === "lint" && picture.lint !== undefined;
  const left = inLint ? copy.yard.result : copy.yard.original;
  const right = inLint ? copy.yard.lint : copy.yard.result;
  const label = !comparable
    ? copy.accessibility.imagePreview(file.name)
    : `${copy.outcome.beforeAlt(file.name)}. ${copy.outcome.afterAlt(file.name)}`;
  return (
    <>
      <div ref={shadow} className="cloth-shadow">
        <div
          style={torn || nipped ? { clipPath: torn ? tornShape : nippedShape } : undefined}
        />
      </div>
      <div
        ref={stage}
        className={`big-cloth${comparable ? "" : " is-single"}${nipped ? " is-nipped" : ""}`}
        style={{ width: size.width, height: size.height }}
      >
        <canvas
          ref={canvas}
          role="img"
          aria-label={label}
          style={{
            left: -MARGIN,
            width: size.width + MARGIN * 2,
            height: size.height + MARGIN,
          }}
        />
        {clip ? (
          <video
            src={clip}
            controls
            autoPlay
            muted
            loop
            aria-label={copy.accessibility.selectedPreview}
            style={{
              left: HEM,
              top: HEM,
              width: size.picture.width,
              height: size.picture.height,
            }}
          />
        ) : null}
        {comparable && picture.aligned ? (
          <>
            <span className="side is-left" hidden={split < 24} aria-hidden="true">
              {left}
            </span>
            <span className="side is-right" hidden={split > 76} aria-hidden="true">
              {right}
            </span>
            <input
              type="range"
              min={0}
              max={100}
              value={split}
              aria-label={copy.outcome.compare}
              aria-valuetext={copy.outcome.compareValue(split)}
              onChange={(event) => onSplit(Number(event.currentTarget.value))}
              style={{ left: HEM - 8, width: size.picture.width + 16 }}
            />
            <div
              className="plumb"
              style={{ left: HEM + (split / 100) * size.picture.width }}
              aria-hidden="true"
            >
              <i style={{ height: size.height - 26 }} />
              <Peg tone="hot" />
            </div>
          </>
        ) : null}
        {comparable && !picture.aligned ? (
          <>
            <span className="side is-left" aria-hidden="true">
              {copy.yard.original}
            </span>
            <span className="side is-right" aria-hidden="true">
              {copy.yard.result}
            </span>
          </>
        ) : null}
        <span className="pegs" style={{ left: size.width * 0.08 - 10 }}>
          <Peg />
        </span>
        <span className="pegs" style={{ left: size.width * 0.92 - 10 }}>
          <Peg />
        </span>
      </div>
      <div ref={bird} className={`bird${lighter ? "" : " is-away"}`} aria-hidden="true">
        <Bird />
      </div>
    </>
  );
}

function useSwinging(yard: Yard, size: ClothSize) {
  const stage = useRef<HTMLDivElement>(null);
  const shadow = useRef<HTMLDivElement>(null);
  const bird = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const draw = (seconds: number) => {
      const x = size.left + scene.at("stage-x");
      const dip = scene.at("stage-dip");
      // It may drop in from above, but the pegs never let it fall far below the rope.
      const y = yard.ropeY + dip + Math.min(10, scene.at("stage-y")) - 5;
      const turn = Math.max(-3, Math.min(3, scene.speed("stage-x") * -0.12));
      if (stage.current)
        stage.current.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) rotate(${turn.toFixed(2)}deg)`;
      if (shadow.current) {
        const lean = scene.breeze * Math.sin(seconds * 7.8) * 1.6;
        shadow.current.style.cssText = `width:${size.width}px;height:${size.height}px;transform:translate(${(x + 36).toFixed(2)}px, ${(y + 27).toFixed(2)}px) rotate(${(turn * 1.3).toFixed(2)}deg) skewX(${lean.toFixed(2)}deg)`;
      }
      if (bird.current) {
        bird.current.style.left = `${(x + size.width * 0.74).toFixed(1)}px`;
        bird.current.style.top = `${(yard.ropeY + dip - 40).toFixed(1)}px`;
      }
      return false;
    };
    draw(scene.seconds);
    return scene.paint(draw);
  }, [yard, size]);
  return { stage, shadow, bird };
}

interface Drawing {
  file: MediaFile;
  size: ClothSize;
  picture: ClothPicture;
  view: View;
  split: number;
  comparable: boolean;
  torn: boolean;
  nipped: boolean;
}

function useDrawing(drawing: Drawing): RefObject<HTMLCanvasElement | null> {
  const canvas = useRef<HTMLCanvasElement>(null);
  const flat = useRef<HTMLCanvasElement>(null);
  const fluff = useRef<{ lint: Lint; width: number; art: HTMLCanvasElement }>(null);
  const { file, size, picture, view, split, comparable, torn, nipped } = drawing;

  const seeThrough = isSeeThrough(file);

  useEffect(() => {
    const target = canvas.current;
    const surface = target?.getContext("2d");
    const cloth = (flat.current ??= document.createElement("canvas"));
    const context = cloth.getContext("2d");
    if (!target || !surface || !context) return;
    const scale = Math.min(2, window.devicePixelRatio || 1);
    const pixels = (value: number) => Math.round(value * scale);
    target.width = pixels(size.width + MARGIN * 2);
    target.height = pixels(size.height + MARGIN);
    cloth.width = pixels(size.width);
    cloth.height = pixels(size.height);
    const width = pixels(size.picture.width);
    const height = pixels(size.picture.height);

    context.imageSmoothingQuality = "high";
    context.save();
    const corners = torn ? tornCorners : nipped ? nippedCorners : undefined;
    if (corners) {
      context.beginPath();
      for (const [x, y] of corners) context.lineTo(x * cloth.width, y * cloth.height);
      context.closePath();
      context.clip();
    }
    context.fillStyle = "#fffaf0";
    context.fillRect(0, 0, cloth.width, cloth.height);
    if (torn) {
      context.fillStyle = "#f2c9a8";
      context.fillRect(pixels(HEM), pixels(HEM), width, height);
    }
    context.save();
    context.translate(pixels(HEM), pixels(HEM));
    context.beginPath();
    context.rect(0, 0, width, height);
    context.clip();
    const { before, after, aligned, lint } = picture;
    const paint = (image: HTMLImageElement, x = 0, across = width) => {
      if (seeThrough) checks(context, x, across, height, scale);
      if (view === "close") {
        // Shown at its own size: one saved pixel for one pixel on screen.
        const w = Math.min(image.naturalWidth, across);
        const h = Math.min(image.naturalHeight, height);
        const sx = (image.naturalWidth - w) / 2;
        const sy = (image.naturalHeight - h) / 2;
        const fill = Math.max(across / w, height / h);
        const [dw, dh] = [w * fill, h * fill];
        context.drawImage(
          image,
          sx,
          sy,
          w,
          h,
          x + (across - dw) / 2,
          (height - dh) / 2,
          dw,
          dh,
        );
        return;
      }
      const fit = Math.min(across / image.naturalWidth, height / image.naturalHeight);
      const [dw, dh] = [image.naturalWidth * fit, image.naturalHeight * fit];
      // Rounding the frame may leave a hair of linen; stretch over it.
      const fills = Math.abs(dw - across) < 6 && Math.abs(dh - height) < 6;
      if (fills) context.drawImage(image, x, 0, across, height);
      else context.drawImage(image, x + (across - dw) / 2, (height - dh) / 2, dw, dh);
    };
    if (comparable && before && after && !aligned) {
      paint(before, 0, width / 2 - 4 * scale);
      paint(after, width / 2 + 4 * scale, width / 2 - 4 * scale);
    } else if (comparable && before && after) {
      const inLint = view === "lint" && lint !== undefined;
      if (inLint) {
        if (fluff.current?.lint !== lint || fluff.current.width !== width) {
          const art = document.createElement("canvas");
          art.width = width;
          art.height = height;
          const brush = art.getContext("2d");
          if (brush) drawLint(brush, lint, width, height);
          fluff.current = { lint, width, art };
        }
        context.drawImage(fluff.current.art, 0, 0);
      } else paint(after);
      context.save();
      context.beginPath();
      context.rect(0, 0, (split / 100) * width, height);
      context.clip();
      paint(inLint ? after : before);
      context.restore();
    } else if (before) paint(before);
    context.restore();
    context.strokeStyle = "rgba(64,16,15,.3)";
    context.lineWidth = 1.4 * scale;
    context.setLineDash([6 * scale, 5 * scale]);
    context.strokeRect(
      5.5 * scale,
      5.5 * scale,
      cloth.width - 11 * scale,
      cloth.height - 11 * scale,
    );
    if (corners) fray(context, cloth, scale, corners);
    context.restore();

    let resting = false;
    const hang = (seconds: number) => {
      const strength = scene.breeze;
      if (strength === 0 && resting) return false;
      resting = strength === 0;
      sway(surface, cloth, strength, seconds * 60, scale);
      return false;
    };
    hang(scene.seconds);
    return scene.paint(hang);
  }, [seeThrough, size, picture, view, split, comparable, torn, nipped]);
  return canvas;
}

/** Loose threads along the rip. */
function fray(
  context: CanvasRenderingContext2D,
  { width, height }: HTMLCanvasElement,
  scale: number,
  corners: typeof tornCorners,
): void {
  context.setLineDash([]);
  context.strokeStyle = "rgba(64,16,15,.26)";
  context.lineWidth = 1.3 * scale;
  context.beginPath();
  for (const [index, [x, y]] of corners.entries()) {
    const next = corners[index + 1];
    // The straight edges of the cloth do not fray.
    if (index < 2 || !next || (corners === nippedCorners && index > 8)) continue;
    for (let step = 0; step < 1; step += 0.125) {
      const across = (x + (next[0] - x) * step) * width;
      const down = (y + (next[1] - y) * step) * height;
      context.moveTo(across, down);
      context.lineTo(across + (step * 8 - 4) * scale, down - (9 + ((step * 40) % 7)) * scale);
    }
  }
  context.stroke();
}

/** The picture moves like cloth: its lower edge the most, its pegs not at all. */
function sway(
  target: CanvasRenderingContext2D,
  cloth: HTMLCanvasElement,
  strength: number,
  clock: number,
  scale: number,
): void {
  const { width, height } = target.canvas;
  const margin = MARGIN * scale;
  target.clearRect(0, 0, width, height);
  if (strength === 0) {
    target.drawImage(cloth, margin, 0);
    return;
  }
  const strip = Math.max(2, Math.round(2 * scale));
  for (let y = 0; y < cloth.height; y += strip) {
    const depth = y / cloth.height;
    const shift =
      strength *
      depth ** 1.3 *
      (Math.sin(depth * 5.2 - clock * 0.17) * 17 + Math.sin(depth * 2.1 - clock * 0.09) * 9) *
      scale;
    target.drawImage(cloth, 0, y, cloth.width, strip, margin + shift, y, cloth.width, strip);
  }
  target.save();
  target.globalCompositeOperation = "source-atop";
  for (let fold = 0; fold < 5; fold += 1) {
    const x =
      margin +
      ((((fold / 5) * cloth.width + clock * 3.2 * scale) % (cloth.width * 1.2)) -
        cloth.width * 0.1);
    const shade = target.createLinearGradient(x - 60 * scale, 0, x + 60 * scale, 18 * scale);
    shade.addColorStop(0, "rgba(64,16,15,0)");
    shade.addColorStop(0.45, `rgba(64,16,15,${0.2 * strength})`);
    shade.addColorStop(0.6, `rgba(255,255,255,${0.3 * strength})`);
    shade.addColorStop(1, "rgba(255,255,255,0)");
    target.fillStyle = shade;
    target.fillRect(x - 60 * scale, 0, 120 * scale, height);
  }
  target.restore();
}

function checks(
  context: CanvasRenderingContext2D,
  left: number,
  width: number,
  height: number,
  scale: number,
): void {
  context.fillStyle = "#eaf6fe";
  context.fillRect(left, 0, width, height);
  context.fillStyle = "#bfe2f8";
  const size = 13 * scale;
  for (let row = 0; row < height / size; row += 1)
    for (let column = row % 2; column < width / size; column += 2)
      context.fillRect(left + column * size, row * size, size, size);
}
