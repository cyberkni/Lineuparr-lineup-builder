import { useStore } from "../../state/store.ts";

let pending = false;

function safe(fn: () => void): void {
  try {
    fn();
  } catch {
    // Performance marks are optional (old browsers, privacy modes).
  }
}

/**
 * `board:start` fires when base data lands in the store; `markBoardReady` (called from a layout effect
 * after the board commits) closes it and records `performance.measure("board")`.
 */
export function installPerfMarks(): () => void {
  return useStore.subscribe((s, prev) => {
    if (s.base !== null && s.base !== prev.base) {
      pending = true;
      safe(() => performance.mark("board:start"));
    }
  });
}

export function markBoardReady(): void {
  if (!pending) return;
  pending = false;
  safe(() => {
    performance.mark("board:ready");
    performance.measure("board", "board:start", "board:ready");
  });
}
