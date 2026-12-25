import type { ReactNode } from "react";

import { copy, engineText } from "../i18n";
import { cutShort } from "../lib/cut-short";
import { extensionLabel, formatDimensions, formatDuration } from "../lib/format";
import { canPreview, describeChange, type OutcomeState } from "../lib/outcome-preview";
import { revealOutput } from "../lib/backend";
import { filledWith } from "../lib/transparency";
import type { MediaFile } from "../types";
import { isEditable, type Session } from "../use-session";
import type { ClothSize, Yard } from "../yard/layout";
import type { Lint } from "../yard/lint";
import type { View } from "./BigCloth";
import { Phrase } from "./Phrase";
import { Weight } from "./Weight";

function factsTop(yard: Yard, crowded: boolean): number {
  return yard.ropeY + (crowded ? (yard.tight ? 106 : 150) : 96);
}

/** The file as it is. Its name is never translated or shortened in the text. */
export function SourceFacts({
  session,
  file,
  yard,
  size,
  crowded,
}: {
  session: Session;
  file: MediaFile;
  yard: Yard;
  size: ClothSize;
  crowded: boolean;
}) {
  const top = factsTop(yard, crowded);
  const [warning] = file.warnings.filter(({ code }) => code !== "animated-input");
  const facts = [
    extensionLabel(file.extension),
    formatDimensions(file.width, file.height),
    formatDuration(file.durationSeconds),
  ].filter(Boolean);
  return (
    <div
      className="facts"
      style={{
        left: yard.tight ? 26 : 92,
        top,
        width: size.left - (yard.tight ? 50 : 110),
        maxHeight: yard.bandTop - top - (yard.tight ? 100 : 130),
      }}
    >
      <h1 title={file.name}>{file.name}</h1>
      <Weight bytes={file.sizeBytes} />
      <p className="note">{facts.join(" · ")}</p>
      <p className="note is-spare">
        <Phrase>{copy.yard.never}</Phrase>
      </p>
      {warning && isEditable(file) && !session.isHeldBack(file) ? (
        <button
          type="button"
          className="link"
          title={engineText(warning.message)}
          onClick={session.openLabel}
        >
          {engineText(warning.title)}
        </button>
      ) : null}
      {["running", "queued", "probing"].includes(file.status) ? null : (
        <button
          type="button"
          className="link"
          aria-label={copy.accessibility.remove(file.name)}
          disabled={session.preparingRetries}
          onClick={() => session.removeFile(file.id)}
        >
          {copy.yard.takeDown}
        </button>
      )}
    </div>
  );
}

export function ResultFacts({
  session,
  file,
  state,
  yard,
  size,
  crowded,
  view,
  views,
  lint,
  onView,
}: {
  session: Session;
  file: MediaFile;
  state: OutcomeState | undefined;
  yard: Yard;
  size: ClothSize;
  crowded: boolean;
  view: View;
  views: { close: boolean; lint: boolean } | undefined;
  lint: Lint | undefined;
  onView: (view: View) => void;
}) {
  const left = size.left + size.width + (yard.tight ? 46 : 58);
  const top = factsTop(yard, crowded);
  return (
    <section
      className="facts is-result"
      aria-label={file.status === "succeeded" ? copy.yard.saved : copy.yard.result}
      style={{
        left,
        top,
        width: yard.width - left - (yard.tight ? 12 : 86),
        maxHeight: yard.bandTop - top - 8,
      }}
    >
      <Result session={session} file={file} state={state} view={view} lint={lint} />
      {views ? (
        <div className="views" role="group" aria-label={copy.outcome.views}>
          {(["whole", "close", "lint"] as const)
            .filter((name) => name === "whole" || views[name])
            .map((name) => (
              <button
                key={name}
                type="button"
                className="pill"
                aria-pressed={view === name}
                onClick={() => onView(name)}
              >
                {copy.yard.views[name]}
              </button>
            ))}
        </div>
      ) : null}
    </section>
  );
}

