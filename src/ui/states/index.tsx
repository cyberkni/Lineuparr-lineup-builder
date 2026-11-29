import type { ReactNode } from "react";

/** Shared in-progress message. Keep the default label: the start screen and tests look for it. */
export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <p role="status" data-testid="Loading">
      {label}
    </p>
  );
}

/** Shared "nothing here yet" message with an optional next step. */
export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div role="note" data-testid="EmptyState">
      <p>{title}</p>
      {hint !== undefined && <p>{hint}</p>}
    </div>
  );
}

/**
 * Shared failure message. `message` says what happened, `hint` what to do next. `onRetry` renders a
 * retry button (label `retryLabel`); `children` holds any extra recovery action.
 */
export function ErrorState({
  message,
  hint,
  onRetry,
  retryLabel = "Retry",
  children,
}: {
  message: string;
  hint?: string;
  onRetry?: () => void;
  retryLabel?: string;
  children?: ReactNode;
}) {
  return (
    <div role="alert" data-testid="ErrorState">
      <p>{message}</p>
      {hint !== undefined && <p>{hint}</p>}
      {onRetry !== undefined && (
        <button type="button" onClick={onRetry}>
          {retryLabel}
        </button>
      )}
      {children}
    </div>
  );
}

export { plural, formatAge } from "./format.ts";
export { installPerfMarks, markBoardReady } from "./perf.ts";
