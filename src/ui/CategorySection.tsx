import { useState, type ReactNode } from "react";

type Props = {
  name: string;
  region: boolean;
  total: number;
  /** Rows matching the search; `null` while no search is active. */
  matches: number | null;
  collapsed: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  /** Returns an error message, or null when the rename was accepted. */
  onRename: (to: string) => string | null;
  onMove: (delta: -1 | 1) => void;
  onDelete: () => void;
  onToggle: () => void;
  children: ReactNode;
};

export function CategorySection(p: Props) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(p.name);
  const [error, setError] = useState<string | null>(null);

  const startEdit = (): void => {
    setDraft(p.name);
    setError(null);
    setEditing(true);
  };
  const save = (): void => {
    const err = p.onRename(draft);
    if (err === null) setEditing(false);
    else setError(err);
  };
  const count =
    p.matches === null
      ? `${p.total} channels`
      : p.matches === 0
        ? "0 matches"
        : `${p.matches} of ${p.total} channels`;
  const open = !p.collapsed;

  return (
    <section data-testid={`category-${p.name}`} data-region={p.region ? "true" : "false"}>
      <header>
        <button
          type="button"
          aria-expanded={open}
          aria-label={`${open ? "Collapse" : "Expand"} ${p.name}`}
          onClick={p.onToggle}
        >
          {open ? "▾" : "▸"}
        </button>
        {p.region && <span title="Region category">📍</span>}
        {editing ? (
          <input
            aria-label={`New name for ${p.name}`}
            autoFocus
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              setError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") save();
              else if (e.key === "Escape") {
                setEditing(false);
                setError(null);
              }
            }}
          />
        ) : (
          <h3>{p.name}</h3>
        )}
        <span data-testid={`count-${p.name}`}>{count}</span>
        {error !== null && <span role="alert">{error}</span>}
        <button type="button" aria-label={`Rename ${p.name}`} title="Rename" onClick={startEdit}>
          ✎
        </button>
        {!p.region && (
          <>
            <button
              type="button"
              aria-label={`Move ${p.name} up`}
              title="Move up"
              disabled={!p.canMoveUp}
              onClick={() => p.onMove(-1)}
            >
              ↑
            </button>
            <button
              type="button"
              aria-label={`Move ${p.name} down`}
              title="Move down"
              disabled={!p.canMoveDown}
              onClick={() => p.onMove(1)}
            >
              ↓
            </button>
            <button
              type="button"
              aria-label={`Delete ${p.name}`}
              title="Delete"
              onClick={p.onDelete}
            >
              🗑
            </button>
          </>
        )}
      </header>
      {open && <ul>{p.children}</ul>}
    </section>
  );
}
