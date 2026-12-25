import { copy } from "../i18n";
import { cutShort } from "../lib/cut-short";
import { formatBytes } from "../lib/format";
import { useSourcePicture } from "../lib/pictures";
import type { MediaFile } from "../types";
import type { Session } from "../use-session";
import { Basket } from "../yard/drawings";
import type { Yard } from "../yard/layout";
import { measuredSize, resultFill } from "./Line";

/** Save, where it goes, and the basket with what was really saved. */
export function SaveCorner({ session, yard }: { session: Session; yard: Yard }) {
  const { files, readyFiles, runningFiles, screen, activeFile, capabilities, choices } =
    session;
  const saved = files.filter((file) => file.status === "succeeded");
  const sizes = readyFiles.map((file) => ({
    from: file.sizeBytes,
    to: measuredSize(session, file),
  }));
  const images = readyFiles.filter((file) => file.kind === "image").length;
  const videos = readyFiles.length - images;
  const measured = sizes.flatMap(({ from, to }) => (to === undefined ? [] : [{ from, to }]));
  // A total is a promise about every picture, so it waits until all are measured.
  const total =
    readyFiles.length > 1 && images > 0 && measured.length === images
      ? `${formatBytes(measured.reduce((sum, { from }) => sum + from, 0))} → ${formatBytes(measured.reduce((sum, { to }) => sum + to, 0))}`
      : undefined;
  const custom = readyFiles.some(
    (file) => session.settingsById[file.id]?.destination === "custom",
  );
  const chosen = choices?.chosen;
  const others = readyFiles.filter((file) => file.kind === "image" && file !== activeFile);
  const same =
    screen === "line" &&
    chosen !== undefined &&
    chosen !== "own" &&
    activeFile?.status === "ready" &&
    !session.isHeldBack(activeFile) &&
    others.length > 0 &&
    !session.allWashed(chosen);
  // Said before saving, also for files that are not on screen.
  const filled = readyFiles.filter(
    (file) => file.kind === "image" && resultFill(session, file),
  ).length;
  const heavier = measured.filter(({ from, to }) => to > from).length;
  const heldBack = files.filter(session.isHeldBack).length;
  const early = readyFiles.filter((file) => file.kind === "video" && cutShort(file)).length;
  const stopping = runningFiles.length > 0 && runningFiles.every(session.isStopping);
  const engineReady = capabilities.engine.available;
  return (
    <div
      className="save-corner"
      style={{ top: yard.bandTop + 26, width: yard.saveWidth, maxHeight: yard.bandHeight - 26 }}
    >
      {runningFiles.length > 0 ? (
        <button
          className="go"
          type="button"
          disabled={stopping}
          onClick={() => void session.cancelAll()}
        >
          {stopping ? copy.yard.stopping : copy.cancelAll}{" "}
          <span>{copy.action.active(runningFiles.length)}</span>
        </button>
      ) : readyFiles.length > 0 ? (
        <button
          className="go"
          type="button"
          disabled={!engineReady || session.preparingRetries}
          title={copy.accessibility.convertShortcut}
          onClick={() => void session.startConversions()}
        >
          {session.preparingRetries
            ? copy.action.preparingRetries
            : files.length === 1
              ? copy.yard.save
              : copy.yard.saveMany(readyFiles.length)}{" "}
          {total ? (
            <span>
              {total}
              {videos > 0 ? copy.yard.andVideos(videos) : ""}
            </span>
          ) : null}
        </button>
      ) : heldBack > 0 && saved.length === 0 ? (
        <button className="go" type="button" disabled>
          {copy.yard.save}
        </button>
      ) : saved.length > 0 ? (
        <button
          className="go"
          type="button"
          disabled={session.preparingRetries}
          onClick={session.clearQueue}
        >
          {copy.yard.clear} <span>{copy.yard.savedAll(saved.length)}</span>
        </button>
      ) : (
        <button className="go" type="button" onClick={() => void session.handleChooseFiles()}>
          {copy.chooseFiles}
        </button>
      )}
      <div className="save-row">
        {engineReady ? (
          readyFiles.length > 0 ? (
            <button type="button" className="link" onClick={session.openLabel}>
              {custom
                ? copy.completion.chosenFolder
                : files.length > 1
                  ? copy.yard.besideEach
                  : copy.yard.beside}
            </button>
          ) : null
        ) : (
          <button
            type="button"
            className="link"
            onClick={(event) => session.openDiagnostics(event.currentTarget)}
          >
            {copy.action.diagnostics}
          </button>
        )}
        {files.length > 1 ? (
          <button
            type="button"
            className="link"
            onClick={() =>
              screen === "line"
                ? session.showAll()
                : activeFile && session.showOnLine(activeFile.id)
            }
          >
            {screen === "line" ? copy.yard.seeAll(files.length) : copy.yard.back}
          </button>
        ) : null}
        {same ? (
          <button
            type="button"
            className="link"
            onClick={() => session.wash(readyFiles, chosen, session.shownLimit)}
          >
            {copy.yard.washAll(others.length + 1)}
          </button>
        ) : null}
      </div>
      {(files.length > 1 && heldBack + early > 0) ||
      (readyFiles.length > 1 && filled + heavier > 0) ? (
        <p className="save-note" role="status">
          {heldBack > 0 ? <span>{copy.yard.leftOut(heldBack)}</span> : null}
          {early > 0 ? <span>{copy.yard.endEarly(early)}</span> : null}
          {readyFiles.length > 1 && filled > 0 ? (
            <span>{copy.yard.filledMany(filled)}</span>
          ) : null}
          {readyFiles.length > 1 && heavier > 0 ? (
            <span>{copy.yard.heavierMany(heavier)}</span>
          ) : null}
        </p>
      ) : null}
      <SavedBasket session={session} files={saved.slice(-4)} />
    </div>
  );
}

function SavedBasket({ session, files }: { session: Session; files: MediaFile[] }) {
  return (
    <div className="basket-place" aria-hidden="true">
      <Basket>
        {files.map((file, index) => (
          <Folded key={file.id} file={file} index={index} behind={resultFill(session, file)} />
        ))}
      </Basket>
    </div>
  );
}

function Folded({
  file,
  index,
  behind,
}: {
  file: MediaFile;
  index: number;
  behind: string | undefined;
}) {
  const picture = useSourcePicture(file);
  return (
    <g
      transform={`translate(${36 + index * 48} ${6 + (index % 2) * 8}) rotate(${-10 + index * 7} 30 30)`}
    >
      <rect width="62" height="62" fill="#fffaf0" />
      {behind ? <rect x="4" y="4" width="54" height="54" fill={behind} /> : null}
      {picture ? (
        <image
          href={picture}
          x="4"
          y="4"
          width="54"
          height="54"
          preserveAspectRatio="xMidYMid slice"
        />
      ) : null}
    </g>
  );
}
