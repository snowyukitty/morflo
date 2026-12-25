import { Moon, Plus, Settings2, Sun } from "lucide-react";
import type { RefObject } from "react";

import { copy } from "../i18n";
import { Wordmark } from "../yard/drawings";

export type Theme = "light" | "dark";

export function AppHeader({
  theme,
  onThemeChange,
  settingsOpen,
  onSettings,
  settingsButtonRef,
  onAdd,
  adding,
}: {
  theme: Theme;
  onThemeChange: () => void;
  settingsOpen: boolean;
  onSettings: () => void;
  settingsButtonRef: RefObject<HTMLButtonElement | null>;
  /** Missing while the line is empty: the sheet has its own button. */
  onAdd?: (() => void) | undefined;
  adding: boolean;
}) {
  return (
    <header className="app-header">
      <Wordmark name={copy.accessibility.appName} />
      <span className="header-gap" />
      {onAdd ? (
        <button className="tool" type="button" onClick={onAdd} disabled={adding}>
          <Plus size={20} aria-hidden="true" />
          {adding ? copy.live.inspecting : copy.addFiles}
        </button>
      ) : null}
      <button
        className="tool"
        type="button"
        onClick={onThemeChange}
        title={copy.accessibility.useTheme(theme === "light" ? "dark" : "light")}
      >
        {theme === "light" ? (
          <Moon size={20} aria-hidden="true" />
        ) : (
          <Sun size={20} aria-hidden="true" />
        )}
        {theme === "light" ? copy.yard.night : copy.yard.day}
      </button>
      <button
        ref={settingsButtonRef}
        className="tool"
        type="button"
        onClick={onSettings}
        aria-expanded={settingsOpen}
        title={copy.accessibility.settingsShortcut}
      >
        <Settings2 size={20} aria-hidden="true" />
        {copy.accessibility.settingsPanel}
      </button>
    </header>
  );
}
