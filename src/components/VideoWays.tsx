import { useRef, type PointerEvent } from "react";

import { copy, engineText } from "../i18n";
import { formatMomentTime } from "../lib/format";
import { plannedSettings } from "../lib/ledger";
import type {
  ConversionSettings,
  GifPreset,
  MediaFile,
  Quality,
  VideoSettings,
} from "../types";
import type { Session } from "../use-session";
import { Peg } from "../yard/drawings";
import type { Yard } from "../yard/layout";
import { Rope } from "../yard/Rope";
import { waysEnd } from "./Ways";

const FRAMES = 7;
const presets: Record<GifPreset, { width: number; fps: number; quality: Quality }> = {
  chat: { width: 360, fps: 10, quality: "smaller" },
  web: { width: 540, fps: 12, quality: "balanced" },
  high: { width: 720, fps: 18, quality: "best" },
};

/** What a video can become. A GIF is a moment held between two pegs. */
export function VideoWays({
  session,
  file,
  yard,
}: {
  session: Session;
  file: MediaFile;
  yard: Yard;
}) {
  const settings = session.activeSettings;
  if (!settings) return null;
  const { outputFormat } = settings.video;
  const start = yard.tight ? 142 : 264;
  const end = waysEnd(yard);
  const fixed = file.status !== "ready" && file.status !== "canceled";
  const formats: VideoSettings["outputFormat"][] = ["mp4", "webm", "gif"];
  const notes = {
    mp4: copy.video.mp4Description,
    webm: copy.video.webmDescription,
    gif: copy.video.gifDescription,
  };
  return (
    <>
      <Rope
        indoor
        points={
          outputFormat === "gif"
            ? [
                { x: start - 14, y: yard.waysY + 4 },
                { x: (start + end) / 2, y: yard.waysY + 8 },
                { x: end + 6, y: yard.waysY + 4 },
              ]
            : [
                { x: start - 10, y: yard.waysY + 8 },
                { x: end, y: yard.waysY + 8 },
              ]
        }
      />
      <div
        className="video-ways"
        role="group"
        aria-label={copy.video.result}
        style={{
          left: yard.tight ? 16 : 30,
          top: yard.bandTop + 20,
          width: start - (yard.tight ? 60 : 86),
        }}
      >
        {formats.map((format) => {
          const capability = session.capabilities.outputs.find(
            (output) => output.format === format,
          );
          const available = capability?.available ?? false;
          return (
            <button
              key={format}
              type="button"
              className="video-way"
              aria-pressed={outputFormat === format}
              disabled={fixed || !available}
              title={available ? undefined : engineText(capability?.reason)}
              onClick={() => session.chooseVideo(file.id, format)}
            >
              <b>{copy.formats[format]}</b> <span>{notes[format]}</span>
            </button>
          );
        })}
      </div>
      {outputFormat === "gif" ? (
        <Moment
          session={session}
          file={file}
          gif={settings.gif}
          yard={yard}
          start={start}
          end={end - 8}
          fixed={fixed}
        />
      ) : (
        <div className="video-plan" style={{ left: start + 10, top: yard.bandTop + 62 }}>
          <p>{plannedSettings(file, settings)}</p>
          <button type="button" className="link" disabled={fixed} onClick={session.openLabel}>
            {copy.yard.videoSettings}
          </button>
        </div>
      )}
    </>
  );
}

