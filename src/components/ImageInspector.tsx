import { Aperture, ChevronDown, Layers3, TriangleAlert } from "lucide-react";

import { copy, engineText } from "../i18n";
import { filledWith, isSeeThrough } from "../lib/transparency";
import type { CapabilityRegistry, ImageSettings, MediaFile, ResizeMode } from "../types";
import {
  MetadataSelector,
  type OnSettings,
  QualitySelector,
  SettingGroup,
  SizeLimitControl,
  TechnicalDetails,
  Warnings,
} from "./controls";

export function ImageInspector({
  file,
  settings,
  capabilities,
  onSettings,
}: {
  file: MediaFile;
  settings: ImageSettings;
  capabilities: CapabilityRegistry;
  onSettings: OnSettings;
}) {
  const formats: ImageSettings["outputFormat"][] = ["jpeg", "png", "webp", "avif", "ico"];
  const alphaFlatten = filledWith(file, settings) !== undefined;
  return (
    <div className="inspector-content">
      <SettingGroup title={copy.image.outputFormat}>
        <div className="format-grid">
          {formats.map((format) => {
            const capability = capabilities.outputs.find((item) => item.format === format);
            const available = capability?.available ?? false;
            const description =
              format === "jpeg"
                ? copy.image.jpegDescription
                : format === "png" && isSeeThrough(file)
                  ? copy.image.pngAlphaDescription
                  : format === "webp"
                    ? copy.image.webpDescription
                    : format === "ico"
                      ? copy.image.icoDescription
                      : undefined;
            return (
              <button
                key={format}
                className={`format-choice${settings.outputFormat === format ? " is-selected" : ""}`}
                type="button"
                disabled={!available}
                aria-pressed={settings.outputFormat === format}
                title={!available ? engineText(capability?.reason) : undefined}
                aria-label={
                  description ? `${copy.formats[format]}. ${description}` : copy.formats[format]
                }
                onClick={() =>
                  onSettings((all, current) => {
                    if (current.kind === "image") all.image.outputFormat = format;
                    return all;
                  })
                }
              >
                <span>{copy.formats[format]}</span>
                {description ? <small>{description}</small> : null}
              </button>
            );
          })}
        </div>
      </SettingGroup>

      {settings.outputFormat !== "png" && settings.outputFormat !== "ico" ? (
        <QualitySelector
          value={settings.quality}
          onChange={(quality) =>
            onSettings((all) => {
              all.image.quality = quality;
              return all;
            })
          }
        />
      ) : null}

      {settings.outputFormat !== "ico" ? (
        <SettingGroup title={copy.image.dimensions}>
          <label className="select-field">
            <span className="sr-only">{copy.image.resizeMode}</span>
            <select
              value={settings.resizeMode}
              onChange={(event) => {
                const resizeMode = event.currentTarget.value as ResizeMode;
                onSettings((all) => {
                  all.image.resizeMode = resizeMode;
                  if (
                    (resizeMode === "width" ||
                      resizeMode === "contain" ||
                      resizeMode === "cover") &&
                    all.image.width === undefined
                  ) {
                    all.image.width = file.width ?? 1280;
                  }
                  if (
                    (resizeMode === "height" ||
                      resizeMode === "contain" ||
                      resizeMode === "cover") &&
                    all.image.height === undefined
                  ) {
                    all.image.height = file.height ?? 720;
                  }
                  if (resizeMode === "percentage" && all.image.percentage === undefined) {
                    all.image.percentage = 75;
                  }
                  return all;
                });
              }}
            >
              <option value="original">{copy.image.original}</option>
              <option value="width">{copy.image.setWidth}</option>
              <option value="height">{copy.image.setHeight}</option>
              <option value="percentage">{copy.image.percentage}</option>
              <option value="contain">{copy.image.contain}</option>
              <option value="cover">{copy.image.cover}</option>
            </select>
            <ChevronDown size={16} aria-hidden="true" />
          </label>
          {settings.resizeMode !== "original" ? (
            <div className="dimension-fields">
              {settings.resizeMode === "width" ||
              settings.resizeMode === "contain" ||
              settings.resizeMode === "cover" ? (
                <label>
                  <span>{copy.image.width}</span>
                  <input
                    type="number"
                    min={1}
                    max={32768}
                    step={1}
                    value={settings.width ?? ""}
                    onChange={(event) => {
                      const width = Number(event.currentTarget.value);
                      onSettings((all) => {
                        all.image.width = Number.isFinite(width) ? width : undefined;
                        return all;
                      });
                    }}
                  />
                  <small>{copy.units.pixels}</small>
                </label>
              ) : null}
              {settings.resizeMode === "height" ||
              settings.resizeMode === "contain" ||
              settings.resizeMode === "cover" ? (
                <label>
                  <span>{copy.image.height}</span>
                  <input
                    type="number"
                    min={1}
                    max={32768}
                    step={1}
                    value={settings.height ?? ""}
                    onChange={(event) => {
                      const height = Number(event.currentTarget.value);
                      onSettings((all) => {
                        all.image.height = Number.isFinite(height) ? height : undefined;
                        return all;
                      });
                    }}
                  />
                  <small>{copy.units.pixels}</small>
                </label>
              ) : null}
              {settings.resizeMode === "percentage" ? (
                <label>
                  <span>{copy.image.scale}</span>
                  <input
                    type="number"
                    min={1}
                    max={400}
                    step={1}
                    value={settings.percentage ?? ""}
                    onChange={(event) => {
                      const percentage = Number(event.currentTarget.value);
                      onSettings((all) => {
                        all.image.percentage = Number.isFinite(percentage)
                          ? percentage
                          : undefined;
                        return all;
                      });
                    }}
                  />
                  <small>{copy.units.percent}</small>
                </label>
              ) : null}
            </div>
          ) : null}
          <p className="field-note">{copy.image.aspectNote}</p>
        </SettingGroup>
      ) : null}

      {alphaFlatten ? (
        <div className="warning-card" role="note">
          <div className="warning-heading">
            <TriangleAlert size={17} />
            <strong>{copy.image.alphaTitle}</strong>
          </div>
          <p>{copy.image.alphaBody}</p>
          <label className="color-field">
            <span>{copy.image.background}</span>
            <input
              type="color"
              value={settings.background}
              onChange={(event) => {
                const background = event.currentTarget.value.toUpperCase();
                onSettings((all) => {
                  all.image.background = background;
                  return all;
                });
              }}
            />
            <code>{settings.background}</code>
          </label>
        </div>
      ) : null}

      {file.animated ? (
        <div className="warning-card" role="note">
          <div className="warning-heading">
            <Layers3 size={17} />
            <strong>{copy.image.animatedTitle}</strong>
          </div>
          <p>{copy.image.animatedBody}</p>
          <label className="animation-choice">
            <input
              type="checkbox"
              checked={settings.animation === "first"}
              onChange={(event) => {
                const useFirstFrame = event.currentTarget.checked;
                onSettings((all) => {
                  all.image.animation = useFirstFrame ? "first" : "ask";
                  return all;
                });
              }}
            />
            <span>{copy.image.firstFrame}</span>
          </label>
        </div>
      ) : null}

      {settings.outputFormat === "ico" ? (
        <div className="info-card">
          <Aperture size={18} />
          <div>
            <strong>{copy.image.icoTitle}</strong>
            <span>{copy.image.icoBody}</span>
          </div>
        </div>
      ) : null}

      <SizeLimitControl
        value={settings.maxOutputBytes}
        media="image"
        lossless={settings.outputFormat === "png" || settings.outputFormat === "ico"}
        onChange={(maxOutputBytes) =>
          onSettings((all, current) => {
            if (current.kind === "image") all.image.maxOutputBytes = maxOutputBytes;
            return all;
          })
        }
      />

      {settings.outputFormat !== "ico" ? (
        <MetadataSelector
          value={settings.metadata}
          onChange={(metadata) =>
            onSettings((all) => {
              all.image.metadata = metadata;
              return all;
            })
          }
        />
      ) : null}
      <Warnings
        warnings={file.warnings.filter((warning) => warning.code !== "animated-input")}
      />
      <TechnicalDetails file={file} output={copy.formats[settings.outputFormat]} />
    </div>
  );
}
