import type { Op } from "../types.ts";

/** Deep equality for plain JSON values; an object key holding `undefined` equals a missing key. */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  const keys = new Set([...Object.keys(x), ...Object.keys(y)]);
  for (const k of keys) if (!same(x[k], y[k])) return false;
  return true;
}

/** True when two ops are deep-equal (key order and `undefined` fields ignored; `1` is not `"1"`). */
export function sameOp(a: Op, b: Op): boolean {
  return same(a, b);
}

/** The highest index in `ops` holding an op deep-equal to `op`, or -1. */
export function lastIndexOfOp(ops: Op[], op: Op): number {
  for (let i = ops.length - 1; i >= 0; i--) if (sameOp(ops[i]!, op)) return i;
  return -1;
}
