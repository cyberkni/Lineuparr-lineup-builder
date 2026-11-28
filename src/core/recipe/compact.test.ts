import { describe, expect, it } from "vitest";
import { toWorking } from "../lineup.ts";
import type { Lineup, Op, WorkingLineup } from "../types.ts";
import { applyOps } from "./apply.ts";
import { compactOps } from "./compact.ts";

const raw = import.meta.glob("../../../tests/fixtures/lineuparr/US_*_lineup.json", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;
const fixture = (file: string): Lineup => {
  const text = raw[`../../../tests/fixtures/lineuparr/${file}`];
  if (text === undefined) throw new Error(`missing fixture ${file}`);
  return JSON.parse(text) as Lineup;
};
const fios = fixture("US_Verizon-FIOS_lineup.json");
const fiosAll = fixture("US_Verizon-FIOS-All-11743_lineup.json");

const base = (): WorkingLineup => toWorking(structuredClone(fios) as Lineup);
const cats = () => base().categories.map((c) => c.name);
const chan = (cat: string, i: number) => base().categories.find((c) => c.name === cat)?.channels[i];

describe("compactOps merges", () => {
  it("rename chain A->B->C becomes A->C", () => {
    const [a] = cats() as [string];
    expect(
      compactOps(base(), [
        { op: "renameCategory", from: a, to: "B1" },
        { op: "renameCategory", from: "B1", to: "C1" },
      ]),
    ).toEqual([{ op: "renameCategory", from: a, to: "C1" }]);
  });

  it("rename A->B->A drops both", () => {
    const [a] = cats() as [string];
    expect(
      compactOps(base(), [
        { op: "renameCategory", from: a, to: "B1" },
        { op: "renameCategory", from: "B1", to: a },
      ]),
    ).toEqual([]);
  });

  it("longer rename chains collapse fully", () => {
    const [a] = cats() as [string];
    expect(
      compactOps(base(), [
        { op: "renameCategory", from: a, to: "B1" },
        { op: "renameCategory", from: "B1", to: "C1" },
        { op: "renameCategory", from: "C1", to: "D1" },
      ]),
    ).toEqual([{ op: "renameCategory", from: a, to: "D1" }]);
  });

  it("addCategory + rename becomes addCategory with the new name and same index", () => {
    expect(
      compactOps(base(), [
        { op: "addCategory", name: "X", index: 2 },
        { op: "renameCategory", from: "X", to: "Y" },
      ]),
    ).toEqual([{ op: "addCategory", name: "Y", index: 2 }]);
    expect(
      compactOps(base(), [
        { op: "addCategory", name: "X" },
        { op: "renameCategory", from: "X", to: "Y" },
      ]),
    ).toEqual([{ op: "addCategory", name: "Y" }]);
  });

  it("addCategory + removeCategory(delete) drops both", () => {
    expect(
      compactOps(base(), [
        { op: "addCategory", name: "X" },
        { op: "removeCategory", name: "X", channels: "delete" },
      ]),
    ).toEqual([]);
  });

  it("moveCategory twice keeps the last", () => {
    const [a] = cats() as [string];
    expect(
      compactOps(base(), [
        { op: "moveCategory", name: a, index: 3 },
        { op: "moveCategory", name: a, index: 5 },
      ]),
    ).toEqual([{ op: "moveCategory", name: a, index: 5 }]);
  });

  it("reorderChannel twice on the same channel keeps the last", () => {
    const ch = { cat: "News", name: chan("News", 0)?.name ?? "" };
    expect(
      compactOps(base(), [
        { op: "reorderChannel", ch, index: 4 },
        { op: "reorderChannel", ch, index: 2 },
      ]),
    ).toEqual([{ op: "reorderChannel", ch, index: 2 }]);
  });

  it("moveChannel c->B then B->C becomes c->C with the second index", () => {
    const c = chan("News", 0);
    const ch = { cat: "News", name: c?.name ?? "", number: c?.number as number };
    expect(
      compactOps(base(), [
        { op: "moveChannel", ch, to: "Sports", index: 0 },
        {
          op: "moveChannel",
          ch: { cat: "Sports", name: ch.name, number: ch.number },
          to: "Music",
          index: 1,
        },
      ]),
    ).toEqual([{ op: "moveChannel", ch, to: "Music", index: 1 }]);
  });
});

describe("compactOps does not merge", () => {
  it("a stale op between two renames blocks merging", () => {
    const [a] = cats() as [string];
    const ops: Op[] = [
      { op: "renameCategory", from: a, to: "B1" },
      { op: "removeChannel", ch: { cat: "Nope", name: "Nope" } },
      { op: "renameCategory", from: "B1", to: "C1" },
    ];
    expect(compactOps(base(), ops)).toEqual(ops);
  });

  it("a stale op in a pair keeps both", () => {
    const ops: Op[] = [
      { op: "renameCategory", from: "Missing", to: "B1" },
      { op: "renameCategory", from: "B1", to: "C1" },
    ];
    expect(compactOps(base(), ops)).toEqual(ops);
  });

  it("non-adjacent related ops are not merged", () => {
    const [a] = cats() as [string];
    const ops: Op[] = [
      { op: "moveCategory", name: a, index: 3 },
      { op: "addCategory", name: "Z" },
      { op: "moveCategory", name: a, index: 5 },
    ];
    expect(compactOps(base(), ops)).toEqual(ops);
  });

  it("does not mutate its inputs", () => {
    const b = base();
    const before = structuredClone(b);
    const ops: Op[] = [
      { op: "addCategory", name: "X" },
      { op: "renameCategory", from: "X", to: "Y" },
    ];
    const opsBefore = structuredClone(ops);
    compactOps(b, ops);
    expect(b).toEqual(before);
    expect(ops).toEqual(opsBefore);
  });
});

describe("compactOps preserves the applied result", () => {
  const [a = "", b = "", c = ""] = cats();
  const n0 = chan("News", 0);
  const n1 = chan("News", 1);
  const ref0 = { cat: "News", name: n0?.name ?? "", number: n0?.number as number };
  const sequences: Record<string, Op[]> = {
    renameChain: [
      { op: "renameCategory", from: a, to: "T1" },
      { op: "renameCategory", from: "T1", to: "T2" },
    ],
    renameBack: [
      { op: "renameCategory", from: a, to: "T1" },
      { op: "renameCategory", from: "T1", to: a },
      { op: "addCategory", name: "Q" },
    ],
    addRenameMove: [
      { op: "addCategory", name: "X", index: 1 },
      { op: "renameCategory", from: "X", to: "Y" },
      { op: "moveCategory", name: "Y", index: 0 },
      { op: "moveCategory", name: "Y", index: 3 },
    ],
    addRemove: [
      { op: "addCategory", name: "X" },
      { op: "removeCategory", name: "X", channels: "delete" },
      { op: "moveCategory", name: b, index: 0 },
    ],
    reorders: [
      { op: "reorderChannel", ch: { cat: "News", name: n1?.name ?? "" }, index: 5 },
      { op: "reorderChannel", ch: { cat: "News", name: n1?.name ?? "" }, index: 0 },
    ],
    moveChain: [
      { op: "moveChannel", ch: ref0, to: "Sports", index: 2 },
      { op: "moveChannel", ch: { ...ref0, cat: "Sports" }, to: "Music" },
      { op: "removeChannel", ch: { cat: "Music", name: ref0.name } },
    ],
    moveThenBack: [
      { op: "moveChannel", ch: ref0, to: "Sports" },
      { op: "moveChannel", ch: { ...ref0, cat: "Sports" }, to: "News", index: 3 },
    ],
    staleMiddle: [
      { op: "renameCategory", from: a, to: "T1" },
      { op: "moveChannel", ch: { cat: "Ghost", name: "G" }, to: b },
      { op: "renameCategory", from: "T1", to: "T2" },
      { op: "moveCategory", name: "T2", index: 2 },
    ],
    collisions: [
      { op: "renameCategory", from: a, to: b },
      { op: "renameCategory", from: b, to: c },
      { op: "renameCategory", from: c, to: "Fresh" },
    ],
    copyAndMove: [
      { op: "copyChannel", ch: ref0, to: "Sports" },
      { op: "moveChannel", ch: ref0, to: "Music" },
      { op: "moveChannel", ch: { ...ref0, cat: "Music" }, to: "Kids" },
      { op: "renameCategory", from: "Kids", to: "Kidz" },
    ],
  };
  for (const [name, ops] of Object.entries(sequences)) {
    it(name, () => {
      const compacted = compactOps(base(), ops);
      expect(compacted.length).toBeLessThanOrEqual(ops.length);
      expect(applyOps(base(), compacted).lineup).toEqual(applyOps(base(), ops).lineup);
    });
  }
  it("10 sequences are covered", () => {
    expect(Object.keys(sequences)).toHaveLength(10);
  });
  it("also holds on the second fixture", () => {
    const w = toWorking(structuredClone(fiosAll) as Lineup);
    const first = w.categories[0]?.name ?? "";
    const ops: Op[] = [
      { op: "renameCategory", from: first, to: "T1" },
      { op: "renameCategory", from: "T1", to: "T2" },
      { op: "moveCategory", name: "T2", index: 2 },
    ];
    expect(compactOps(w, ops)).toHaveLength(2);
    expect(applyOps(w, compactOps(w, ops)).lineup).toEqual(applyOps(w, ops).lineup);
  });
});
