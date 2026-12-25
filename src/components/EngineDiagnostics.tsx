import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  CircleEllipsis,
  Copy,
  FolderOpen,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import { useRef } from "react";

import { copy, engineText } from "../i18n";
import type { CapabilityRegistry, ConversionError } from "../types";
import { useDialog } from "./use-dialog";

export function EngineDiagnostics({
  capabilities,
  busy,
  error,
  onRefresh,
  onChoose,
  onClose,
}: {
  capabilities: CapabilityRegistry;
  busy: boolean;
  error?: ConversionError | undefined;
  onRefresh: () => void;
  onChoose: () => void;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const engine = capabilities.engine;
  const onWindows = /windows/iu.test(navigator.userAgent);
  const detail = error?.technicalDetails ?? engine.diagnostic;

  useDialog(panelRef, closeButtonRef, onClose);

  return (
    <div className="diagnostics-backdrop">
      <div
        ref={panelRef}
        className="diagnostics-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="diagnostics-title"
        aria-describedby="diagnostics-summary"
      >
        <header className="diagnostics-heading">
          <div>
            <h2 id="diagnostics-title">
              {engine.source === "native"
                ? copy.diagnostics.nativeTitleHeading
                : copy.diagnostics.title}
            </h2>
          </div>
          <button
            ref={closeButtonRef}
            className="icon-button"
            type="button"
            onClick={onClose}
            aria-label={copy.accessibility.closeDiagnostics}
          >
            <X size={18} />
          </button>
        </header>

        <section className={`engine-status-card${engine.available ? " is-ready" : ""}`}>
          <span className="engine-status-icon" aria-hidden="true">
            {busy ? (
              <CircleEllipsis className="spin" size={22} />
            ) : engine.available ? (
              <CheckCircle2 size={22} />
            ) : (
              <AlertCircle size={22} />
            )}
          </span>
          <div>
            <strong>
              {busy
                ? copy.diagnostics.checking
                : engine.available
                  ? copy.diagnostics.ready
                  : copy.diagnostics.missing}
            </strong>
            <p id="diagnostics-summary">
              {engine.available
                ? copy.diagnostics.readyBodies[engine.source]
                : copy.diagnostics.missingBody}
            </p>
          </div>
        </section>

        {!busy && onWindows && ["native", "missing"].includes(engine.source) ? (
          <section className="add-engine" aria-labelledby="add-engine-title">
            <h3 id="add-engine-title">{copy.diagnostics.addTitle}</h3>
            <p>{copy.diagnostics.addBody}</p>
            <div className="error-code">
              <code>{copy.engineCommand}</code>
              <button
                className="icon-button small"
                type="button"
                aria-label={copy.diagnostics.copyCommand}
                title={copy.diagnostics.copyCommand}
                onClick={() => void navigator.clipboard.writeText(copy.engineCommand)}
              >
                <Copy size={15} />
              </button>
            </div>
          </section>
        ) : null}

        <dl className="engine-facts">
          <div>
            <dt>
              {engine.source === "native" ? copy.diagnostics.builtInName : copy.engineName}
            </dt>
            <dd>{engine.version ?? "—"}</dd>
          </div>
          <div>
            <dt>{copy.diagnostics.source}</dt>
            <dd>{copy.diagnostics.sourceLabels[engine.source]}</dd>
          </div>
        </dl>

        <section className="capability-section" aria-labelledby="capability-title">
          <div className="diagnostics-section-heading">
            <h3 id="capability-title">{copy.diagnostics.outputs}</h3>
            <span>
              {capabilities.outputs.filter((capability) => capability.available).length} /{" "}
              {capabilities.outputs.length}
            </span>
          </div>
          <ul className="capability-grid">
            {capabilities.outputs.map((capability) => (
              <li
                key={capability.format}
                className={capability.available ? "is-available" : ""}
                title={engineText(capability.reason)}
              >
                <strong>{copy.formats[capability.format]}</strong>
                <span>
                  {capability.available
                    ? copy.diagnostics.available
                    : copy.diagnostics.unavailable}
                </span>
              </li>
            ))}
          </ul>
        </section>

        {error ? (
          <div className="inline-alert danger diagnostics-error" role="alert">
            <AlertCircle size={17} />
            <div>
              <strong>{engineText(error.title)}</strong>
              <span>{engineText(error.message)}</span>
            </div>
          </div>
        ) : null}

        {detail ? (
          <details className="technical-details diagnostics-details">
            <summary>
              {copy.technicalDetails}
              <ChevronDown size={15} />
            </summary>
            <div className="error-code">
              <code>{detail}</code>
              <button
                className="icon-button small"
                type="button"
                aria-label={copy.accessibility.copyTechnicalDetails}
                onClick={() => void navigator.clipboard.writeText(detail)}
              >
                <Copy size={15} />
              </button>
            </div>
          </details>
        ) : null}

        <div className="diagnostics-note">
          <ShieldCheck size={17} />
          <div>
            <strong>{copy.privacy}</strong>
            <span>{copy.diagnostics.sessionNote}</span>
          </div>
        </div>

        <footer className="diagnostics-actions">
          <div>
            <strong>{copy.diagnostics.folderHint}</strong>
          </div>
          <span>
            <button
              className="secondary-button"
              type="button"
              onClick={onRefresh}
              disabled={busy}
            >
              <RefreshCw className={busy ? "spin" : undefined} size={16} />
              {copy.diagnostics.checkAgain}
            </button>
            <button className="primary-button" type="button" onClick={onChoose} disabled={busy}>
              <FolderOpen size={16} />
              {copy.diagnostics.chooseFolder}
            </button>
          </span>
        </footer>
      </div>
    </div>
  );
}
