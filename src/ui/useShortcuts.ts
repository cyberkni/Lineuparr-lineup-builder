import { useEffect } from "react";
import { useStore } from "../state/store.ts";

/** True when keyboard input belongs to a text control, so editing shortcuts must stay out. */
export function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target.getAttribute("contenteditable") === "true") return true;
  return target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT";
}

/** Ctrl/Cmd+Z undoes, Ctrl/Cmd+Shift+Z redoes; ignored while typing in a text control. */
export function useShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || !(e.ctrlKey || e.metaKey)) return;
      if (e.key.toLowerCase() !== "z") return;
      if (isTextEntry(e.target) || isTextEntry(document.activeElement)) return;
      e.preventDefault();
      const s = useStore.getState();
      if (e.shiftKey) s.redo();
      else s.undo();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
