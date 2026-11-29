import { describe, expect, it } from "vitest";
import type { Channel } from "../../core/types.ts";
import { planCategoryDrop, planReorder, planRowDrop, planTransfer } from "./plan.ts";

const c = (name: string, number: number): Channel => ({ name, number });
const cats = [
  { name: "A", channels: [c("a0", 1), c("a1", 2), c("a2", 3), c("a3", 4)] },
  { name: "B", channels: [c("b0", 10), c("a1", 11)] },
  { name: "C", channels: [] },
];
const row = (cat: string, index: number) => ({ cat, index });

describe("planReorder", () => {
  it("emits one reorderChannel at the over index, moving down or up", () => {
    expect(planReorder(cats, "A", [row("A", 0)], row("A", 0), 2)).toEqual([
      { op: "reorderChannel", ch: { cat: "A", name: "a0", number: 1 }, index: 2 },
    ]);
    expect(planReorder(cats, "A", [row("A", 3)], row("A", 3), 1)).toEqual([
      { op: "reorderChannel", ch: { cat: "A", name: "a3", number: 4 }, index: 1 },
    ]);
  });

  it("keeps a multi-row block together, in order", () => {
    const ops = planReorder(cats, "A", [row("A", 0), row("A", 1)], row("A", 0), 3);
    expect(ops.map((o) => (o.op === "reorderChannel" ? o.index : -1))).toEqual([3, 3]);
  });
});

describe("planRowDrop", () => {
  it("moves to another category at the row's index, or appends on a section", () => {
    expect(
      planRowDrop(cats, [row("A", 0)], row("A", 0), { kind: "row", cat: "B", index: 1 }, false),
    ).toEqual({
      kind: "ok",
      ops: [{ op: "moveChannel", ch: { cat: "A", name: "a0", number: 1 }, to: "B", index: 1 }],
    });
    expect(planRowDrop(cats, [row("A", 0)], row("A", 0), { kind: "sec", cat: "C" }, true)).toEqual({
      kind: "ok",
      ops: [{ op: "copyChannel", ch: { cat: "A", name: "a0", number: 1 }, to: "C" }],
    });
  });

  it("refuses a duplicate name and is a no-op onto itself or a same-category section", () => {
    expect(planRowDrop(cats, [row("A", 1)], row("A", 1), { kind: "sec", cat: "B" }, false)).toEqual(
      { kind: "refused" },
    );
    expect(
      planRowDrop(cats, [row("A", 1)], row("A", 1), { kind: "row", cat: "A", index: 1 }, false),
    ).toEqual({ kind: "noop" });
    expect(planRowDrop(cats, [row("A", 1)], row("A", 1), { kind: "sec", cat: "A" }, false)).toEqual(
      { kind: "noop" },
    );
  });
});

describe("planTransfer and planCategoryDrop", () => {
  it("refuses when any name exists in the target or repeats in the selection", () => {
    expect(planTransfer(cats, [row("A", 0), row("A", 1)], "B", "move")).toBeNull();
    expect(planTransfer(cats, [row("A", 0), row("A", 2)], "C", "move")?.length).toBe(2);
  });

  it("moveCategory uses the base index of the category dropped on", () => {
    expect(planCategoryDrop(cats, "A", "B")).toEqual({
      kind: "ok",
      ops: [{ op: "moveCategory", name: "A", index: 1 }],
    });
    expect(planCategoryDrop(cats, "A", "A")).toEqual({ kind: "noop" });
  });
});
