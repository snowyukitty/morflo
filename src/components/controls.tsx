import { ChevronDown, FolderOpen, Info, TriangleAlert } from "lucide-react";
import { type ReactNode, useState } from "react";

import { copy, engineText } from "../i18n";
import { chooseOutputFolder } from "../lib/backend";
import { extensionLabel } from "../lib/format";
import type {
  CollisionPolicy,
  ConversionSettings,
  MediaFile,
  MetadataPolicy,
  Quality,
} from "../types";

/** Changes the settings of every file the label was opened for. */
export type OnSettings = (
  patcher: (settings: ConversionSettings, file: MediaFile) => ConversionSettings,
) => void;

export function SettingGroup({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <section className="setting-group">
      <div className="setting-title">
        <h3>{title}</h3>
        {hint ? <span>{hint}</span> : null}
      </div>
      {children}
    </section>
  );
}

export function SizeLimitControl({
  value,
  media,
  lossless = false,
  onChange,
}: {
  value?: number | undefined;
  media: "image" | "video";
  lossless?: boolean;
  onChange: (value: number | undefined) => void;
}) {
  const [unit, setUnit] = useState<"KB" | "MB">("MB");
  const factor = unit === "KB" ? 1_000 : 1_000_000;
  const [entry, setEntry] = useState({ bytes: value, unit, text: "" });
  const inputValue =
    entry.bytes === value && entry.unit === unit && entry.text !== ""
      ? entry.text
      : value === undefined || value === 0
        ? ""
        : String(value / factor);
  const enabled = value !== undefined;
  const valid =
    value === undefined ||
    (Number.isSafeInteger(value) && value >= 1_000 && value <= 100_000_000_000);
  return (
    <SettingGroup title={copy.limit.title} hint={copy.limit.hint}>
      <label className="size-limit-toggle">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(event) =>
            onChange(
              event.currentTarget.checked
                ? media === "image"
                  ? 1_000_000
                  : 10_000_000
                : undefined,
            )
          }
        />
        {copy.limit.toggle}
      </label>
      {enabled ? (
        <>
          <div className="size-limit-fields">
            <label>
              <span className="sr-only">{copy.limit.maximum}</span>
              <input
                type="number"
                min={1_000 / factor}
                max={100_000_000_000 / factor}
                step="any"
                value={inputValue}
                aria-invalid={!valid}
                onChange={(event) => {
                  const text = event.currentTarget.value;
                  const parsed = Math.round(Number(text) * factor);
                  const bytes = Number.isSafeInteger(parsed) ? parsed : 0;
                  setEntry({ bytes, unit, text });
                  onChange(bytes);
                }}
              />
            </label>
            <label className="select-field">
              <span className="sr-only">{copy.limit.unit}</span>
              <select
                value={unit}
                onChange={(event) => setUnit(event.currentTarget.value as "KB" | "MB")}
              >
                <option value="KB">{copy.units.kilobytes}</option>
                <option value="MB">{copy.units.megabytes}</option>
              </select>
            </label>
          </div>
          {!valid ? (
            <p className="field-note" role="alert">
              {copy.limit.range}
            </p>
          ) : null}
          <p className="field-note">
            {lossless
              ? copy.limit.lossless
              : media === "video"
                ? copy.limit.video
                : copy.limit.image}
          </p>
          <p className="field-note">{copy.limit.promise}</p>
        </>
      ) : null}
      <p className="field-note">{copy.limit.sameFormat}</p>
    </SettingGroup>
  );
}

export function QualitySelector({
  value,
  onChange,
}: {
  value: Quality;
  onChange: (value: Quality) => void;
}) {
  return (
    <SettingGroup title={copy.quality.title}>
      <SegmentedControl
        label={copy.quality.label}
        value={value}
        options={[
          ["smaller", copy.quality.smaller],
          ["balanced", copy.quality.balanced],
          ["best", copy.quality.best],
        ]}
        onChange={(next) => onChange(next as Quality)}
      />
    </SettingGroup>
  );
}

export function SegmentedControl({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly (readonly [string, string])[];
  onChange: (value: string) => void;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([optionValue, optionLabel]) => (
        <button
          key={optionValue}
          className={value === optionValue ? "is-selected" : ""}
          type="button"
          aria-pressed={value === optionValue}
          onClick={() => onChange(optionValue)}
        >
          {optionLabel}
        </button>
      ))}
    </div>
  );
}

