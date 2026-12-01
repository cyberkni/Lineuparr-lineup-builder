import { useState, type ReactNode } from "react";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import type { DragData } from "./dnd/index.ts";
import { plural } from "./states/format.ts";

type Props = {
  name: string;
  region: boolean;
  /** No rows shown (empty, collapsed or filtered out): the section itself is the row drop target. */
  empty: boolean;
  /** This category is being dragged. */
  dragging: boolean;
  /** Set while a drag is over this category. */
  drop: "ok" | "refused" | null;
  total: number;
  /** Rows come from a virtualized list that brings its own scroll wrapper. */
  virtual?: boolean;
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
  /** Shown right under the header, outside the list and the scroll wrapper, even when collapsed. */
  notice?: ReactNode;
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
      ? plural(p.total, "channel")
      : p.matches === 0
        ? "0 matches"
        : `${p.matches} of ${plural(p.total, "channel")}`;
  const open = !p.collapsed;
  const drag = useDraggable({
    id: `cat:${p.name}`,
    data: { kind: "category", name: p.name } satisfies DragData,
    disabled: p.region,
  });
  const drop = useDroppable({
    id: `sec:${p.name}`,
    data: { kind: "sec", name: p.name, empty: p.empty } satisfies DragData,
    disabled: p.region,
  });
  const setRef = (el: HTMLElement | null): void => {
    drag.setNodeRef(el);
    drop.setNodeRef(el);
  };

  return (
    <section
      ref={setRef}
      data-testid={`category-${p.name}`}
      data-region={p.region ? "true" : "false"}
      data-dragging={p.dragging ? "true" : "false"}
      data-drop={p.drop ?? undefined}
      style={drag.transform ? { transform: CSS.Translate.toString(drag.transform) } : undefined}
    >
      <header>
        {!p.region && (
          <button
            type="button"
            ref={drag.setActivatorNodeRef}
            {...drag.attributes}
            {...drag.listeners}
            aria-label={`Drag category ${p.name}`}
            title="Drag to reorder"
          >
            ⠿
          </button>
        )}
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
      {p.notice}
      {open && (p.virtual === true ? p.children : <ul>{p.children}</ul>)}
    </section>
  );
}
