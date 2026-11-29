import { useState } from "react";
import type { Channel } from "../core/types.ts";

export type Target = { name: string; names: ReadonlySet<string> };

type Props = {
  cat: string;
  channel: Channel;
  /** Region rows are read-only: no menu. */
  readOnly: boolean;
  targets: Target[];
  dupCount: number;
  highlighted: boolean;
  onToggleHighlight: () => void;
  onMove: (to: string) => void;
  onCopy: (to: string) => void;
  onRemove: () => void;
};

export function ChannelRow(p: Props) {
  const { cat, channel, targets } = p;
  const [open, setOpen] = useState<null | "root" | "move" | "copy">(null);
  const id = `${cat}-${channel.name}`;
  const aliases = channel.aliases?.length ?? 0;
  const list = open === "move" || open === "copy" ? targets.filter((t) => t.name !== cat) : [];
  const pick = (to: string): void => {
    const action = open === "move" ? p.onMove : p.onCopy;
    setOpen(null);
    action(to);
  };

  return (
    <li data-testid={`channel-${id}`} data-highlighted={p.highlighted ? "true" : "false"}>
      <span>{String(channel.number)}</span> <span>{channel.name}</span>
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