export function MetadataSelector({
  value,
  onChange,
}: {
  value: MetadataPolicy;
  onChange: (value: MetadataPolicy) => void;
}) {
  return (
    <SettingGroup title={copy.metadata.title}>
      <div className="metadata-choice">
        <label htmlFor="metadata-remove" aria-label={copy.metadata.remove}>
          <input
            id="metadata-remove"
            type="radio"
            name="metadata"
            checked={value === "remove"}
            onChange={() => onChange("remove")}
          />
          <span>
            <strong>{copy.metadata.remove}</strong>
            <small>{copy.metadata.removeNote}</small>
          </span>
        </label>
        <label htmlFor="metadata-preserve" aria-label={copy.metadata.preserve}>
          <input
            id="metadata-preserve"
            type="radio"
            name="metadata"
            checked={value === "preserve"}
            onChange={() => onChange("preserve")}
          />
          <span>
            <strong>{copy.metadata.preserve}</strong>
            <small>{copy.metadata.preserveNote}</small>
          </span>
        </label>
      </div>
    </SettingGroup>
  );
}

export function Warnings({ warnings }: { warnings: MediaFile["warnings"] }) {
  if (warnings.length === 0) return null;
  return (
    <div className="warnings-list">
      {warnings.map((warning) => (
        <div className={`inline-alert ${warning.severity}`} key={warning.code} role="note">
          {warning.severity === "warning" ? <TriangleAlert size={17} /> : <Info size={17} />}
          <div>
            <strong>{engineText(warning.title)}</strong>
            <span>{engineText(warning.message)}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

export function TechnicalDetails({ file, output }: { file: MediaFile; output: string }) {
  return (
    <details className="technical-details">
      <summary>
        {copy.technicalDetails}
        <ChevronDown size={15} />
      </summary>
      <dl>
        <div>
          <dt>{copy.technical.input}</dt>
          <dd>{extensionLabel(file.extension)}</dd>
        </div>
        <div>
          <dt>{copy.technical.output}</dt>
          <dd>{output}</dd>
        </div>
        {file.videoCodec ? (
          <div>
            <dt>{copy.technical.video}</dt>
            <dd>{file.videoCodec}</dd>
          </div>
        ) : null}
        {file.videoTracks !== undefined ? (
          <div>
            <dt>{copy.technical.videoTracks}</dt>
            <dd>{file.videoTracks}</dd>
          </div>
        ) : null}
        {file.audioTracks !== undefined ? (
          <div>
            <dt>{copy.technical.audioTracks}</dt>
            <dd>{file.audioTracks}</dd>
          </div>
        ) : null}
        {file.subtitleTracks !== undefined ? (
          <div>
            <dt>{copy.technical.subtitles}</dt>
            <dd>{file.subtitleTracks}</dd>
          </div>
        ) : null}
        {file.chapterCount !== undefined ? (
          <div>
            <dt>{copy.technical.chapters}</dt>
            <dd>{file.chapterCount}</dd>
          </div>
        ) : null}
        {(file.attachmentTracks ?? 0) + (file.dataTracks ?? 0) > 0 ? (
          <div>
            <dt>{copy.technical.containerExtras}</dt>
            <dd>{(file.attachmentTracks ?? 0) + (file.dataTracks ?? 0)}</dd>
          </div>
        ) : null}
      </dl>
    </details>
  );
}

export function DestinationPanel({
  settings,
  onSettings,
}: {
  settings: ConversionSettings;
  onSettings: OnSettings;
}) {
  const customName = settings.destinationPath?.split(/[\\/]/u).filter(Boolean).pop();
  return (
    <section className="destination-panel">
      <div className="setting-title">
        <h3>{copy.destination}</h3>
      </div>
      <button
        className="destination-choice"
        type="button"
        onClick={() => {
          void chooseOutputFolder().then((destinationPath) => {
            if (!destinationPath) return;
            onSettings((all) => ({ ...all, destination: "custom", destinationPath }));
          });
        }}
      >
        <FolderOpen size={18} />
        <span>
          <strong>{settings.destination === "custom" ? customName : copy.sameFolder}</strong>
          <small>
            {settings.destination === "custom"
              ? copy.destinationCopy.customFolder
              : copy.collisionSafe}
          </small>
        </span>
        <ChevronDown size={16} />
      </button>
      {settings.destination === "custom" ? (
        <button
          className="text-button destination-reset"
          type="button"
          onClick={() =>
            onSettings((all) => ({
              ...all,
              destination: "same",
              destinationPath: undefined,
            }))
          }
        >
          {copy.destinationCopy.useSource}
        </button>
      ) : null}
      <label className="collision-line">
        <span>{copy.destinationCopy.collisionLabel}</span>
        <select
          value={settings.collisionPolicy}
          onChange={(event) => {
            const collisionPolicy = event.currentTarget.value as CollisionPolicy;
            onSettings((all) => ({ ...all, collisionPolicy }));
          }}
        >
          <option value="suffix">{copy.destinationCopy.suffix}</option>
          <option value="skip">{copy.destinationCopy.skipFile}</option>
          <option value="replace">{copy.destinationCopy.replace}</option>
        </select>
      </label>
      {settings.collisionPolicy === "replace" ? (
        <p className="popover-warning collision-warning" role="note">
          <TriangleAlert size={15} />
          {copy.destinationCopy.replaceWarning}
        </p>
      ) : null}
    </section>
  );
}
