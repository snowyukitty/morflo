import { useEffect, useMemo, useState } from "react";

import { copy, engineText } from "../i18n";
import { cutShort } from "../lib/cut-short";
import { comparisonFor } from "../lib/outcome-preview";
import { useDecoded, useSourcePicture } from "../lib/pictures";
import { filledWith, isSeeThrough } from "../lib/transparency";
import type { MediaFile } from "../types";
import type { Session } from "../use-session";
import { Peg } from "../yard/drawings";
import type { ClothSize, Yard } from "../yard/layout";
import { type Lint, lintOf } from "../yard/lint";
import { Hanging, Rope, type RopePoint } from "../yard/Rope";
import { scene } from "../yard/scene";
import { BigCloth, type ClothPicture, type View } from "./BigCloth";
import { ResultFacts, SourceFacts } from "./Facts";
import { LintBall } from "./LintBall";
import { VideoWays } from "./VideoWays";
import { Ways } from "./Ways";
import { Thumb } from "./Weight";
import { formatBytes } from "../lib/format";

/** The measured size of a file as it is set now: saved, or really tried. */
export function measuredSize(session: Session, file: MediaFile): number | undefined {
  if (file.status === "succeeded") return file.output?.sizeBytes;
  if (file.status !== "ready") return undefined;
  const state = session.outcomes.find(file, session.settingsById[file.id]);
  return state?.status === "ready" ? state.outcome.sizeBytes : undefined;
}

/** The colour behind a result that has lost its see-through parts. */
export const resultFill = (session: Session, file: MediaFile) =>
  filledWith(file, session.settingsById[file.id]?.image);

export const isDamaged = (file: MediaFile) =>
  file.status === "failed" && file.error?.code === "damaged_input";

/** How heavy something hangs, as a share of its own original. Unknown is full weight. */
const share = (size: number | undefined, original: number) =>
  size === undefined || original <= 0 ? 1 : Math.min(1.3, size / original);

/** Compared by area, because a photo may be stored lying on its side. */
const hasFewerPixels = (
  file: MediaFile,
  made: { width?: number | undefined; height?: number | undefined } | undefined,
) =>
  (made?.width ?? Infinity) * (made?.height ?? Infinity) <
  (file.width ?? 0) * (file.height ?? 0);

/** One file on the line, with its neighbours beside it. */
export function Line({
  session,
  file,
  yard,
  size,
}: {
  session: Session;
  file: MediaFile;
  yard: Yard;
  size: ClothSize;
}) {
  const { outcomes, pictures, activeSettings } = session;
  const cut = cutShort(file);
  const [view, setView] = useState<View>("whole");
  const [split, setSplit] = useState(50);

  const state = activeSettings && outcomes.find(file, activeSettings);
  const outcome = state?.status === "ready" ? state.outcome : undefined;
  const saved = file.status === "succeeded" ? file.output : undefined;
  const pair = comparisonFor(file, state);
  const pairKey = pair?.overview.after;

  const source = useSourcePicture(file);
  const overviewBefore = useDecoded(pair?.overview.before);
  const overviewAfter = useDecoded(pair?.overview.after);
  const closeBefore = useDecoded(view === "close" ? pair?.closeUp?.before : undefined);
  const closeAfter = useDecoded(view === "close" ? pair?.closeUp?.after : undefined);
  const plain = useDecoded(pictures.output ?? pictures.poster ?? source);

  // JPEG has no transparency, so compare with the colour that really lies behind.
  const behind =
    outcome?.format === "jpeg" && activeSettings ? activeSettings.image.background : "#fffaf0";
  const lint = useLint(
    pair?.aligned ? overviewBefore : undefined,
    pair?.aligned ? overviewAfter : undefined,
    behind,
  );
  const shown: View =
    view === "close" && closeBefore && closeAfter
      ? "close"
      : view === "lint" && lint
        ? "lint"
        : "whole";
  const comparable = pair !== undefined;
  const picture = useMemo<ClothPicture>(
    () => ({
      before: (shown === "close" ? closeBefore : comparable ? overviewBefore : plain) ?? plain,
      after: shown === "close" ? closeAfter : overviewAfter,
      aligned: pair?.aligned ?? true,
      lint,
    }),
    [
      shown,
      closeBefore,
      closeAfter,
      comparable,
      overviewBefore,
      overviewAfter,
      plain,
      pair?.aligned,
      lint,
    ],
  );

  const bytes = saved?.sizeBytes ?? outcome?.sizeBytes;
  const ratio = share(bytes, file.sizeBytes);
  useEffect(() => scene.aim("stage-dip", 8 + 44 * ratio), [ratio]);
  // A new result has a new weight: the rope moves and the cloth ripples.
  useEffect(() => {
    if (pairKey) scene.ripple(0.75);
  }, [pairKey]);

  const openView = (next: View) => {
    setView(next);
    if (next === "lint" && split > 40) setSplit(34);
  };
  const near = neighbours(session, file, yard, size);
  return (
    <section className="line" aria-label={copy.yard.title}>
      <SourceFacts
        session={session}
        file={file}
        yard={yard}
        size={size}
        crowded={near.length > 0}
      />
      <BigCloth
        file={file}
        yard={yard}
        size={size}
        picture={picture}
        view={shown}
        split={split}
        onSplit={setSplit}
        comparable={comparable}
        lighter={bytes !== undefined && bytes < file.sizeBytes}
        clip={file.status === "ready" ? pictures.clip : undefined}
        torn={isDamaged(file)}
        nipped={cut !== undefined}
      />
      <StageRope yard={yard} size={size} near={near} />
      {near.map((item) => (
        <Neighbour key={item.file.id} session={session} yard={yard} {...item} />
      ))}
      <ResultFacts
        session={session}
        file={file}
        state={state}
        yard={yard}
        size={size}
        crowded={near.length > 0}
        view={shown}
        views={
          comparable
            ? {
                close: pair.closeUp !== undefined,
                lint: lint !== undefined,
              }
            : undefined
        }
        lint={lint}
        onView={openView}
      />
      {lint ? (
        <LintBall
          lint={lint}
          fewerPixels={hasFewerPixels(file, outcome ?? saved)}
          yard={yard}
          onOpen={() => openView("lint")}
        />
      ) : null}
      {file.kind === "image" && file.status !== "failed" ? (
        <Ways session={session} file={file} yard={yard} source={source} />
      ) : null}
      {file.kind === "video" && file.status !== "failed" ? (
        <VideoWays session={session} file={file} yard={yard} />
      ) : null}
    </section>
  );
}

