import { useState } from "react";
import type { Category, Op, StaleOp } from "../core/types.ts";
import { useStore } from "../state/store.ts";

/** One-line description of an op, as the user would read it on the board. */
function describeOp(op: Op): string {
  switch (op.op) {
    case "addCategory":
      return `Add category "${op.name}"`;
    case "renameCategory":
      return `Rename category "${op.from}" to "${op.to}"`;
    case "removeCategory":
      return op.channels === "delete"
        ? `Delete category "${op.name}" and its channels`
        : `Delete category "${op.name}" and move its channels to "${op.channels.moveTo}"`;
    case "moveCategory":
      return `Move category "${op.name}" to position ${op.index + 1}`;
    case "moveChannel":
      return `Move "${op.ch.name}" from ${op.ch.cat} to ${op.to}`;
    case "copyChannel":
      return `Copy "${op.ch.name}" from ${op.ch.cat} to ${op.to}`;
    case "removeChannel":
      return `Remove "${op.ch.name}" from ${op.ch.cat}`;
    case "reorderChannel":
      return `Move "${op.ch.name}" to position ${op.index + 1} in ${op.ch.cat}`;
  }
}

/** The category an op points at (its source category for channel ops). */
function categoryOf(op: Op): string {
  switch (op.op) {
    case "addCategory":
    case "removeCategory":
    case "moveCategory":
      return op.name;
    case "renameCategory":
      return op.from;
    default:
      return op.ch.cat;
  }
}

function isChannelOp(op: Op): boolean {
  return op.op === "moveChannel" || op.op === "copyChannel" || op.op === "removeChannel" || op.op === "reorderChannel";
}

function isMoveOp(op: Op): boolean {
  return op.op === "moveChannel" || op.op === "copyChannel";
}

/** A new op of the same type, pointing at the chosen category, channel and destination. */
function retarget(
  op: Op,
  cat: string,
  channel: Category["channels"][number] | undefined,
  to: string,
): Op | null {
  const ch = channel ? { cat, name: channel.name, number: channel.number } : undefined;
  switch (op.op) {
    case "addCategory":
    case "removeCategory":
    case "moveCategory":
      return { ...op, name: cat };
    case "renameCategory":
      return { ...op, from: cat };
    case "moveChannel":
    case "copyChannel":
      return ch ? { ...op, ch, to } : null;
    case "removeChannel":
    case "reorderChannel":
      return ch ? { ...op, ch } : null;
  }
}

type RetargetProps = {
  index: number;
  op: Op;
  categories: Category[];
  onDone: () => void;
};

function RetargetForm({ index, op, categories, onDone }: RetargetProps) {
  const retargetStaleOp = useStore((s) => s.retargetStaleOp);
  const names = categories.map((c) => c.name);
  const [cat, setCat] = useState(names.includes(categoryOf(op)) ? categoryOf(op) : (names[0] ?? ""));
  const [chIndex, setChIndex] = useState(0);
  const [to, setTo] = useState(op.op === "moveChannel" || op.op === "copyChannel" ? op.to : (names[0] ?? ""));

  const channels = categories.find((c) => c.name === cat)?.channels ?? [];
  const channel = isChannelOp(op) ? channels[chIndex] : undefined;
  const next = retarget(op, cat, channel, to);
  const canSave = next !== null && cat !== "" && (!isChannelOp(op) || channel !== undefined);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (next) retargetStaleOp(index, next);
        onDone();
      }}
    >
      <label>
        Category
        <select
          value={cat}
          onChange={(e) => {
            setCat(e.target.value);
            setChIndex(0);
          }}
        >
          {names.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      {isChannelOp(op) && (
        <label>
          Channel
          <select value={String(chIndex)} onChange={(e) => setChIndex(Number(e.target.value))}>
            {channels.map((c, i) => (
              <option key={`${i}-${c.name}`} value={String(i)}>
                {c.number} {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {isMoveOp(op) && (
        <label>
          To
          <select value={to} onChange={(e) => setTo(e.target.value)}>
            {names.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      )}
      <button type="submit" disabled={!canSave}>
        Save
      </button>
      <button type="button" onClick={onDone}>
        Cancel
      </button>
    </form>
  );
}

function StaleItem({ item, categories }: { item: StaleOp; categories: Category[] }) {
  const dropStaleOp = useStore((s) => s.dropStaleOp);
  const [open, setOpen] = useState(false);
  return (
    <li>
      <p>{describeOp(item.op)}</p>
      <p>{item.reason}</p>
      <button type="button" onClick={() => dropStaleOp(item.index)}>
        Delete
      </button>{" "}
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        Retarget…
      </button>
      {open && (
        <RetargetForm index={item.index} op={item.op} categories={categories} onDone={() => setOpen(false)} />
      )}
    </li>
  );
}

/** Ops that could not be replayed on the current base. Hidden when there are none. */
export function NeedsAttention() {
  const stale = useStore((s) => s.derived.stale);
  const categories = useStore((s) => s.derived.lineup.categories);

  if (stale.length === 0) {
    return <section data-testid="NeedsAttention" id="needs-attention" hidden />;
  }

  return (
    <section data-testid="NeedsAttention" id="needs-attention" aria-labelledby="needs-attention-title">
      <h2 id="needs-attention-title">Needs attention ({stale.length})</h2>
      <ul>
        {stale.map((item) => (
          <StaleItem key={item.index} item={item} categories={categories} />
        ))}
      </ul>
    </section>
  );
}
