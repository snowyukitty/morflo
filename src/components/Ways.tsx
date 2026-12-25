import { useState, type KeyboardEvent } from "react";

import { copy, engineText } from "../i18n";
import { formatBytes, formatDimensions } from "../lib/format";
import { canPreview, type OutcomeState } from "../lib/outcome-preview";
import { filledWith, isSeeThrough } from "../lib/transparency";
import { sameWish, type Way, type WayChoice } from "../lib/ways";
import type { MediaFile } from "../types";
import type { Session } from "../use-session";
import { Peg } from "../yard/drawings";
import type { Yard } from "../yard/layout";
import { Hanging, Rope } from "../yard/Rope";
import { Thumb } from "./Weight";

const START = 34;

export function waysEnd(yard: Yard): number {
  return yard.width - yard.saveWidth - 64;
}

/**
 * The ways one picture can come out, each on its own stretch of rope. Every dip
 * is a measured size, on one straight scale shared with the original. Nothing
 * hangs on a peg until that result has really been made.
 */
export function Ways({
  session,
  file,
  yard,
  source,
}: {
  session: Session;
  file: MediaFile;
  yard: Yard;
  source: string | undefined;
}) {
  const { choices, activeSettings, outcomes } = session;
  if (!choices || !activeSettings) return null;
  const { ways, chosen } = choices;
  const end = waysEnd(yard);
  const step = (end - START) / (ways.length + 1);
  const [width, height, drop] = yard.tight ? [62, 48, 30] : [92, 62, 32];
  const saved = file.status === "succeeded" ? file.output : undefined;
  const stateOf = ({ image }: WayChoice): OutcomeState | undefined =>
    image && outcomes.find(file, { ...activeSettings, image });
  const sizeOf = (choice: WayChoice): number | undefined => {
    if (saved && choice.way === chosen) return saved.sizeBytes;
    const state = stateOf(choice);
    return state?.status === "ready" ? state.outcome.sizeBytes : undefined;
  };
  const known = [file.sizeBytes, ...ways.map(sizeOf)].filter((size) => size !== undefined);
  const heaviest = Math.max(...known, 1);
  const lightest = known.length > 2 ? Math.min(...known) : undefined;
  const dip = (size: number | undefined) => (size === undefined ? 0 : (size / heaviest) * drop);
  const fixed = file.status !== "ready" && file.status !== "canceled";
  const weighing =
    !fixed && canPreview(file, activeSettings) && session.canWeigh && !session.weighingStopped;

  // The mouse and the keyboard choose alike, with the limit that choice shows.
  const choose = ({ way, image }: WayChoice) => {
    if (way === "own" && (way === chosen || !image)) session.openLabel();
    else session.chooseWay(way, image?.maxOutputBytes);
  };
  const move = (event: KeyboardEvent) => {
    const forward = event.key === "ArrowRight" || event.key === "ArrowDown";
    if (!forward && event.key !== "ArrowLeft" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const open = ways.filter(({ image }) => image);
    const at = open.findIndex(({ way }) => way === chosen);
    const next = open.at((at + (forward ? 1 : -1)) % open.length);
    if (!next || next.way === chosen) return;
    choose(next);
    event.currentTarget
      .closest(".ways")
      ?.querySelector<HTMLElement>(`[data-way="${next.way}"]`)
      ?.focus();
  };
  const alpha = isSeeThrough(file);
  const ratio = (file.width ?? 4) / (file.height ?? 3);
  return (
    <>
      <Rope
        indoor
        hooks={Array.from(
          { length: ways.length + 2 },
          (_, index) => [START + step * index, yard.waysY] as const,
        )}
        points={[
          { x: -10, y: yard.waysY },
          ...["original", ...ways.map(({ way }) => way)].flatMap((way, index) => [
            { x: START + step * index, y: yard.waysY },
            { x: START + step * (index + 0.5), y: yard.waysY, weight: `way:${way}` },
          ]),
          { x: end, y: yard.waysY },
        ]}
      />
      <div
        className={`ways${fixed ? " is-fixed" : ""}`}
        role="radiogroup"
        aria-label={copy.image.outcomeTitle}
        style={{ top: yard.bandTop, height: yard.bandHeight }}
      >
        <div className="way is-original" style={{ left: START, width: step }}>
          <Hanging weight="way:original" dip={dip(file.sizeBytes)} from={0}>
            <Peg tone="alt" />
            <Thumb url={source} ratio={ratio} width={width} height={height} alpha={alpha} />
          </Hanging>
          <span className="way-text">
            {lightest === file.sizeBytes ? <Lightest /> : null}
            <span className="way-name">{copy.yard.original}</span>
            <span className="way-size">{formatBytes(file.sizeBytes)}</span>
          </span>
        </div>
        {ways.map((choice, index) => {
          const { way, image } = choice;
          const size = sizeOf(choice);
          const state = stateOf(choice);
          const on = way === chosen;
          const tight =
            state?.status === "failed" && state.error.code === "size_limit_unreachable";
          const name = nameOf(way, image && session.usual && sameWish(image, session.usual));
          const measure =
            size !== undefined
              ? formatBytes(size)
              : tight
                ? copy.yard.tooTight
                : state?.status === "failed"
                  ? engineText(state.error.title)
                  : !image
                    ? ""
                    : weighing && !state
                      ? copy.yard.weighing
                      : copy.ledger.notMeasured;
          const detail = detailOf(choice, file, state);
          const spoken = [
            way === "limit" && image?.maxOutputBytes
              ? `${name} ${formatLimit(image.maxOutputBytes)}`
              : name,
            measure,
            size !== undefined && size === lightest ? copy.yard.lightest : "",
            detail,
          ].filter(Boolean);
          return (
            <div
              key={way}
              className={`way${on ? " is-on" : ""}`}
              style={{ left: START + step * (index + 1), width: step }}
            >
              <button
                type="button"
                role="radio"
                aria-checked={on}
                tabIndex={on ? 0 : -1}
                className="way-choice"
                data-way={way}
                disabled={fixed}
                aria-label={spoken.join(", ")}
                onKeyDown={move}
                onClick={() => {
                  choose(choice);
                }}
              />
              <Hanging weight={`way:${way}`} dip={dip(size)} from={0}>
                {size === undefined ? (
                  <span className="empty-peg">
                    <Peg tone={on ? "hot" : "plain"} />
                  </span>
                ) : (
                  <>
                    <Peg tone={on ? "hot" : "plain"} />
                    <Thumb
                      url={source}
                      ratio={ratio}
                      width={width}
                      height={height}
                      alpha={alpha}
                      behind={filledWith(file, image)}
                    />
                  </>
                )}
              </Hanging>
              <span className="way-text">
                {size !== undefined && size === lightest ? <Lightest /> : null}
                <span className="way-name">
                  {name}
                  {way === "limit" && image?.maxOutputBytes ? (
                    <LimitField
                      key={image.maxOutputBytes}
                      bytes={image.maxOutputBytes}
                      disabled={fixed}
                      onChange={(bytes) => session.chooseWay("limit", bytes)}
                    />
                  ) : null}
                </span>
                {measure ? (
                  <span
                    className={`way-size${size === undefined ? " is-words" : ""}${tight || (size ?? 0) > file.sizeBytes ? " is-heavier" : ""}`}
                  >
                    {measure}
                  </span>
                ) : null}
                {detail ? <span className="way-detail">{detail}</span> : null}
                {way === "own" ? (
                  <button
                    type="button"
                    className="link way-more"
                    disabled={fixed}
                    onClick={session.openLabel}
                  >
                    {copy.yard.change}
                  </button>
                ) : null}
              </span>
            </div>
          );
        })}
      </div>
    </>
  );
}

function Lightest() {
  return <span className="lightest">{copy.yard.lightest}</span>;
}

function nameOf(way: Way, usual: boolean | undefined): string {
  return way === "own" && usual ? copy.yard.usual : copy.yard.ways[way];
}

function detailOf(
  { way, image }: WayChoice,
  file: MediaFile,
  state: OutcomeState | undefined,
): string {
  if (!image) return copy.yard.ownHint;
  const format = copy.formats[image.outputFormat];
  if (state?.status !== "ready")
    return filledWith(file, image) ? copy.yard.filled(format) : format;
  if (filledWith(file, image)) return copy.yard.filled(format);
  const { width, height } = state.outcome;
  if (image.outputFormat === "ico") return format;
  return way === "share" && (width !== file.width || height !== file.height)
    ? copy.yard.upTo(format, 1920)
    : `${format}, ${formatDimensions(width, height)}`;
}

const formatLimit = (bytes: number) => `${bytes / 1_000_000} ${copy.units.megabytes}`;

function LimitField({
  bytes,
  disabled,
  onChange,
}: {
  bytes: number;
  disabled: boolean;
  onChange: (bytes: number) => void;
}) {
  const [text, setText] = useState(String(bytes / 1_000_000));
  const apply = () => {
    const next = Math.round(Number(text.replace(",", ".")) * 1_000_000);
    if (next >= 1_000 && next <= 100_000_000_000) {
      if (next !== bytes) onChange(next);
    } else setText(String(bytes / 1_000_000));
  };
  return (
    <label className="limit-field">
      <input
        type="text"
        inputMode="decimal"
        value={text}
        disabled={disabled}
        aria-label={copy.limit.maximum}
        onChange={(event) => setText(event.currentTarget.value)}
        onBlur={apply}
        onKeyDown={(event) => {
          if (event.key === "Enter") apply();
        }}
      />
      {copy.units.megabytes}
    </label>
  );
}