/** Measured after the pictures are on screen, so the window never waits for it. */
function useLint(
  before: HTMLImageElement | undefined,
  after: HTMLImageElement | undefined,
  behind: string,
): Lint | undefined {
  const [measured, setMeasured] = useState<{ after: HTMLImageElement; lint: Lint }>();
  useEffect(() => {
    if (!before || !after) return;
    const timer = window.setTimeout(() => {
      const lint = lintOf(before, after, behind);
      if (lint) setMeasured({ after, lint });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [before, after, behind]);
  return before && after && measured?.after === after ? measured.lint : undefined;
}

interface Near {
  file: MediaFile;
  x: number;
  side: 1 | -1;
}

/** The files hanging next to the one in the middle. */
function neighbours(session: Session, file: MediaFile, yard: Yard, size: ClothSize): Near[] {
  const { files } = session;
  const at = files.findIndex(({ id }) => id === file.id);
  const seen = new Set([file.id]);
  const near: Near[] = [];
  const right = size.left + size.width;
  for (let away = 1; away <= (yard.width > 1080 ? 2 : 1); away += 1)
    for (const side of [1, -1] as const) {
      const next = files.at((at + side * away) % files.length);
      const x = side > 0 ? right + 116 + (away - 1) * 130 : size.left - 116 - (away - 1) * 130;
      if (!next || seen.has(next.id) || x < 56 || x > yard.width - 56) continue;
      seen.add(next.id);
      near.push({ file: next, x, side });
    }
  return near;
}

function StageRope({ yard, size, near }: { yard: Yard; size: ClothSize; near: Near[] }) {
  const y = yard.ropeY;
  const beside = (side: 1 | -1): RopePoint[] =>
    near
      .filter((item) => item.side === side)
      .sort((left, right) => left.x - right.x)
      .flatMap(({ file, x }) => [
        { x: x - 60, y },
        { x, y, weight: `near:${file.id}` },
        { x: x + 60, y },
      ]);
  const right = size.left + size.width;
  const hooks = [size.left - 46, right + 46, ...near.map(({ x, side }) => x + side * 66)]
    .filter((x) => x > 60 && x < yard.width - 60)
    .map((x) => [x, y] as const);
  return (
    <Rope
      hooks={hooks}
      points={[
        { x: -10, y: y - 4 },
        ...beside(-1),
        { x: size.left - 46, y },
        { x: size.left + size.width * 0.08, y, weight: "stage-dip", sway: "stage-x" },
        { x: size.left + size.width * 0.92, y, weight: "stage-dip", sway: "stage-x" },
        { x: right + 46, y },
        ...beside(1),
        { x: yard.width + 10, y: y - 4 },
      ]}
    />
  );
}

function Neighbour({ session, yard, file, x }: Near & { session: Session; yard: Yard }) {
  const picture = useSourcePicture(file);
  const cut = cutShort(file);
  const bytes = measuredSize(session, file);
  const size = bytes === undefined ? undefined : formatBytes(bytes);
  return (
    <button
      type="button"
      className="neighbour"
      style={{ left: x - 56, top: yard.ropeY - 14 }}
      title={cut ? copy.live.sentence(file.name, engineText(cut.title)) : file.name}
      aria-label={
        cut
          ? copy.live.sentence(copy.accessibility.inspect(file.name), engineText(cut.title))
          : copy.accessibility.inspect(file.name)
      }
      onClick={() => session.showOnLine(file.id)}
    >
      <Hanging weight={`near:${file.id}`} dip={20 * share(bytes, file.sizeBytes)}>
        <Peg tone="alt" />
        <Thumb
          url={picture}
          ratio={(file.width ?? 4) / (file.height ?? 3)}
          width={yard.tight ? 70 : 84}
          height={yard.tight ? 50 : 68}
          alpha={isSeeThrough(file)}
          behind={resultFill(session, file)}
          torn={isDamaged(file)}
          nipped={cut !== undefined}
        />
        {size ? <b>{size}</b> : null}
      </Hanging>
    </button>
  );
}
