import { useEffect, useRef, type ReactNode } from "react";

/**
 * A slim in-place row that reports one change and offers to reverse it. Generic: the caller supplies
 * the message, the Undo handler and any extra actions (children). Focus moves to Undo when the row
 * mounts. It is a polite live region and never times out.
 */
export function UndoRow({
  message,
  undoLabel,
  onUndo,
  onDismiss,
  focus = true,
  children,
}: {
  message: string;
  undoLabel: string;
  onUndo: () => void;
  onDismiss: () => void;
  /** Move focus to Undo on mount (default). Bulk actions pass false so focus stays put. */
  focus?: boolean;
  children?: ReactNode;
}) {
  const undoRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focus) undoRef.current?.focus();
    // Focus only on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div data-testid="UndoRow" role="status" aria-live="polite">
      <span>{message}</span>
      <button type="button" ref={undoRef} aria-label={undoLabel} onClick={onUndo}>
        Undo
      </button>
      {children}
      <button type="button" aria-label="Dismiss" onClick={onDismiss}>
        ×
      </button>
    </div>
  );
}
