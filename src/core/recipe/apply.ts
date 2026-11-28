import type { Op, StaleOp, WorkingLineup } from "../types.ts";

export type { StaleOp };

export function applyOps(
  _base: WorkingLineup,
  _ops: Op[],
): { lineup: WorkingLineup; stale: StaleOp[] } {
  throw new Error("not implemented: applyOps");
}
