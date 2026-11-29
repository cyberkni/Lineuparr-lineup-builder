import { describe, expect, it } from "vitest";
import {
  EMPTY_SELECTION,
  clearSelection,
  clickRow,
  isSelected,
  sortedRows,
  type Selection,
} from "./selection.ts";

const all = (cat: string): number[] => (cat === "A" || cat === "B" ? [0, 1, 2, 3, 4, 5] : []);
const plain = { shift: false, toggle: false };
const shift = { shift: true, toggle: false };
const ctrl = { shift: false, toggle: true };
const idx = (s: Selection): string[] => s.items.map((i) => `${i.cat}${i.index}`).sort();

describe("selection", () => {
  it("click selects exactly one row and sets the anchor", () => {
    let s = clickRow(EMPTY_SELECTION, { cat: "A", index: 2 }, plain, all);
    expect(idx(s)).toEqual(["A2"]);
    s = clickRow(s, { cat: "A", index: 4 }, plain, all);
    expect(idx(s)).toEqual(["A4"]);
    expect(s.anchor).toEqual({ cat: "A", index: 4 });
  });

  it("shift-click selects the contiguous range from the anchor, in either direction", () => {
    let s = clickRow(EMPTY_SELECTION, { cat: "A", index: 1 }, plain, all);
    s = clickRow(s, { cat: "A", index: 3 }, shift, all);
    expect(idx(s)).toEqual(["A1", "A2", "A3"]);
    s = clickRow(s, { cat: "A", index: 0 }, shift, all);
    expect(idx(s)).toEqual(["A0", "A1"]);
  });

  it("shift-click ranges follow only the visible rows", () => {
    const visible = (): number[] => [0, 2, 5];
    let s = clickRow(EMPTY_SELECTION, { cat: "A", index: 0 }, plain, visible);
    s = clickRow(s, { cat: "A", index: 5 }, shift, visible);
    expect(idx(s)).toEqual(["A0", "A2", "A5"]);
  });

  it("shift-click never spans categories: it falls back to a plain click", () => {
    let s = clickRow(EMPTY_SELECTION, { cat: "A", index: 1 }, plain, all);
    s = clickRow(s, { cat: "B", index: 3 }, shift, all);
    expect(idx(s)).toEqual(["B3"]);
    s = clickRow(EMPTY_SELECTION, { cat: "A", index: 3 }, shift, all);
    expect(idx(s)).toEqual(["A3"]);
  });

  it("ctrl/cmd-click toggles one row and keeps the others", () => {
    let s = clickRow(EMPTY_SELECTION, { cat: "A", index: 0 }, plain, all);
    s = clickRow(s, { cat: "A", index: 2 }, ctrl, all);
    s = clickRow(s, { cat: "B", index: 1 }, ctrl, all);
    expect(idx(s)).toEqual(["A0", "A2", "B1"]);
    s = clickRow(s, { cat: "A", index: 2 }, ctrl, all);
    expect(idx(s)).toEqual(["A0", "B1"]);
    expect(isSelected(s, { cat: "B", index: 1 })).toBe(true);
    expect(isSelected(s, { cat: "A", index: 2 })).toBe(false);
  });

  it("shift after ctrl ranges from the last ctrl-clicked row", () => {
    let s = clickRow(EMPTY_SELECTION, { cat: "A", index: 0 }, plain, all);
    s = clickRow(s, { cat: "A", index: 3 }, ctrl, all);
    s = clickRow(s, { cat: "A", index: 5 }, shift, all);
    expect(idx(s)).toEqual(["A3", "A4", "A5"]);
  });

  it("clear empties the selection; sortedRows orders by category then index", () => {
    const s: Selection = {
      items: [
        { cat: "B", index: 0 },
        { cat: "A", index: 4 },
        { cat: "A", index: 1 },
      ],
      anchor: null,
    };
    expect(sortedRows(s, ["A", "B"]).map((r) => `${r.cat}${r.index}`)).toEqual(["A1", "A4", "B0"]);
    expect(clearSelection().items).toEqual([]);
  });
});
