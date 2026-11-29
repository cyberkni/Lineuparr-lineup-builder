import { useState, type MouseEvent } from "react";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import type { Channel } from "../core/types.ts";
import type { DragData } from "./dnd/index.ts";
import type { ClickMods } from "./selection.ts";

export type Target = { name: string; names: ReadonlySet<string> };

type Props = {
  cat: string;
  /** Position in the category's full channel list (not the filtered list). */
  index: number;
  channel: Channel;
  selected: boolean;
  /** Part of the drag in progress (the dragged row, or any selected row dragged with it). */
  dragging: boolean;
  onSelect: (mods: ClickMods) => void;
  /** Region rows are read-only: no menu. */
  readOnly: boolean;
  targets: Target[];
  dupCount: number;
  highlighted: boolean;
  onToggleHighlight: () => void;
  onMove: (to: string) => void;
  onCopy: (to: string) => void;
  onRemove: () => void;
  /** Set by a virtualized list: the row's absolute offset (px) inside the list. */
  top?: number;
};

export function ChannelRow(p: Props) {
  const { cat, channel, targets } = p;
  const [open, setOpen] = useState<null | "root" | "move" | "copy">(null);
  const id = `${cat}-${channel.name}`;
  const dndId = `row:${cat}:${p.index}`;
  const data: DragData = { kind: "row", cat, index: p.index };
  const drag = useDraggable({ id: dndId, data, disabled: p.readOnly });
  const drop = useDroppable({ id: dndId, data, disabled: p.readOnly });
  const setRef = (el: HTMLLIElement | null): void => {
    drag.setNodeRef(el);
    drop.setNodeRef(el);
  };
  const onClick = (e: MouseEvent): void => {
    if (p.readOnly) return;
    if ((e.target as HTMLElement).closest("button, input, select, a, [role=menu]")) return;
    p.onSelect({ shift: e.shiftKey, toggle: e.ctrlKey || e.metaKey });
  };
  const aliases = channel.aliases?.length ?? 0;
  const list = open === "move" || open === "copy" ? targets.filter((t) => t.name !== cat) : [];
  const pick = (to: string): void => {
    const action = open === "move" ? p.onMove : p.onCopy;
    setOpen(null);
    action(to);
  };

  return (
    <li
      ref={setRef}
      data-testid={`channel-${id}`}
      data-highlighted={p.highlighted ? "true" : "false"}
      data-selected={p.selected ? "true" : "false"}
      data-dragging={p.dragging ? "true" : "false"}
      style={{
        ...(p.top !== undefined ? { position: "absolute", top: p.top, left: 0, right: 0 } : {}),
        ...(drag.transform
          ? {
              transform: CSS.Translate.toString(drag.transform),
              position: p.top !== undefined ? "absolute" : "relative",
              zIndex: 1,
            }
          : {}),
      }}
      onClick={onClick}
      {...(p.readOnly ? {} : drag.listeners)}
    >
      {!p.readOnly && (
        <button
          type="button"
          ref={drag.setActivatorNodeRef}
          {...drag.attributes}
          aria-label={`Drag ${channel.name}`}
          title="Drag to move; hold Alt to copy"
        >
          ⠿
        </button>
      )}{" "}
      <data value={String(channel.number)}>{String(channel.number)}</data> <span>{channel.name}</span>
      {aliases > 0 && (
        <span data-testid={`aliases-${id}`} title={`${aliases} aliases`}>
          {aliases}
        </span>
      )}
      {p.dupCount > 1 && (
        <button
          type="button"
          data-testid={`dup-${id}`}
          aria-pressed={p.highlighted}
          title="Highlight all copies"
          onClick={p.onToggleHighlight}
        >
          {`×${p.dupCount}`}
        </button>
      )}
      {!p.readOnly && (
        <span>
          <button
            type="button"
            data-testid={`menu-${id}`}
            aria-label={`Menu for ${channel.name}`}
            aria-expanded={open !== null}
            onClick={() => setOpen(open === null ? "root" : null)}
          >
            ⋯
          </button>
          {open === "root" && (
            <span role="menu" aria-label="Channel actions">
              <button type="button" role="menuitem" onClick={() => setOpen("move")}>
                Move to…
              </button>
              <button type="button" role="menuitem" onClick={() => setOpen("copy")}>
                Copy to…
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(null);
                  p.onRemove();
                }}
              >
                Remove
              </button>
            </span>
          )}
          {(open === "move" || open === "copy") && (
            <span role="menu" aria-label={open === "move" ? "Move to" : "Copy to"}>
              {list.map((t) => {
                const dup = t.names.has(channel.name);
                return (
                  <button
                    key={t.name}
                    type="button"
                    role="menuitem"
                    disabled={dup}
                    title={dup ? "already has a channel with this name" : undefined}
                    onClick={() => pick(t.name)}
                  >
                    {t.name}
                  </button>
                );
              })}
            </span>
          )}
        </span>
      )}
    </li>
  );
}