function Result({
  session,
  file,
  state,
  view,
  lint,
}: {
  session: Session;
  file: MediaFile;
  state: OutcomeState | undefined;
  view: View;
  lint: Lint | undefined;
}) {
  const settings = session.activeSettings;
  if (!settings) return null;
  if (file.status === "succeeded" && file.output)
    return <Saved file={file} session={session} compared={state?.status === "ready"} />;
  if (file.status === "failed") return <Failed file={file} session={session} />;
  if (file.status === "canceled")
    return (
      <Words title={copy.phases.Canceled} note={copy.outcome.failed}>
        <button
          type="button"
          className="pill"
          disabled={session.preparingRetries}
          onClick={() => void session.prepareRetries([file.id])}
        >
          {copy.tryAgain}
        </button>
      </Words>
    );
  if (file.status !== "ready") return <Working file={file} session={session} />;
  if (file.kind === "video") {
    const early = cutShort(file);
    return early ? (
      <Words title={engineText(early.title)} note={engineText(early.message)} />
    ) : (
      <Words title={copy.yard.weighLater} note={copy.yard.tryingVideo} spare />
    );
  }
  const cut = cutShort(file);
  if (cut && session.isHeldBack(file))
    return (
      <Words title={engineText(cut.title)} note={engineText(cut.message)}>
        <button type="button" className="pill" onClick={() => session.useWhatIsLeft(file.id)}>
          {copy.yard.useWhatIsLeft}
        </button>
      </Words>
    );
  if (file.animated && settings.image.animation === "ask")
    return (
      <Words title={copy.image.animatedTitle} note={copy.outcome.chooseFrameNote}>
        <button type="button" className="pill" onClick={() => session.answerAnimation(file.id)}>
          {copy.image.firstFrame}
        </button>
      </Words>
    );

  if (state?.status === "failed") {
    const tooTight = state.error.code === "size_limit_unreachable";
    return (
      <Words
        title={tooTight ? copy.yard.tooTight : engineText(state.error.title)}
        note={engineText(state.error.message)}
      >
        <button
          type="button"
          className="link"
          onClick={() => session.outcomes.retry(file, settings)}
        >
          {copy.outcome.again}
        </button>
      </Words>
    );
  }
  if (state?.status === "stopped" || !canPreview(file, settings) || !session.canWeigh)
    return (
      <Words title={copy.ledger.notMeasured} note={copy.outcome.stoppedNote}>
        {session.canWeigh ? (
          <button
            type="button"
            className="link"
            onClick={() => session.outcomes.retry(file, settings)}
          >
            {copy.outcome.show}
          </button>
        ) : null}
      </Words>
    );
  if (!state)
    return (
      <Words title={copy.yard.weighing} note={copy.outcome.workingNote}>
        <button
          type="button"
          className="link"
          onClick={() => session.outcomes.stop(file, settings)}
        >
          {copy.outcome.stop}
        </button>
      </Words>
    );

  const { outcome } = state;
  const change = describeChange(file.sizeBytes, outcome.sizeBytes);
  const flattened = filledWith(file, settings.image) !== undefined;
  return (
    <>
      <h2>
        {copy.outcome.facts(
          copy.formats[outcome.format],
          outcome.format === "ico"
            ? copy.completion.multiSizeIcon
            : formatDimensions(outcome.width, outcome.height),
        )}
      </h2>
      <div role="status">
        <Weight bytes={outcome.sizeBytes} />
        <p className={`change is-${change.tone}`}>{change.label}</p>
      </div>
      {view === "lint" && lint ? (
        <p className="note">
          <Phrase>{copy.yard.lintNote}</Phrase>
        </p>
      ) : view === "close" ? (
        <p className="note">
          <Phrase>{copy.yard.closeNote}</Phrase>
        </p>
      ) : flattened ? (
        <label className="note behind">
          <input
            type="color"
            aria-label={copy.image.background}
            value={settings.image.background}
            onChange={(event) =>
              session.setBackground(file.id, event.currentTarget.value.toUpperCase())
            }
          />
          <span>
            <Phrase>{copy.yard.behindNote}</Phrase>
          </span>
        </label>
      ) : change.tone === "larger" ? null : (
        <p className="note is-spare">
          <Phrase>
            {outcome.pictures === null ? copy.outcome.noPictures : copy.yard.notSaved}
          </Phrase>
        </p>
      )}
      {change.tone === "larger" && view === "whole" ? (
        <p className="note">
          <Phrase>{outcome.format === "png" ? copy.yard.heavierPng : copy.yard.heavier}</Phrase>
        </p>
      ) : null}
    </>
  );
}

