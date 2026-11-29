import type { Channel, ChannelRef, Op } from "../../core/types.ts";
import type { RowId } from "../selection.ts";

export type CatLike = { name: string; channels: readonly Channel[] };
export type OverTarget = { kind: "row"; cat: string; index: number } | { kind: "sec"; cat: string };
export type DropPlan = { kind: "noop" } | { kind: "refused" } | { kind: "ok"; ops: Op[] };

export const refOf = (cat: string, c: Channel): ChannelRef => ({
  cat,
  name: c.name,
  number: c.number,
});

const channelAt = (cats: readonly CatLike[], r: RowId): Channel | undefined =>
  cats.find((c) => c.name === r.cat)?.channels[r.index];

/**
 * Move or copy `rows` (none of them in `to`) into `to`. Returns null when it is refused: the target
 * is missing, or a name already exists there or repeats inside `rows`. With `index`, the rows land
 * there in order; without it they are appended.
 */
export function planTransfer(
  cats: readonly CatLike[],
  rows: readonly RowId[],
  to: string,
  mode: "move" | "copy",
  index?: number,
): Op[] | null {
  const target = cats.find((c) => c.name === to);
  if (!target || rows.length === 0) return null;
  const taken = new Set(target.channels.map((c) => c.name));
  const ops: Op[] = [];
  for (const [k, r] of rows.entries()) {
    const ch = channelAt(cats, r);
    if (!ch || r.cat === to || taken.has(ch.name)) return null;
    taken.add(ch.name);
    ops.push({
      op: mode === "move" ? "moveChannel" : "copyChannel",
      ch: refOf(r.cat, ch),
      to,
      ...(index === undefined ? {} : { index: index + k }),
    });
  }
  return ops;
}

/**
 * Reorder `rows` (all in `cat`, sorted by index) around row `over`. The first row lands next to
 * `over` (after it when moving down, before it when moving up) and the rest follow it, so a single
 * row emits one `reorderChannel` whose index is that of `over`.
 */
export function planReorder(
  cats: readonly CatLike[],
  cat: string,
  rows: readonly RowId[],
  active: RowId,
  overIndex: number,
): Op[] {
  const channels = cats.find((c) => c.name === cat)?.channels ?? [];
  const order = channels.map((_, i) => i);
  const picked = rows.map((r) => r.index);
  if (picked.includes(overIndex)) return [];
  const ops: Op[] = [];
  picked.forEach((idx, k) => {
    order.splice(order.indexOf(idx), 1);
    const at =
      k === 0
        ? order.indexOf(overIndex) + (active.index < overIndex ? 1 : 0)
        : order.indexOf(picked[k - 1] as number) + 1;
    order.splice(at, 0, idx);
    ops.push({ op: "reorderChannel", ch: refOf(cat, channels[idx] as Channel), index: at });
  });
  return order.every((v, i) => v === i) ? [] : ops;
}

/**
 * What dropping the dragged rows on `over` does. `dragged` is sorted in board order. Alt copies
 * instead of moving. Dropping where a name already exists is refused and emits nothing.
 */
export function planRowDrop(
  cats: readonly CatLike[],
  dragged: readonly RowId[],
  active: RowId,
  over: OverTarget,
  alt: boolean,
): DropPlan {
  if (over.kind === "row" && dragged.some((r) => r.cat === over.cat && r.index === over.index)) {
    return { kind: "noop" };
  }
  if (dragged.every((r) => r.cat === over.cat)) {
    if (over.kind === "sec") return { kind: "noop" };
    const ops = planReorder(cats, over.cat, dragged, active, over.index);
    return ops.length === 0 ? { kind: "noop" } : { kind: "ok", ops };
  }
  const ops = planTransfer(
    cats,
    dragged,
    over.cat,
    alt ? "copy" : "move",
    over.kind === "row" ? over.index : undefined,
  );
  return ops === null ? { kind: "refused" } : { kind: "ok", ops };
}

/** Dropping category `name` on category `over`: `moveCategory` to the base index of `over`. */
export function planCategoryDrop(cats: readonly CatLike[], name: string, over: string): DropPlan {
  if (name === over) return { kind: "noop" };
  const index = cats.findIndex((c) => c.name === over);
  return index < 0 ? { kind: "noop" } : { kind: "ok", ops: [{ op: "moveCategory", name, index }] };
}
