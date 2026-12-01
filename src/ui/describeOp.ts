import type { Op } from "../core/types.ts";

/** One-line description of an op, as the user would read it on the board. */
export function describeOp(op: Op): string {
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
export function categoryOf(op: Op): string {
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
