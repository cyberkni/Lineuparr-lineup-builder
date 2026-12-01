import { describe, expect, it } from "vitest";
import type { Op, WorkingLineup } from "../types.ts";
import { newlyStale } from "./preview.ts";

const base = (): WorkingLineup => ({
  header: { package: "t" },
  categories: [
    { name: "A", channels: [{ name: "One", number: 1 }, { name: "Two", number: 2 }] },
    { name: "B", channels: [{ name: "Three", number: 3 }] },
    { name: "C", channels: [] },
  ],
});

describe("newlyStale", () => {
  it("returns a later op that depends on the removed rename", () => {
    const ops: Op[] = [
      { op: "renameCategory", from: "A", to: "A2" },
      { op: "moveCategory", name: "A2", index: 2 },
    ];
    expect(newlyStale(base(), ops, [0])).toEqual([1]);
  });

  it("returns [] when the removed op is independent", () => {
    const ops: Op[] = [
      { op: "renameCategory", from: "A", to: "A2" },
      { op: "removeCategory", name: "C", channels: "delete" },
    ];
    expect(newlyStale(base(), ops, [1])).toEqual([]);
  });

  it("never returns ops that are already stale", () => {
    const ops: Op[] = [
      { op: "renameCategory", from: "A", to: "A2" },
      { op: "moveCategory", name: "A2", index: 2 },
      { op: "moveCategory", name: "Missing", index: 0 },
    ];
    expect(newlyStale(base(), ops, [0])).toEqual([1]);
    expect(newlyStale(base(), ops, [])).toEqual([]);
  });

  it("handles several removals at once", () => {
    const ops: Op[] = [
      { op: "renameCategory", from: "A", to: "A2" },
      { op: "renameCategory", from: "B", to: "B2" },
      { op: "moveCategory", name: "A2", index: 2 },
      { op: "moveCategory", name: "B2", index: 0 },
      { op: "moveCategory", name: "C", index: 0 },
    ];
    expect(newlyStale(base(), ops, [0, 1])).toEqual([2, 3]);
    expect(newlyStale(base(), ops, [1])).toEqual([3]);
  });

  it("maps indices back to the original list", () => {
    const ops: Op[] = [
      { op: "removeCategory", name: "C", channels: "delete" },
      { op: "renameCategory", from: "A", to: "A2" },
      { op: "moveCategory", name: "B", index: 0 },
      { op: "moveCategory", name: "A2", index: 1 },
    ];
    expect(newlyStale(base(), ops, [1])).toEqual([3]);
    expect(newlyStale(base(), ops, [0, 1])).toEqual([3]);
  });
});