function Words({
  title,
  note,
  spare = false,
  children,
}: {
  title: string;
  note?: string | undefined;
  /** The note may go in a small window. */
  spare?: boolean;
  children?: ReactNode;
}) {
  return (
    <div role="status">
      <p className="words">
        <Phrase>{title}</Phrase>
      </p>
      {note ? (
        <p className={`note${spare ? " is-spare" : ""}`}>
          <Phrase>{note}</Phrase>
        </p>
      ) : null}
      {children}
    </div>
  );
}

function Working({ file, session }: { file: MediaFile; session: Session }) {
  return (
    <>
      <p className="words">
        <Phrase>
          {session.isStopping(file) ? copy.yard.stopping : copy.phases[file.phase]}
        </Phrase>
      </p>
      {file.status === "running" ? (
        <progress
          max={1}
          value={file.progress}
          aria-label={copy.accessibility.progress(file.name)}
        />
      ) : null}
      {file.status === "probing" || session.isStopping(file) ? null : (
        <button
          type="button"
          className="link"
          aria-label={copy.accessibility.cancel(file.name)}
          onClick={() => void session.cancelOne(file.id)}
        >
          {copy.yard.cancel}
        </button>
      )}
    </>
  );
}

/** Shown only for a file the engine wrote, reopened and checked. */
function Saved({
  file,
  session,
  compared,
}: {
  file: MediaFile;
  session: Session;
  /** The ways below already show the format and dimensions. */
  compared: boolean;
}) {
  const { output } = file;
  if (!output) return null;
  const change = describeChange(file.sizeBytes, output.sizeBytes);
  const facts = [
    copy.formats[output.format],
    output.format === "ico"
      ? copy.completion.multiSizeIcon
      : formatDimensions(output.width, output.height),
    formatDuration(output.durationSeconds),
  ].filter(Boolean);
  const custom = session.settingsById[file.id]?.destination === "custom";
  const cut = cutShort(file);
  return (
    <>
      <h2>{copy.yard.saved}</h2>
      <Weight bytes={output.sizeBytes} />
      <p className={`change is-${change.tone}`}>{change.label}</p>
      <p className="note is-name" title={[output.name, ...facts].join(" · ")}>
        {output.name}
      </p>
      {cut ? (
        <p className="note is-cut">
          <Phrase>{engineText(cut.title)}</Phrase>
        </p>
      ) : compared ? null : (
        <p className="note is-spare">{facts.join(" · ")}</p>
      )}
      <button
        type="button"
        className="link"
        aria-label={copy.accessibility.reveal(file.name)}
        title={custom ? copy.completion.chosenFolder : copy.completion.sourceFolder}
        onClick={() => void revealOutput(file.id)}
      >
        {copy.reveal}
      </button>
    </>
  );
}

function Failed({ file, session }: { file: MediaFile; session: Session }) {
  const { error } = file;
  const needsEngine = error?.code === "engine_missing";
  const details = error?.technicalDetails;
  return (
    <div role="alert">
      <h2>{copy.outcome.failed}</h2>
      <p className="words">
        <Phrase>{needsEngine ? copy.error.videoTitle : engineText(error?.title)}</Phrase>
      </p>
      <p className="note">
        <Phrase>{needsEngine ? copy.error.videoBody : engineText(error?.message)}</Phrase>
      </p>
      <div className="views">
        {needsEngine ? (
          <button
            type="button"
            className="pill"
            onClick={(event) => session.openDiagnostics(event.currentTarget)}
          >
            {copy.error.setUpVideo}
          </button>
        ) : null}
        <button
          type="button"
          className="pill"
          disabled={session.preparingRetries}
          onClick={() => void session.prepareRetries([file.id])}
        >
          {copy.tryAgain}
        </button>
      </div>
      {details ? (
        <details className="fold">
          <summary>{copy.technicalDetails}</summary>
          <code>{details}</code>
          <button
            type="button"
            className="link"
            onClick={() => void navigator.clipboard.writeText(details)}
          >
            {copy.accessibility.copyTechnicalDetails}
          </button>
        </details>
      ) : null}
    </div>
  );
}
