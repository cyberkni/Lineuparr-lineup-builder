import { useState } from "react";
import { toWorking } from "../core/lineup.ts";
import { newlyStale } from "../core/recipe/preview.ts";
import type { Op } from "../core/types.ts";
import { useStore } from "../state/store.ts";
import { describeOp } from "./describeOp.ts";

const PAGE = 50;

type RemoveOp = Extract<Op, { op: "removeCategory" }>;
type RenameOp = Extract<Op, { op: "renameCategory" }>;

function EditRemove(p: { index: number; op: RemoveOp; categories: string[]; onDone: () => void }) {
  const replaceOp = useStore((s) => s.replaceOp);
  const { op } = p;
  const value = op.channels === "delete" ? "" : op.channels.moveTo;
  return (
    <label>
      Channels of {op.name}
      <select
        value={value}
        onChange={(e) => {
          const v = e.target.value;
          replaceOp(p.index, { ...op, channels: v === "" ? "delete" : { moveTo: v } });
          p.onDone();
        }}
      >
        <option value="">Delete channels</option>
        {p.categories
          .filter((n) => n !== op.name)
          .map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
      </select>
    </label>
  );
}

function EditRename(p: { index: number; op: RenameOp; existing: string[]; onDone: () => void }) {
  const replaceOp = useStore((s) => s.replaceOp);
  const { op } = p;
  const [draft, setDraft] = useState(op.to);
  const [error, setError] = useState<string | null>(null);
  const save = (): void => {
    const n = draft.trim();
    if (n === op.to) return p.onDone();
    if (n === "") return setError("Enter a category name");
    if (p.existing.includes(n)) return setError("A category with this name already exists");
    replaceOp(p.index, { ...op, to: n });
    p.onDone();
  };
  return (
    <span>
      <label>
        New name for step {p.index + 1}
        <input
          value={draft}
          autoFocus
          onChange={(e) => {
            setDraft(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") save();
            if (e.key === "Escape") p.onDone();
          }}
          onBlur={save}
        />
      </label>
      {error && <span role="alert">{error}</span>}
    </span>
  );
}

type RowProps = { index: number; op: Op; staleReason: string | null; categories: string[]; existing: string[] };

function Row({ index, op, staleReason, categories, existing }: RowProps) {
  const base = useStore((s) => s.base);
  const ops = useStore((s) => s.recipe?.ops ?? []);
  const removeOps = useStore((s) => s.removeOps);
  const [confirm, setConfirm] = useState<number[] | null>(null);
  const [editing, setEditing] = useState(false);
  const k = index + 1;
  const text = describeOp(op);

  const remove = (): void => {
    const later = base ? newlyStale(toWorking(base), ops, [index]) : [];
    if (later.length === 0) removeOps([index]);
    else setConfirm(later);
  };
  const done = (): void => setEditing(false);

  return (
    <li>
      <span className="history-step">{k}</span>
      <span className="history-text">{text}</span>
      {staleReason !== null && (
        <span className="chip" title={staleReason}>
          Needs attention
        </span>
      )}
      {(op.op === "removeCategory" || op.op === "renameCategory") && !editing && (
        <button type="button" aria-label={`Edit step ${k}`} onClick={() => setEditing(true)}>
          Edit
        </button>
      )}
      {editing && op.op === "removeCategory" && (
        <EditRemove index={index} op={op} categories={categories} onDone={done} />
      )}
      {editing && op.op === "renameCategory" && (
        <EditRename index={index} op={op} existing={existing} onDone={done} />
      )}
      <button type="button" aria-label={`Remove step ${k}: ${text}`} onClick={remove}>
        Remove step
      </button>
      {confirm && (
        <div role="group" aria-label={`Confirm removing step ${k}`}>
          <p>
            Removing this makes {confirm.length} later {confirm.length === 1 ? "step" : "steps"} need attention
            (step {confirm.map((i) => i + 1).join(", ")}).
          </p>
          <button
            type="button"
            onClick={() => {
              removeOps([index]);
              setConfirm(null);
            }}
          >
            Remove anyway
          </button>{" "}
          <button type="button" onClick={() => setConfirm(null)}>
            Cancel
          </button>
        </div>
      )}
    </li>
  );
}

/** Every recipe op, newest first, each one removable (and two kinds editable). Hidden when there are none. */
export function HistoryPanel() {
  const ops = useStore((s) => s.recipe?.ops ?? []);
  const stale = useStore((s) => s.derived.stale);
  const base = useStore((s) => s.base);
  const current = useStore((s) => s.derived.lineup.categories);
  const [all, setAll] = useState(false);

  if (ops.length === 0) return <section data-testid="HistoryPanel" hidden />;

  const reasons = new Map(stale.map((s) => [s.index, s.reason]));
  const baseNames = base ? Object.keys(base.categories) : [];
  const existing = current.map((c) => c.name);
  const order = ops.map((_, i) => i).reverse();
  const shown = all ? order : order.slice(0, PAGE);

  return (
    <section data-testid="HistoryPanel">
      <details>
        <summary>Edit history ({ops.length} steps)</summary>
        <p role="note">
          Removing a step replays the rest. Saved recipes merge some steps, so this list can be shorter after a
          reload.
        </p>
        <ol reversed>
          {shown.map((i) => (
            <Row
              key={i}
              index={i}
              op={ops[i]!}
              staleReason={reasons.get(i) ?? null}
              categories={baseNames}
              existing={existing}
            />
          ))}
        </ol>
        {!all && order.length > PAGE && (
          <button type="button" onClick={() => setAll(true)}>
            Show all {ops.length}
          </button>
        )}
      </details>
    </section>
  );
}
