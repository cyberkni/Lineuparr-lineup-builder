import { useState } from "react";

type Props = {
  count?: number;
  /** Base category names, in board order. */
  targets?: readonly string[];
  /** False when moving/copying the selection there would be refused (duplicate name). */
  canTarget?: (kind: "move" | "copy", name: string) => boolean;
  onMove?: (to: string) => void;
  onCopy?: (to: string) => void;
  onRemove?: () => void;
  onClear?: () => void;
};

/** Actions for two or more selected rows. The root always renders and is `hidden` below two. */
export function BulkBar(p: Props) {
  const count = p.count ?? 0;
  const [open, setOpen] = useState<null | "move" | "copy">(null);
  const shown = count >= 2;
  const pick = (to: string): void => {
    const kind = open;
    setOpen(null);
    if (kind === "move") p.onMove?.(to);
    else if (kind === "copy") p.onCopy?.(to);
  };

  return (
    <section data-testid="BulkBar" hidden={!shown} aria-label="Bulk actions">
      {shown && (
        <>
          <span>{`${count} selected`}</span>
          <button
            type="button"
            aria-expanded={open === "move"}
            onClick={() => setOpen(open === "move" ? null : "move")}
          >
            Move to…
          </button>
          <button
            type="button"
            aria-expanded={open === "copy"}
            onClick={() => setOpen(open === "copy" ? null : "copy")}
          >
            Copy to…
          </button>
          <button
            type="button"
            onClick={() => {
              setOpen(null);
              p.onRemove?.();
            }}
          >
            Remove
          </button>
          <button
            type="button"
            onClick={() => {
              setOpen(null);
              p.onClear?.();
            }}
          >
            Clear selection
          </button>
          {open !== null && (
            <span
              role="menu"
              aria-label={open === "move" ? "Move selected to" : "Copy selected to"}
            >
              {(p.targets ?? []).map((t) => {
                const ok = p.canTarget?.(open, t) ?? true;
                return (
                  <button
                    key={t}
                    type="button"
                    role="menuitem"
                    disabled={!ok}
                    title={ok ? undefined : "a selected channel name already exists there"}
                    onClick={() => pick(t)}
                  >
                    {t}
                  </button>
                );
              })}
            </span>
          )}
        </>
      )}
    </section>
  );
}
