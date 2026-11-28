import type { Op, WorkingLineup } from "../types.ts";
import { applyOpInPlace, resolveChannel } from "./apply.ts";

type Step = { clean: boolean; moved?: { name: string; number: number | string; from: string } };

/** Simulate `ops` on `base`, recording whether each applies cleanly and what a moveChannel moved. */
function simulate(base: WorkingLineup, ops: Op[]): Step[] {
  const w = structuredClone(base);
  return ops.map((op) => {
    const hit = op.op === "moveChannel" ? resolveChannel(w, op.ch) : null;
    const clean = applyOpInPlace(w, op) === null;
    const step: Step = { clean };
    if (clean && hit) {
      step.moved = { name: hit.channel.name, number: hit.channel.number, from: hit.cat.name };
    }
    return step;
  });
}

type Ref = { cat: string; name: string; number?: number | string | undefined };

const sameRef = (a: Ref, b: Ref): boolean =>
  a.cat === b.cat &&
  a.name === b.name &&
  (a.number === undefined ? b.number === undefined : String(a.number) === String(b.number));

/** Merge two adjacent clean ops: the merged op, null (they cancel out), or undefined (no merge). */
function merge(a: Op, b: Op, sa: Step): Op | null | undefined {
  if (a.op === "renameCategory" && b.op === "renameCategory" && a.to === b.from) {
    return b.to === a.from ? null : { op: "renameCategory", from: a.from, to: b.to };
  }
  if (a.op === "addCategory" && b.op === "renameCategory" && a.name === b.from) {
    const m: Op = { op: "addCategory", name: b.to };
    if (a.index !== undefined) m.index = a.index;
    return m;
  }
  if (a.op === "addCategory" && b.op === "removeCategory" && a.name === b.name) {
    return b.channels === "delete" ? null : undefined;
  }
  if (a.op === "moveCategory" && b.op === "moveCategory" && a.name === b.name) return b;
  if (a.op === "reorderChannel" && b.op === "reorderChannel" && sameRef(a.ch, b.ch)) return b;
  if (a.op === "moveChannel" && b.op === "moveChannel" && sa.moved && a.to !== sa.moved.from) {
    const bn = b.ch.number;
    if (
      b.ch.cat === a.to &&
      b.ch.name === sa.moved.name &&
      (bn === undefined || String(bn) === String(sa.moved.number))
    ) {
      const m: Op = { op: "moveChannel", ch: a.ch, to: b.to };
      if (b.index !== undefined) m.index = b.index;
      return m;
    }
  }
  return undefined;
}

/**
 * Base-aware compaction: merges adjacent op pairs that both apply cleanly on `base`, until no pair
 * merges. Stale ops are never merged or dropped.
 */
export function compactOps(base: WorkingLineup, ops: Op[]): Op[] {
  let cur = [...ops];
  for (;;) {
    const steps = simulate(base, cur);
    let changed = false;
    for (let i = 0; i + 1 < cur.length; i++) {
      const sa = steps[i] as Step;
      const sb = steps[i + 1] as Step;
      if (!sa.clean || !sb.clean) continue;
      const m = merge(cur[i] as Op, cur[i + 1] as Op, sa);
      if (m === undefined) continue;
      cur = [...cur.slice(0, i), ...(m ? [m] : []), ...cur.slice(i + 2)];
      changed = true;
      break;
    }
    if (!changed) return cur;
  }
}
