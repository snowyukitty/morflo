import { useEffect, useRef, useState } from "react";

import { copy, engineText } from "../i18n";
import { revealOutput } from "../lib/backend";
import { cutShort } from "../lib/cut-short";
import { formatBytes, formatDimensions } from "../lib/format";
import { measuredBatch, needsAttention, plannedSettings } from "../lib/ledger";
import { describeChange } from "../lib/outcome-preview";
import { useSourcePicture } from "../lib/pictures";
import { isSeeThrough } from "../lib/transparency";
import type { MediaFile } from "../types";
import { isEditable, type Session } from "../use-session";
import { Peg } from "../yard/drawings";
import type { Yard } from "../yard/layout";
import { Hanging, Rope } from "../yard/Rope";
import { isDamaged, measuredSize, resultFill } from "./Line";
import { Thumb } from "./Weight";

const EDGE = 75;
const ROW = 214;

/** Every file on the line, on as many ropes as it takes. */
export function Everything({ session, yard }: { session: Session; yard: Yard }) {
  const { files, visibleFiles, ledgerView, runningFiles, preparingRetries } = session;
  const columns = Math.max(3, Math.floor((yard.width - EDGE * 2) / 186));
  const step = (yard.width - EDGE * 2) / columns;
  const rows = Math.ceil(visibleFiles.length / columns);
  const heaviest = Math.max(
    1,
    ...files.map((file) => measuredSize(session, file) ?? file.sizeBytes),
  );
  const attention = files.filter(needsAttention);
  const busy = runningFiles.length > 0 || files.some((file) => file.status === "probing");
  const selected = session.selectedFiles.filter(isEditable).length;
  return (
    <section className="everything" aria-labelledby="everything-title">
      <h1 id="everything-title" className="sr-only">
        {copy.yard.title}
      </h1>
      <div className="everything-tools">
        <div className="choices ledger-views" role="group" aria-label={copy.ledger.filter}>
          {(
            [
              ["all", copy.ledger.all, files.length],
              ["attention", copy.ledger.attention, attention.length],
              [
                "completed",
                copy.yard.saved,
                files.filter((file) => file.status === "succeeded").length,
              ],
            ] as const
          ).map(([view, label, count]) => (
            <button
              key={view}
              type="button"
              className="pill"
              aria-pressed={ledgerView === view}
              disabled={preparingRetries}
              onClick={() => session.changeLedgerView(view)}
            >
              {label} {count}
            </button>
          ))}
        </div>
        <div className="choices">
          {attention.length > 0 && ledgerView === "attention" ? (
            <button
              type="button"
              className="link"
              title={copy.ledger.prepareHint}
              disabled={busy || preparingRetries}
              onClick={() => void session.prepareRetries(attention.map(({ id }) => id))}
            >
              {preparingRetries ? copy.ledger.preparing : copy.ledger.prepare(attention.length)}
            </button>
          ) : null}
          <button
            type="button"
            className="link"
            disabled={visibleFiles.length === 0 || preparingRetries}
            onClick={session.selectVisible}
          >
            {ledgerView === "all" ? copy.ledger.selectAll : copy.ledger.selectShown}
          </button>
          <button
            type="button"
            className="link"
            disabled={selected === 0}
            onClick={session.openLabel}
          >
            {copy.yard.changeSelected(selected)}
          </button>
          <button
            type="button"
            className="link"
            disabled={busy || preparingRetries}
            onClick={session.clearQueue}
          >
            {copy.yard.clear}
          </button>
        </div>
      </div>
      <div className="file-list" style={{ top: 116, height: yard.bandTop - 118 }}>
        <div style={{ height: rows * ROW }}>
          {Array.from({ length: rows }, (_, row) => (
            <Rope
              key={`${row}-${step}`}
              hooks={Array.from(
                { length: columns + 1 },
                (_, index) => [EDGE + step * index, row * ROW + 22] as const,
              )}
              points={[
                { x: -10, y: row * ROW + 18 },
                ...Array.from({ length: columns }, (_, column) => {
                  const file = visibleFiles[row * columns + column];
                  const y = row * ROW + 22;
                  const hook = { x: EDGE + step * column, y };
                  return file
                    ? [hook, { x: hook.x + step / 2, y, weight: `all:${file.id}` }]
                    : [hook];
                }).flat(),
                { x: EDGE + step * columns, y: row * ROW + 22 },
                { x: yard.width + 10, y: row * ROW + 18 },
              ]}
            />
          ))}
          <div role="list" aria-label={copy.accessibility.filesToConvert}>
            {visibleFiles.map((file, index) => (
              <Item
                key={file.id}
                session={session}
                file={file}
                heaviest={heaviest}
                left={EDGE + step * (index % columns)}
                top={Math.floor(index / columns) * ROW}
                width={step}
              />
            ))}
          </div>
        </div>
        {visibleFiles.length === 0 ? (
          <div className="nothing-here">
            <p className="words">
              {ledgerView === "attention" ? copy.ledger.noAttention : copy.ledger.noCompleted}
            </p>
            <p>
              {ledgerView === "attention"
                ? copy.ledger.noAttentionBody
                : copy.ledger.noCompletedBody}
            </p>
            <button
              type="button"
              className="pill"
              onClick={() => session.changeLedgerView("all")}
            >
              {copy.ledger.showAll}
            </button>
          </div>
        ) : null}
      </div>
      <Total session={session} yard={yard} />
    </section>
  );
}

