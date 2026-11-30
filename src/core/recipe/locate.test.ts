import { describe, expect, it } from "vitest";
import type { Op } from "../types.ts";
import { lastIndexOfOp, sameOp } from "./locate.ts";

const ch = { cat: "A", name: "X" };
const kinds: Op[] = [
  { op: "addCategory", name: "N", index: 2 },
  { op: "renameCategory", from: "A", to: "B" },
  { op: "removeCategory", name: "A", channels: "delete" },
  { op: "removeCategory", name: "A", channels: { moveTo: "B" } },
  { op: "moveCategory", name: "A", index: 1 },
  { op: "moveChannel", ch, to: "B", index: 0 },
  { op: "copyChannel", ch, to: "B" },
  { op: "removeChannel", ch },
  { op: "reorderChannel", ch, index: 3 },
];

describe("lastIndexOfOp", () => {
  it("finds an op at the end, and returns -1 for an empty list", () => {
    expect(lastIndexOfOp([kinds[0]!, kinds[1]!], kinds[1]!)).toBe(1);
    expect(lastIndexOfOp([], kinds[0]!)).toBe(-1);
  });

  it("returns the later of two equal ops", () => {
    const a = kinds[1]!;
    expect(lastIndexOfOp([a, kinds[0]!, { ...a }, kinds[4]!], a)).toBe(2);
  });

  it("returns -1 when nothing matches", () => {
    expect(lastIndexOfOp(kinds, { op: "renameCategory", from: "A", to: "Z" })).toBe(-1);
  });

  it("ignores key order", () => {
    const a: Op = { op: "renameCategory", from: "A", to: "B" };
    const b = { to: "B", op: "renameCategory", from: "A" } as Op;
    expect(lastIndexOfOp([a], b)).toBe(0);
  });

  it("treats a missing optional field as undefined, and a set one as different", () => {
    const missing: Op = { op: "removeChannel", ch: { cat: "A", name: "X" } };
    const undef: Op = { op: "removeChannel", ch: { cat: "A", name: "X", number: undefined } };
    expect(lastIndexOfOp([missing], undef)).toBe(0);
    expect(lastIndexOfOp([undef], missing)).toBe(0);
    expect(lastIndexOfOp([missing], { op: "removeChannel", ch: { ...ch, number: 5 } })).toBe(-1);
  });

  it("does not equate a number with a numeric string", () => {
    const one: Op = { op: "removeChannel", ch: { ...ch, number: 1 } };
    const str: Op = { op: "removeChannel", ch: { ...ch, number: "1" } };
    expect(lastIndexOfOp([one], str)).toBe(-1);
    expect(lastIndexOfOp([one], { ...one })).toBe(0);
  });

  it("matches every op kind to itself and to nothing else", () => {
    kinds.forEach((op, i) => {
      expect(lastIndexOfOp(kinds, structuredClone(op))).toBe(i);
      expect(sameOp(op, kinds[(i + 1) % kinds.length]!)).toBe(false);
    });
  });
});
