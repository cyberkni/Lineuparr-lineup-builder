import type { Category, Channel, ChannelRef, Op, StaleOp, WorkingLineup } from "../types.ts";

export type { StaleOp };

/** Result of applying one op in place: `null` when it applied, else the stale reason. */
export type OpResult = string | null;

const clamp = (n: number, lo: number, hi: number): number => Math.min(Math.max(n, lo), hi);

function findCategory(w: WorkingLineup, name: string): Category | undefined {
  return w.categories.find((c) => c.name === name);
}

/**
 * Resolve a channel ref to its category and position. Matches by exact name inside `ref.cat`;
 * several matches are disambiguated by `number`. Zero or still-ambiguous matches resolve to null.
 */
export function resolveChannel(
  w: WorkingLineup,
  ref: ChannelRef,
): { cat: Category; index: number; channel: Channel } | null {
  const cat = findCategory(w, ref.cat);
  if (!cat) return null;
  let hits: number[] = [];
  cat.channels.forEach((ch, i) => {
    if (ch.name === ref.name) hits.push(i);
  });
  if (hits.length > 1 && ref.number !== undefined) {
    const want = String(ref.number);
    hits = hits.filter((i) => String(cat.channels[i]?.number) === want);
  }
  if (hits.length !== 1) return null;
  const index = hits[0] as number;
  return { cat, index, channel: cat.channels[index] as Channel };
}

/** Apply one op to `w` in place. Never throws; returns the stale reason or null. */
export function applyOpInPlace(w: WorkingLineup, op: Op): OpResult {
  switch (op.op) {
    case "addCategory": {
      if (findCategory(w, op.name)) return "category exists";
      const at = clamp(op.index ?? w.categories.length, 0, w.categories.length);
      w.categories.splice(at, 0, { name: op.name, channels: [] });
      return null;
    }
    case "renameCategory": {
      const cat = findCategory(w, op.from);
      if (!cat) return "category missing";
      if (op.to === op.from) return null;
      if (findCategory(w, op.to)) return "category exists";
      cat.name = op.to;
      return null;
    }
    case "removeCategory": {
      const i = w.categories.findIndex((c) => c.name === op.name);
      if (i < 0) return "category missing";
      const cat = w.categories[i] as Category;
      if (op.channels !== "delete") {
        const target = findCategory(w, op.channels.moveTo);
        if (!target || target === cat) return "target missing";
        const have = new Set(target.channels.map((c) => c.name));
        for (const ch of cat.channels) if (!have.has(ch.name)) target.channels.push(ch);
      }
      w.categories.splice(i, 1);
      return null;
    }
    case "moveCategory": {
      const i = w.categories.findIndex((c) => c.name === op.name);
      if (i < 0) return "category missing";
      const [cat] = w.categories.splice(i, 1) as [Category];
      w.categories.splice(clamp(op.index, 0, w.categories.length), 0, cat);
      return null;
    }
    case "moveChannel":
    case "copyChannel": {
      const hit = resolveChannel(w, op.ch);
      if (!hit) return "channel missing";
      const target = findCategory(w, op.to);
      if (!target) return "target missing";
      const same = target === hit.cat;
      if (op.op === "copyChannel" && same) return "same category";
      if (!same && target.channels.some((c) => c.name === hit.channel.name)) {
        return "duplicate name in target";
      }
      if (op.op === "copyChannel") {
        const at = clamp(op.index ?? target.channels.length, 0, target.channels.length);
        target.channels.splice(at, 0, structuredClone(hit.channel));
        return null;
      }
      hit.cat.channels.splice(hit.index, 1);
      const at = clamp(op.index ?? target.channels.length, 0, target.channels.length);
      target.channels.splice(at, 0, hit.channel);
      return null;
    }
    case "removeChannel": {
      const hit = resolveChannel(w, op.ch);
      if (!hit) return "channel missing";
      hit.cat.channels.splice(hit.index, 1);
      return null;
    }
    case "reorderChannel": {
      const hit = resolveChannel(w, op.ch);
      if (!hit) return "channel missing";
      hit.cat.channels.splice(hit.index, 1);
      hit.cat.channels.splice(clamp(op.index, 0, hit.cat.channels.length), 0, hit.channel);
      return null;
    }
  }
}

/**
 * Replay a recipe's ops over a base lineup. Never throws and never mutates `base`.
 * A stale op is skipped and reported; later ops still apply.
 */
export function applyOps(
  base: WorkingLineup,
  ops: Op[],
): { lineup: WorkingLineup; stale: StaleOp[] } {
  const lineup = structuredClone(base);
  const stale: StaleOp[] = [];
  ops.forEach((op, index) => {
    let reason: OpResult;
    try {
      reason = applyOpInPlace(lineup, op);
    } catch {
      reason = "invalid op";
    }
    if (reason !== null) stale.push({ index, op, reason });
  });
  return { lineup, stale };
}