function Item({
  session,
  file,
  heaviest,
  left,
  top,
  width,
}: {
  session: Session;
  file: MediaFile;
  heaviest: number;
  left: number;
  top: number;
  width: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const near = useOnScreen(ref);
  const picture = useSourcePicture(file, near);
  const size = measuredSize(session, file);
  const selected = session.visibleSelectedIds.has(file.id);
  const waiting = needsAttention(file);
  const change = size === undefined ? undefined : describeChange(file.sizeBytes, size);
  return (
    <div
      ref={ref}
      role="listitem"
      className={`file-row status-${file.status}${selected ? " is-selected" : ""}`}
      data-file-id={file.id}
      style={{ left, top, width, height: ROW }}
    >
      <Hanging
        weight={`all:${file.id}`}
        dip={4 + ((size ?? file.sizeBytes) / heaviest) * 24}
        from={0}
      >
        <button
          type="button"
          className="file-row-main"
          aria-label={copy.accessibility.inspect(file.name)}
          onClick={() => session.showOnLine(file.id)}
        >
          <Peg tone={waiting ? "hot" : file.status === "succeeded" ? "plain" : "alt"} />
          <Thumb
            url={picture}
            ratio={(file.width ?? 4) / (file.height ?? 3)}
            width={104}
            height={74}
            alpha={isSeeThrough(file)}
            behind={resultFill(session, file)}
            torn={isDamaged(file)}
            nipped={cutShort(file) !== undefined}
          />
        </button>
      </Hanging>
      <div className="file-text">
        <label title={file.name}>
          <input
            type="checkbox"
            checked={selected}
            aria-label={copy.accessibility.select(file.name)}
            onChange={() => session.toggleSelected(file.id)}
          />
          <span>{file.name}</span>
        </label>
        <span className="file-size">
          {formatBytes(file.sizeBytes)}
          {size === undefined ? null : (
            <>
              {" → "}
              <b className={change?.tone === "larger" ? "is-heavier" : undefined}>
                {formatBytes(size)}
              </b>
            </>
          )}
        </span>
        <Status session={session} file={file} measured={size !== undefined} />
      </div>
      {["running", "queued", "probing"].includes(file.status) ? null : (
        <button
          type="button"
          className="take-down"
          aria-label={copy.accessibility.remove(file.name)}
          title={copy.ledger.remove}
          disabled={session.preparingRetries}
          onClick={() => session.removeFile(file.id)}
        >
          ×
        </button>
      )}
    </div>
  );
}

function Status({
  session,
  file,
  measured,
}: {
  session: Session;
  file: MediaFile;
  measured: boolean;
}) {
  const settings = session.settingsById[file.id];
  switch (file.status) {
    case "running":
    case "queued":
      return (
        <span className="file-status">
          {file.status === "running" ? (
            <progress
              max={1}
              value={file.progress}
              aria-label={copy.accessibility.progress(file.name)}
            />
          ) : null}
          <span>
            {session.isStopping(file) ? (
              copy.yard.stopping
            ) : (
              <>
                {copy.phases[file.phase]}{" "}
                <button
                  type="button"
                  className="link"
                  aria-label={copy.accessibility.cancel(file.name)}
                  onClick={() => void session.cancelOne(file.id)}
                >
                  {copy.yard.cancel}
                </button>
              </>
            )}
          </span>
        </span>
      );
    case "succeeded":
      return (
        <span className="file-status">
          {copy.yard.saved}{" "}
          <button
            type="button"
            className="link"
            aria-label={copy.accessibility.reveal(file.name)}
            title={file.output?.name}
            onClick={() => void revealOutput(file.id)}
          >
            {copy.ledger.reveal}
          </button>
        </span>
      );
    case "failed":
    case "canceled": {
      const reason =
        file.status === "canceled" ? copy.phases.Canceled : engineText(file.error?.title);
      return (
        <span className="file-status is-heavier">
          <span className="file-reason" title={reason}>
            {reason}
          </span>{" "}
          <button
            type="button"
            className="link"
            aria-label={copy.accessibility.retry(file.name)}
            disabled={session.preparingRetries}
            onClick={() => void session.prepareRetries([file.id])}
          >
            {copy.tryAgain}
          </button>
        </span>
      );
    }
    case "probing":
      return <span className="file-status">{copy.live.inspecting}</span>;
    case "ready": {
      const cut = cutShort(file);
      if (cut && session.isHeldBack(file))
        return (
          <span className="file-status is-heavier" title={engineText(cut.title)}>
            <span className="file-reason">{copy.yard.partMissing}</span>{" "}
            <button
              type="button"
              className="link"
              onClick={() => session.useWhatIsLeft(file.id)}
            >
              {copy.yard.useIt}
            </button>
          </span>
        );
      if (file.kind === "image" && file.animated && settings?.image.animation === "ask")
        return (
          <span className="file-status">
            <button
              type="button"
              className="link"
              onClick={() => session.answerAnimation(file.id)}
            >
              {copy.image.firstFrame}
            </button>
          </span>
        );
      const format =
        settings &&
        copy.formats[
          file.kind === "video" ? settings.video.outputFormat : settings.image.outputFormat
        ];
      const tried = session.outcomes.find(file, settings);
      const result =
        tried?.status === "ready" && tried.outcome.format !== "ico"
          ? formatDimensions(tried.outcome.width, tried.outcome.height)
          : undefined;
      const plan = `${cut && file.kind === "video" ? `${copy.yard.endsEarly} · ` : ""}${format ?? ""} · ${plannedSettings(file, settings)}`;
      return (
        <span className="file-status">
          <span className="file-reason" title={plan}>
            {file.kind === "image" && resultFill(session, file)
              ? copy.yard.filled(format ?? "")
              : measured
                ? `${format ?? ""}${result ? ` · ${result}` : ""}`
                : cut && file.kind === "video"
                  ? `${copy.yard.endsEarly} · ${format ?? ""}`
                  : `${format ?? ""} · ${copy.ledger.notMeasured}`}
          </span>
        </span>
      );
    }
  }
}

/** The whole queue in one line: what was really saved, or what was really tried. */
function Total({ session, yard }: { session: Session; yard: Yard }) {
  const { files, readyFiles } = session;
  const saved = measuredBatch(files);
  const tried = readyFiles.flatMap((file) => {
    const size = measuredSize(session, file);
    return size === undefined ? [] : [{ from: file.sizeBytes, to: size }];
  });
  const done = saved.count > 0;
  const count = done ? saved.count : tried.length;
  const from = done ? saved.input : tried.reduce((sum, item) => sum + item.from, 0);
  const to = done ? saved.output : tried.reduce((sum, item) => sum + item.to, 0);
  const images = files.filter(
    (file) => file.kind === "image" && isEditable(file) && !session.isHeldBack(file),
  );
  const picked = images.filter((file) => session.visibleSelectedIds.has(file.id));
  const target = session.visibleSelectedIds.size > 1 ? picked : images;
  return (
    <div
      className="total"
      style={{ top: yard.bandTop + 26, width: yard.width - yard.saveWidth - 190 }}
    >
      <p className="ledger-total">
        <strong>
          {count === 0
            ? formatBytes(files.reduce((sum, file) => sum + file.sizeBytes, 0))
            : `${formatBytes(from)} → ${formatBytes(to)}`}
        </strong>
        <span>
          {count === 0
            ? copy.queue.count(files.length)
            : `${describeChange(from, to).label} · ${
                done
                  ? copy.yard.savedOf(count, files.length)
                  : copy.ledger.measuredOf(count, files.length)
              }`}
        </span>
      </p>
      {target.length > 0 ? (
        <div className="choices" role="group" aria-label={copy.yard.washAll(target.length)}>
          <span>{copy.yard.washAll(target.length)}</span>
          {(["share", "smaller", "limit"] as const).map((way) => (
            <button
              key={way}
              type="button"
              className="pill"
              aria-pressed={target.every((file) => session.isWashed(file, way))}
              onClick={() => session.wash(target, way)}
            >
              {way === "limit"
                ? copy.yard.under(session.limitBytes / 1_000_000)
                : copy.yard.ways[way]}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** Rows out of sight neither decode a picture nor hold on to one. */
function useOnScreen(ref: React.RefObject<HTMLElement | null>): boolean {
  const [seen, setSeen] = useState(typeof IntersectionObserver === "undefined");
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => setSeen(entry?.isIntersecting ?? false),
      { rootMargin: "120px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref]);
  return seen;
}
