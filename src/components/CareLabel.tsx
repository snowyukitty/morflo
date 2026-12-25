import { useRef } from "react";

import { copy } from "../i18n";
import { isEditable, type Session } from "../use-session";
import { ImageInspector } from "./ImageInspector";
import { VideoInspector } from "./VideoInspector";
import { DestinationPanel } from "./controls";
import { useDialog } from "./use-dialog";

/** The label sewn into the hem: every setting there is, for whoever wants them. */
export function CareLabel({ session }: { session: Session }) {
  const panel = useRef<HTMLElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const { closeLabel, activeFile: file, activeSettings: settings, selectedFiles } = session;
  useDialog(panel, close, closeLabel);
  if (!file || !settings) return null;
  const count = selectedFiles.filter(isEditable).length;
  return (
    <div
      className="scrim"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) closeLabel();
      }}
    >
      <aside
        ref={panel}
        className="care"
        role="dialog"
        aria-modal="true"
        aria-labelledby="care-title"
      >
        <button
          ref={close}
          type="button"
          className="care-close"
          aria-label={copy.yard.close}
          onClick={closeLabel}
        >
          ×
        </button>
        <h2 id="care-title">{copy.yard.ways.own}</h2>
        <p className="care-for" title={count > 1 ? undefined : file.name}>
          {count > 1 ? copy.inspector.selectedFiles(count) : file.name}
        </p>
        <fieldset disabled={!isEditable(file)}>
          <legend className="sr-only">{copy.inspector.controls}</legend>
          {file.kind === "image" ? (
            <ImageInspector
              file={file}
              settings={settings.image}
              capabilities={session.capabilities}
              onSettings={session.patchSelectedSettings}
            />
          ) : (
            <VideoInspector
              file={file}
              settings={settings.video}
              gif={settings.gif}
              capabilities={session.capabilities}
              onSettings={session.patchSelectedSettings}
            />
          )}
          <DestinationPanel settings={settings} onSettings={session.patchSelectedSettings} />
        </fieldset>
        <p className="care-never">
          <svg viewBox="0 0 48 40" aria-hidden="true">
            <path d="M4 10l5 25h30l5-25M4 13q5-6 10 0t10 0 10 0 10 0" />
            <path className="cross" d="M8 4l32 33M40 4L8 37" />
          </svg>
          {copy.yard.never}
        </p>
        <button type="button" className="go" onClick={closeLabel}>
          {copy.yard.done}
        </button>
      </aside>
    </div>
  );
}
