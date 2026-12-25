import type { DragEvent } from "react";

import { AppHeader } from "./components/AppHeader";
import { CareLabel } from "./components/CareLabel";
import { EmptyLine } from "./components/EmptyLine";
import { EngineDiagnostics } from "./components/EngineDiagnostics";
import { Everything } from "./components/Everything";
import { Line } from "./components/Line";
import { PreferencesPanel } from "./components/PreferencesPanel";
import { SaveCorner } from "./components/SaveCorner";
import { Yard } from "./components/Yard";
import { copy } from "./i18n";
import { hasDesktopRuntime } from "./lib/backend";
import { useSession } from "./use-session";
import { clothFor, useYard } from "./yard/layout";

export function App() {
  const session = useSession();
  const yard = useYard();
  const { files, activeFile, preferences, setPreferences, dragActive } = session;
  const { setDragActive, theme } = session;
  const onBrowserDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setDragActive(false);
    if (!hasDesktopRuntime()) session.setLiveMessage(copy.live.desktopDropOnly);
  };

  const onLine = session.screen === "line" ? activeFile : undefined;
  const size = onLine && clothFor(yard, (onLine.width ?? 4) / (onLine.height ?? 3));
  return (
    <div
      className={`app-shell${dragActive ? " is-dragging" : ""}${yard.tight ? " is-tight" : ""}`}
      style={{ width: yard.width, height: yard.height }}
      onDragEnter={(event) => {
        event.preventDefault();
        setDragActive(true);
      }}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={(event) => {
        if (event.currentTarget === event.target) setDragActive(false);
      }}
      onDrop={onBrowserDrop}
    >
      <a className="skip-link" href="#main-content">
        {copy.accessibility.skipToWorkspace}
      </a>
      <Yard
        yard={yard}
        night={theme === "dark"}
        gap={size ? [size.left - 30, size.left + size.width + 230] : undefined}
      />
      <AppHeader
        theme={theme}
        onThemeChange={() =>
          session.setTheme((current) => {
            const next = current === "light" ? "dark" : "light";
            setPreferences((value) => ({ ...value, theme: next }));
            return next;
          })
        }
        settingsOpen={session.settingsOpen}
        onSettings={() => session.setSettingsOpen((current) => !current)}
        settingsButtonRef={session.settingsButtonRef}
        onAdd={files.length > 0 ? () => void session.handleChooseFiles() : undefined}
        adding={session.busyAdding}
      />

      {session.settingsOpen ? (
        <PreferencesPanel
          language={preferences.language}
          onLanguage={(value) => setPreferences((current) => ({ ...current, language: value }))}
          collisionPolicy={preferences.collisionPolicy}
          onCollisionPolicy={(collisionPolicy) => {
            setPreferences((value) => ({ ...value, collisionPolicy }));
            session.patchSelectedSettings((settings) => ({ ...settings, collisionPolicy }));
          }}
          startupReport={session.startupReport}
          onDiagnostics={() => {
            const { current } = session.settingsButtonRef;
            if (current) session.openDiagnostics(current);
          }}
          onClose={session.closeSettings}
        />
      ) : null}

      <main id="main-content">
        {files.length === 0 ? (
          <EmptyLine session={session} yard={yard} chooseButtonRef={session.chooseButtonRef} />
        ) : (
          <>
            {onLine && size ? (
              <Line key={onLine.id} session={session} file={onLine} yard={yard} size={size} />
            ) : (
              <Everything session={session} yard={yard} />
            )}
            <SaveCorner session={session} yard={yard} />
          </>
        )}
      </main>

      {session.notice ? (
        <div className="notice" role="alert">
          <span>{session.notice}</span>
          <button type="button" className="link" onClick={session.clearNotice}>
            {copy.yard.close}
          </button>
        </div>
      ) : null}
      {session.labelOpen ? <CareLabel session={session} /> : null}
      {session.diagnosticsOpen ? (
        <EngineDiagnostics
          capabilities={session.capabilities}
          busy={session.engineBusy}
          error={session.engineError}
          onRefresh={() => void session.handleRefreshEngine()}
          onChoose={() => void session.handleChooseEngine()}
          onClose={session.closeDiagnostics}
        />
      ) : null}

      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {session.liveMessage}
      </div>
      {dragActive && files.length > 0 ? (
        <div className="drop-overlay" aria-hidden="true">
          <span>{copy.yard.letGo}</span>
        </div>
      ) : null}
    </div>
  );
}
