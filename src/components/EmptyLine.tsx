import { useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";

import gifPicture from "../assets/journeys/gif.webp";
import icoPicture from "../assets/journeys/ico.webp";
import jpegPicture from "../assets/journeys/jpeg.webp";
import mp4Picture from "../assets/journeys/mp4.webp";
import webpPicture from "../assets/journeys/webp.webp";
import { copy } from "../i18n";
import type { Session } from "../use-session";
import { Cloth } from "../yard/cloth";
import { Peg } from "../yard/drawings";
import type { Yard } from "../yard/layout";
import { Hanging, Rope } from "../yard/Rope";
import { scene } from "../yard/scene";
import { Thumb } from "./Weight";

/** Nothing on the line yet: one clean sheet to put a file on. */
export function EmptyLine({
  session,
  yard,
  chooseButtonRef,
}: {
  session: Session;
  yard: Yard;
  chooseButtonRef: RefObject<HTMLButtonElement | null>;
}) {
  const { capabilities, engineBusy, busyAdding, demoState } = session;
  const { engine } = capabilities;
  const width = Math.min(640, yard.width * 0.52);
  const height = Math.min(380, yard.bandTop - yard.ropeY - 90);
  const left = (yard.width - width) / 2;
  const imagesOnly = engine.source === "native";
  const missing =
    !engineBusy && !engine.available && (demoState !== null || "isTauri" in window);

  // Only what the engine on this computer can really finish.
  const journeys = [
    { from: copy.formats.png, to: copy.formats.jpeg, picture: jpegPicture, ratio: 4 / 3 },
    { from: copy.empty.photos, to: copy.formats.webp, picture: webpPicture, ratio: 1 },
    ...(imagesOnly
      ? [{ from: copy.empty.icon, to: copy.formats.ico, picture: icoPicture, ratio: 3 / 4 }]
      : [
          { from: copy.formats.mov, to: copy.formats.mp4, picture: mp4Picture, ratio: 4 / 3 },
          { from: copy.empty.video, to: copy.formats.gif, picture: gifPicture, ratio: 4 / 3 },
        ]),
  ];
  const start = yard.width * 0.46;
  const step = (yard.width - 40 - start) / journeys.length;

  return (
    <section className="empty-line" aria-labelledby="empty-title">
      <Sheet session={session} yard={yard} box={{ left, width, height }} />
      <div
        className="sheet-front"
        style={{ left, width, top: yard.ropeY + 34, height }}
        data-testid="drop-landing"
      >
        <h1 id="empty-title" className="sr-only">
          {copy.yard.sheet}
        </h1>
        <button
          ref={chooseButtonRef}
          className="go"
          type="button"
          onClick={() => void session.handleChooseFiles()}
          disabled={busyAdding}
        >
          {busyAdding ? copy.live.inspecting : copy.chooseFiles}
        </button>
      </div>
      <Rope
        points={[
          { x: -10, y: yard.ropeY - 6 },
          { x: left + width * 0.05, y: yard.ropeY + 30 },
          { x: left + width * 0.5, y: yard.ropeY + 36 },
          { x: left + width * 0.95, y: yard.ropeY + 30 },
          { x: yard.width + 10, y: yard.ropeY - 6 },
        ]}
      />
      {[0.05, 0.5, 0.95].map((share, index) => (
        <span
          key={share}
          className="pegs"
          style={{
            left: left + width * share - 10,
            top: yard.ropeY + (index === 1 ? 20 : 14),
          }}
        >
          <Peg tone={index === 1 ? "alt" : "plain"} />
        </span>
      ))}

      <div
        className="home-note"
        style={{ left: yard.width * 0.075, width: yard.width * 0.33, top: yard.bandTop + 30 }}
      >
        <strong>{copy.yard.home}</strong>
        {engineBusy ? (
          <p role="status">{copy.diagnostics.checking}</p>
        ) : missing ? (
          <p role="alert">
            {copy.engineMissing}. {copy.empty.diagnostics}
          </p>
        ) : (
          <p>{imagesOnly ? copy.diagnostics.nativeBody : copy.empty.formats}</p>
        )}
        {missing || (imagesOnly && !engineBusy) ? (
          <button
            className="link"
            type="button"
            onClick={(event) => session.openDiagnostics(event.currentTarget)}
          >
            {copy.action.diagnostics}
          </button>
        ) : null}
      </div>

      <Rope
        indoor
        hooks={[[start, yard.waysY]]}
        points={[
          { x: start, y: yard.waysY },
          ...journeys.map(({ to }, index) => ({
            x: start + step * (index + 0.5),
            y: yard.waysY,
            weight: `journey:${to}`,
          })),
          { x: yard.width + 10, y: yard.waysY - 2 },
        ]}
      />
      <ul
        className="journeys"
        style={{ left: start, top: yard.bandTop, width: yard.width - 40 - start }}
        aria-label={copy.accessibility.commonConversions}
      >
        {journeys.map(({ from, to, picture, ratio }, index) => (
          <li key={to}>
            <Hanging weight={`journey:${to}`} dip={[16, 9, 15, 12][index] ?? 10} from={0}>
              <Peg tone={index % 2 ? "alt" : "plain"} />
              <Thumb
                url={picture}
                ratio={ratio}
                width={yard.tight ? 74 : 112}
                height={yard.tight ? 62 : 84}
              />
            </Hanging>
            <span className="journey">
              {from} <span aria-hidden="true">→</span> <strong>{to}</strong>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The sheet itself. It stirs when it appears or is touched, then hangs still. */
function Sheet({
  session,
  yard,
  box,
}: {
  session: Session;
  yard: Yard;
  box: { left: number; width: number; height: number };
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const cloth = useRef<Cloth>(undefined);
  const [flat, setFlat] = useState(false);
  const stirred = useRef(0);
  const pointer = useRef({ x: 0, y: 0 });
  const { dragActive, theme, capabilities } = session;
  const title = dragActive ? copy.yard.letGo : copy.yard.sheet;
  const note = capabilities.engine.source === "native" ? "" : copy.yard.sheetNote;
  const top = yard.ropeY + 34;
  const latest = useRef({ dragActive, night: theme === "dark" });

  useEffect(() => {
    const target = canvas.current;
    if (!target) return;
    const made = Cloth.on(target);
    cloth.current = made;
    const hangFlat = () => setFlat(true);
    if (!made) {
      hangFlat();
      return;
    }
    target.addEventListener("webglcontextlost", hangFlat);
    const stop = scene.paint(() => {
      const { dragActive: over, night } = latest.current;
      const resting = Math.max(0, 1 - Math.max(0, stirred.current - 90) / 160);
      const busy = !scene.calm && (over || stirred.current < 420);
      if (busy) {
        stirred.current += 1;
        made.step(over ? 2 : 0.85 * resting);
      }
      made.draw(night);
      return busy;
    });
    return () => {
      stop();
      target.removeEventListener("webglcontextlost", hangFlat);
      made.leave();
      cloth.current = undefined;
    };
  }, []);

  useEffect(() => {
    latest.current = { dragActive, night: theme === "dark" };
    stirred.current = Math.min(stirred.current, 90);
    scene.wake();
  }, [dragActive, theme]);

  useEffect(() => {
    const made = cloth.current;
    if (!made) return;
    made.place(
      { width: yard.width, height: yard.bandTop },
      { x: box.left, y: top, width: box.width, height: box.height },
    );
    for (let step = 0; step < 120; step += 1) made.step(0);
    stirred.current = 0;
    scene.wake();
  }, [yard.width, yard.bandTop, box.left, box.width, box.height, top]);

  useEffect(() => {
    let wanted = true;
    void document.fonts.ready.then(() => {
      if (!wanted) return;
      const picture = sheetPicture(title, note, box.height / box.width);
      if (picture) cloth.current?.print(picture);
      scene.wake();
    });
    return () => {
      wanted = false;
    };
  }, [title, note, box.height, box.width]);

  const brush = (event: PointerEvent) => {
    const { clientX: x, clientY: y } = event;
    const limit = (value: number) => Math.max(-40, Math.min(40, value));
    cloth.current?.touch(x, y, limit(x - pointer.current.x), limit(y - pointer.current.y));
    pointer.current = { x, y };
    stirred.current = 0;
    scene.wake();
  };
  return (
    <div
      className="sheet"
      style={{ height: yard.bandTop }}
      onPointerMove={brush}
      aria-hidden="true"
    >
      <canvas ref={canvas} hidden={flat} style={{ width: yard.width, height: yard.bandTop }} />
      {flat ? (
        <div
          className="sheet-flat"
          style={{ left: box.left, top, width: box.width, height: box.height }}
        >
          <strong>{title}</strong>
          {note}
        </div>
      ) : null}
    </div>
  );
}

/** A linen sheet with a stitched hem and the invitation printed on it. */
function sheetPicture(
  title: string,
  note: string,
  shape: number,
): HTMLCanvasElement | undefined {
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = Math.round(1280 * shape);
  const context = canvas.getContext("2d");
  if (!context) return undefined;
  const styles = getComputedStyle(document.documentElement);
  context.fillStyle = "#fffaf0";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = "rgba(64,16,15,.28)";
  context.lineWidth = 3;
  context.setLineDash([13, 10]);
  context.strokeRect(11, 11, canvas.width - 22, canvas.height - 22);
  context.fillStyle = "#40100f";
  context.textAlign = "center";
  let size = 118;
  do {
    context.font = `400 ${size}px ${styles.getPropertyValue("--big")}`;
    size -= 4;
  } while (size > 30 && context.measureText(title).width > 1080);
  context.fillText(title, 640, canvas.height * 0.36);
  context.font = `600 44px ${styles.getPropertyValue("--text")}`;
  context.fillText(note, 640, canvas.height * 0.36 + 78);
  return canvas;
}
