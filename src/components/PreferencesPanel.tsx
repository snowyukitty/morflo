import { ChevronDown, ShieldCheck, X } from "lucide-react";
import { useEffect, useRef } from "react";

import { version } from "../../package.json";
import { type LanguagePreference, copy, languageNames } from "../i18n";
import { openMakerPage } from "../lib/backend";
import type { CollisionPolicy, StartupReport } from "../types";

export function PreferencesPanel({
  language,
  onLanguage,
  collisionPolicy,
  onCollisionPolicy,
  startupReport,
  onDiagnostics,
  onClose,
}: {
  language: LanguagePreference;
  onLanguage: (value: LanguagePreference) => void;
  collisionPolicy: CollisionPolicy;
  onCollisionPolicy: (value: CollisionPolicy) => void;
  startupReport?: StartupReport | undefined;
  onDiagnostics: () => void;
  onClose: () => void;
}) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => closeButtonRef.current?.focus(), []);
  return (
    <aside className="preferences-popover" aria-label={copy.accessibility.settingsPanel}>
      <div className="popover-heading">
        <div>
          <h2>{copy.accessibility.settingsPanel}</h2>
        </div>
        <button
          ref={closeButtonRef}
          className="icon-button"
          type="button"
          onClick={onClose}
          aria-label={copy.accessibility.closeSettings}
        >
          <X size={18} />
        </button>
      </div>
      <label className="select-field stacked">
        <span>{copy.preferences.language}</span>
        <select
          value={language}
          onChange={(event) => onLanguage(event.currentTarget.value as LanguagePreference)}
        >
          <option value="system">{copy.preferences.systemLanguage}</option>
          {Object.entries(languageNames).map(([tag, name]) => (
            <option key={tag} value={tag} lang={tag}>
              {name}
            </option>
          ))}
        </select>
        <ChevronDown size={16} />
      </label>
      <label className="select-field stacked">
        <span>{copy.preferences.collision}</span>
        <select
          value={collisionPolicy}
          onChange={(event) => onCollisionPolicy(event.currentTarget.value as CollisionPolicy)}
        >
          <option value="suffix">{copy.preferences.suffix}</option>
          <option value="skip">{copy.preferences.skip}</option>
        </select>
        <ChevronDown size={16} />
      </label>
      <button type="button" className="link" onClick={onDiagnostics}>
        {copy.accessibility.openDiagnostics}
      </button>
      <p className="popover-note">
        <ShieldCheck size={15} />
        {startupReport?.recoveryFailures
          ? copy.preferences.recoveryFailed
          : startupReport?.recoveredTemporaryFiles
            ? copy.preferences.recovered(startupReport.recoveredTemporaryFiles)
            : copy.preferences.noHistory}
      </p>
      <p className="popover-note maker">
        <span>{copy.preferences.version(version)}</span>
        <button type="button" className="link" onClick={() => void openMakerPage()}>
          {copy.preferences.madeBy}
        </button>
      </p>
    </aside>
  );
}
