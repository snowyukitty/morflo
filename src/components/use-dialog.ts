import { useEffect, type RefObject } from "react";

const FOCUSABLE =
  'button:not(:disabled), summary, [href], input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])';

/** Keeps the keyboard inside a dialog until it is closed. */
export function useDialog(
  panel: RefObject<HTMLElement | null>,
  first: RefObject<HTMLElement | null>,
  onClose: () => void,
): void {
  useEffect(() => first.current?.focus(), [first]);
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const reachable = Array.from(
        panel.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [],
      ).filter((element) => element.closest("details:not([open]) > :not(summary)") === null);
      const start = reachable.at(0);
      const end = reachable.at(-1);
      if (event.shiftKey && document.activeElement === start) {
        event.preventDefault();
        end?.focus();
      } else if (!event.shiftKey && document.activeElement === end) {
        event.preventDefault();
        start?.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [panel, onClose]);
}
