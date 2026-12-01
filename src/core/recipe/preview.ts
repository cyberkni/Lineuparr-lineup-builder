import type { Op, WorkingLineup } from "../types.ts";
import { applyOps } from "./apply.ts";

/**
 * Indices in `ops` of steps that apply cleanly now but would be stale once the steps at the `remove`
 * indices are taken out. Steps that are already stale, and the removed steps themselves, are never returned.
 */
export function newlyStale(base: WorkingLineup, ops: Op[], remove: number[]): number[] {
  const gone = new Set(remove);
  const before = new Set(applyOps(base, ops).stale.map((s) => s.index));
  const kept: number[] = [];
  ops.forEach((_, i) => {
    if (!gone.has(i)) kept.push(i);
  });
  const after = applyOps(
    base,
    kept.map((i) => ops[i]!),
  ).stale;
  return after.map((s) => kept[s.index]!).filter((i) => !before.has(i));
}
