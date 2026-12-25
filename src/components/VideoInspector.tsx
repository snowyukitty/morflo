import { copy, engineText } from "../i18n";
import type {
  CapabilityRegistry,
  ConversionSettings,
  MediaFile,
  Resolution,
  VideoSettings,
} from "../types";
import {
  MetadataSelector,
  type OnSettings,
  QualitySelector,
  SegmentedControl,
  SettingGroup,
  SizeLimitControl,
  TechnicalDetails,
  Warnings,
} from "./controls";

export function VideoInspector({
  file,
  settings,
  gif,
  capabilities,
  onSettings,
}: {
  file: MediaFile;
  settings: VideoSettings;
  gif: ConversionSettings["gif"];
  capabilities: CapabilityRegistry;
  onSettings: OnSettings;
}) {
  const formats: VideoSettings["outputFormat"][] = ["mp4", "webm", "gif"];
  return (
    <div className="inspector-content">
      <SettingGroup title={copy.video.result} hint={copy.video.outcomeHint}>
        <div className="format-grid is-wide">
          {formats.map((format) => {
            const capability = capabilities.outputs.find((item) => item.format === format);
            const available = capability?.available ?? false;
            const description =
              format === "mp4"
                ? copy.video.mp4Description
                : format === "webm"
                  ? copy.video.webmDescription
                  : copy.video.gifDescription;
            return (
              <button
                key={format}
                className={`format-choice${settings.outputFormat === format ? " is-selected" : ""}`}
                type="button"
                disabled={!available}
                aria-pressed={settings.outputFormat === format}
                title={!available ? engineText(capability?.reason) : undefined}
                onClick={() =>
                  onSettings((all, current) => {
                    if (current.kind === "video") {
                      all.video.outputFormat = format;
                      if (format === "gif") all.video.maxOutputBytes = undefined;
                    }
                    return all;
                  })
                }
              >
                <span>{copy.formats[format]}</span>
                <small>{description}</small>
              </button>
            );
          })}
        </div>
      </SettingGroup>

      {settings.outputFormat === "gif" ? (
        <GifNumbers gif={gif} onSettings={onSettings} />
      ) : (
        <>
          <SizeLimitControl
            value={settings.maxOutputBytes}
            media="video"
            onChange={(maxOutputBytes) =>
              onSettings((all, current) => {
                if (current.kind === "video" && all.video.outputFormat !== "gif")
                  all.video.maxOutputBytes = maxOutputBytes;
                return all;
              })
            }
          />
          <SettingGroup title={copy.video.resolution}>
            <SegmentedControl
              label={copy.video.outputResolution}
              value={settings.resolution}
              options={[
                ["original", copy.video.original],
                ["1080p", copy.video.hd1080],
                ["720p", copy.video.hd720],
              ]}
              onChange={(resolution) =>
                onSettings((all) => {
                  all.video.resolution = resolution as Resolution;
                  return all;
                })
              }
            />
            <p className="field-note">{copy.video.noUpscale}</p>
          </SettingGroup>
          <QualitySelector
            value={settings.quality}
            onChange={(quality) =>
              onSettings((all) => {
                all.video.quality = quality;
                return all;
              })
            }
          />
          <MetadataSelector
            value={settings.metadata}
            onChange={(metadata) =>
              onSettings((all) => {
                all.video.metadata = metadata;
                return all;
              })
            }
          />
        </>
      )}
      <Warnings warnings={file.warnings} />
      <TechnicalDetails file={file} output={copy.formats[settings.outputFormat]} />
    </div>
  );
}

/** The moment and the preset live on the line; the exact numbers live here. */
function GifNumbers({
  gif,
  onSettings,
}: {
  gif: ConversionSettings["gif"];
  onSettings: OnSettings;
}) {
  const setGif = (patch: Partial<ConversionSettings["gif"]>) =>
    onSettings((all) => ({ ...all, gif: { ...all.gif, ...patch } }));
  return (
    <SettingGroup title={copy.formats.gif}>
      <div className="dimension-fields">
        <label>
          <span>{copy.gif.width}</span>
          <input
            type="number"
            min={160}
            max={1280}
            step={2}
            value={gif.width}
            onChange={(event) => setGif({ width: Number(event.currentTarget.value) })}
          />
        </label>
        <label>
          <span>{copy.gif.frameRate}</span>
          <input
            type="number"
            min={5}
            max={30}
            value={gif.fps}
            onChange={(event) => setGif({ fps: Number(event.currentTarget.value) })}
          />
        </label>
        <label>
          <span>{copy.gif.loop}</span>
          <select
            value={gif.loop}
            onChange={(event) =>
              setGif({ loop: event.currentTarget.value as "forever" | "once" })
            }
          >
            <option value="forever">{copy.gif.forever}</option>
            <option value="once">{copy.gif.once}</option>
          </select>
        </label>
      </div>
      <p className="field-note">{copy.gif.noLimit}</p>
    </SettingGroup>
  );
}