function Moment({
  session,
  file,
  gif,
  yard,
  start,
  end,
  fixed,
}: {
  session: Session;
  file: MediaFile;
  gif: ConversionSettings["gif"];
  yard: Yard;
  start: number;
  end: number;
  fixed: boolean;
}) {
  const from = useRef<HTMLInputElement>(null);
  const to = useRef<HTMLInputElement>(null);
  const { pictures } = session;
  const duration = Math.max(file.durationSeconds ?? 10, 0.1);
  const gap = Math.min(0.5, duration);
  const chosen = Math.max(0, gif.endSeconds - gif.startSeconds);
  const heavy = chosen * gif.fps * (gif.width / 540) ** 2;
  const width = end - start;
  const place = (seconds: number) =>
    start + Math.min(1, Math.max(0, seconds / duration)) * width;
  const set = (patch: Partial<ConversionSettings["gif"]>) => session.setGif(file.id, patch);
  const frames = pictures.storyboard;
  const step = width / FRAMES;
  const across = step - 7;
  const frameHeight = Math.min(78, across * 0.75);

  const grab = (event: PointerEvent<HTMLDivElement>) => {
    if (fixed || (event.target as HTMLElement).tagName === "INPUT") return;
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width <= 0) return;
    const at = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)) * duration;
    // The pegs move in tenths, as they do from the keyboard and as they are shown.
    const seconds = Math.min(duration, Math.round(at * 10) / 10);
    const nearStart =
      Math.abs(seconds - gif.startSeconds) <= Math.abs(seconds - gif.endSeconds);
    if (nearStart) set({ startSeconds: Math.min(seconds, gif.endSeconds - gap) });
    else set({ endSeconds: Math.max(seconds, gif.startSeconds + gap) });
    (nearStart ? from : to).current?.focus();
  };
  const grips = [
    {
      ref: from,
      label: copy.accessibility.gifStart,
      value: gif.startSeconds,
      min: 0,
      max: Math.max(0, gif.endSeconds - gap),
      change: (seconds: number) =>
        set({ startSeconds: Math.min(seconds, gif.endSeconds - gap) }),
    },
    {
      ref: to,
      label: copy.accessibility.gifEnd,
      value: gif.endSeconds,
      min: Math.min(duration, gif.startSeconds + gap),
      max: duration,
      change: (seconds: number) =>
        set({ endSeconds: Math.max(seconds, gif.startSeconds + gap) }),
    },
  ];
  return (
    <div
      role="group"
      aria-label={copy.accessibility.gifRange}
      aria-busy={pictures.storyboardLoading}
    >
      <div
        className="moment-strip"
        style={{ left: start, top: yard.bandTop + 34, width }}
        onPointerDown={grab}
      >
        {Array.from({ length: FRAMES }, (_, index) => {
          const seconds = ((index + 0.5) / FRAMES) * duration;
          const out = seconds < gif.startSeconds || seconds > gif.endSeconds;
          const frame = frames?.[index];
          const size = { width: across, height: frameHeight };
          return (
            <span
              key={index}
              className={`moment-frame${out ? " is-out" : ""}`}
              style={{ left: step * index + 3, ...size }}
            >
              {frame ? <img src={frame} alt="" draggable={false} /> : null}
            </span>
          );
        })}
      </div>
      {grips.map(({ ref, label, value, min, max, change }) => {
        // Each handle covers only its own part of the rope, so neither hides the other.
        const reach = ((max - min) / duration) * width;
        return (
          <div key={label} className="moment-grip">
            <input
              ref={ref}
              type="range"
              min={min}
              max={max}
              step={0.1}
              value={value}
              disabled={fixed}
              aria-label={label}
              aria-valuetext={copy.accessibility.gifTime(formatMomentTime(value))}
              style={{ left: place(min) - 22, top: yard.bandTop + 14, width: reach + 44 }}
              onChange={(event) => change(Number(event.currentTarget.value))}
            />
            <span
              className="grip"
              style={{ left: place(value) - 16, top: yard.bandTop + 6 }}
              aria-hidden="true"
            >
              <Peg tone="hot" />
              <span>{formatMomentTime(value)}</span>
            </span>
          </div>
        );
      })}
      <div
        className="moment-choices"
        style={{
          left: start,
          top:
            yard.bandTop + (yard.tight ? Math.max(96, 44 + frameHeight) : yard.bandHeight - 74),
          width,
        }}
      >
        <span className="choices" role="group" aria-label={copy.gif.preset}>
          {(["chat", "web", "high"] as const).map((preset) => (
            <button
              key={preset}
              type="button"
              className="pill"
              disabled={fixed}
              aria-pressed={gif.preset === preset}
              onClick={() => set({ preset, ...presets[preset] })}
            >
              {copy.gif[preset]}
            </button>
          ))}
        </span>
        <button
          type="button"
          className="link"
          disabled={fixed || pictures.clipLoading}
          onClick={() => void session.previewGifRange(file, gif)}
        >
          {pictures.clipLoading ? copy.accessibility.preparingSelectedPreview : copy.yard.play}
        </button>
        <button type="button" className="link" disabled={fixed} onClick={session.openLabel}>
          {copy.yard.change}
        </button>
        <p>
          <b>{copy.gif.selectedSeconds(chosen)}</b>
          {" · "}
          {heavy > 120 ? copy.yard.longGif : copy.yard.moment}
        </p>
      </div>
    </div>
  );
}
