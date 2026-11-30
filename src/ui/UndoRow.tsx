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
  children,
}: {
  message: string;
  undoLabel: string;
  onUndo: () => void;
  onDismiss: () => void;
  children?: ReactNode;
}) {
  const undoRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    undoRef.current?.focus();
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
