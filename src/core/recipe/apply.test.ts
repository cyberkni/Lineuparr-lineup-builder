import { describe, expect, it } from "vitest";
import { toWorking } from "../lineup.ts";
import type { Lineup, Op, WorkingLineup } from "../types.ts";
import { applyOps } from "./apply.ts";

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

const fixtures = {
  fios: () => toWorking(structuredClone(fios) as Lineup),
  fiosAll: () => toWorking(structuredClone(fiosAll) as Lineup),
};

const names = (w: WorkingLineup, cat: string) =>
  w.categories.find((c) => c.name === cat)?.channels.map((c) => c.name) ?? [];
const catNames = (w: WorkingLineup) => w.categories.map((c) => c.name);

const mini = (): WorkingLineup => ({
  header: { package: "t", futureField: 1 },
  categories: [
    {
      name: "A",
      channels: [
        { name: "One", number: 1, extra: { k: 1 } },
        { name: "Two", number: 2 },
        { name: "Dup", number: 3 },
        { name: "Dup", number: "4" },
      ],
    },
    {
      name: "B",
      channels: [
        { name: "Two", number: 20 },
        { name: "Bee", number: 21 },
      ],
    },
    { name: "C", channels: [] },
  ],
});

const run = (ops: Op[], base = mini()) => applyOps(base, ops);

describe("applyOps general", () => {
  it("does not mutate the input base", () => {
    for (const base of [fixtures.fios(), fixtures.fiosAll()]) {
      const before = structuredClone(base);
      const first = base.categories[0]?.name ?? "";
      const second = base.categories[1]?.name ?? "";
      applyOps(base, [
        { op: "renameCategory", from: first, to: "Zed" },
        { op: "removeCategory", name: second, channels: "delete" },
        { op: "addCategory", name: "New" },
        { op: "moveCategory", name: "New", index: 0 },
      ]);
      expect(base).toEqual(before);
    }
  });

  it("works on the real fixtures", () => {
    const base = fixtures.fios();
    const ch = base.categories[0]?.channels[0];
    const cat = base.categories[0]?.name ?? "";
    const { lineup, stale } = applyOps(base, [
      { op: "removeChannel", ch: { cat, name: ch?.name ?? "" } },
    ]);
    expect(stale).toEqual([]);
    expect(lineup.categories[0]?.channels.length).toBe(
      (base.categories[0]?.channels.length ?? 0) - 1,
    );
  });

  it("keeps unknown channel and header fields", () => {
    const { lineup } = run([
      { op: "copyChannel", ch: { cat: "A", name: "One" }, to: "C" },
      { op: "moveChannel", ch: { cat: "A", name: "One" }, to: "B" },
    ]);
    expect(lineup.header).toEqual({ package: "t", futureField: 1 });
    expect(lineup.categories[1]?.channels.at(-1)).toEqual({
      name: "One",
      number: 1,
      extra: { k: 1 },
    });
    expect(lineup.categories[2]?.channels[0]).toEqual({ name: "One", number: 1, extra: { k: 1 } });
  });

  it("skips a stale op, applies later ones, reports in order", () => {
    const { lineup, stale } = run([
      { op: "removeChannel", ch: { cat: "A", name: "Nope" } },
      { op: "addCategory", name: "D" },
      { op: "renameCategory", from: "Nope", to: "X" },
    ]);
    expect(catNames(lineup)).toEqual(["A", "B", "C", "D"]);
    expect(stale.map((s) => [s.index, s.reason])).toEqual([
      [0, "channel missing"],
      [2, "category missing"],
    ]);
    expect(stale[0]?.op.op).toBe("removeChannel");
  });

  it("a base that dropped a channel makes only the op targeting it stale", () => {
    const base = fixtures.fios();
    const cat = base.categories[0]?.name ?? "";
    const gone = base.categories[0]?.channels[0]?.name ?? "";
    const kept = base.categories[0]?.channels[1]?.name ?? "";
    const dropped = structuredClone(base);
    dropped.categories[0]?.channels.shift();
    const { lineup, stale } = applyOps(dropped, [
      { op: "moveChannel", ch: { cat, name: gone }, to: cat, index: 3 },
      { op: "removeChannel", ch: { cat, name: kept } },
      { op: "addCategory", name: "Later" },
    ]);
    expect(stale.map((s) => s.index)).toEqual([0]);
    expect(catNames(lineup).at(-1)).toBe("Later");
    expect(names(lineup, cat)).not.toContain(kept);
  });

  it("copy is independent of later rename/move of the original", () => {
    const { lineup, stale } = run([
      { op: "copyChannel", ch: { cat: "A", name: "One" }, to: "C" },
      { op: "moveChannel", ch: { cat: "A", name: "One" }, to: "B" },
      { op: "removeChannel", ch: { cat: "B", name: "One" } },
    ]);
    expect(stale).toEqual([]);
    expect(lineup.categories[2]?.channels).toEqual([{ name: "One", number: 1, extra: { k: 1 } }]);
  });

  it("a copy does not alias the original channel object", () => {
    const { lineup } = run([{ op: "copyChannel", ch: { cat: "A", name: "One" }, to: "C" }]);
    const orig = lineup.categories[0]?.channels[0] as unknown as { extra: { k: number } };
    const copy = lineup.categories[2]?.channels[0] as unknown as { extra: { k: number } };
    orig.extra.k = 99;
    expect(copy.extra.k).toBe(1);
  });

  it("follows a category rename chain for later ops via the new name", () => {
    const { lineup, stale } = run([
      { op: "renameCategory", from: "A", to: "A2" },
      { op: "renameCategory", from: "A2", to: "A3" },
      { op: "removeChannel", ch: { cat: "A3", name: "One" } },
      { op: "removeChannel", ch: { cat: "A", name: "Two" } },
    ]);
    expect(names(lineup, "A3")).not.toContain("One");
    expect(stale.map((s) => [s.index, s.reason])).toEqual([[3, "channel missing"]]);
  });
});

describe("addCategory", () => {
  it("inserts at index, clamped, default end", () => {
    expect(catNames(run([{ op: "addCategory", name: "X", index: 1 }]).lineup)).toEqual([
      "A",
      "X",
      "B",
      "C",
    ]);
    expect(catNames(run([{ op: "addCategory", name: "X", index: 99 }]).lineup)).toEqual([
      "A",
      "B",
      "C",
      "X",
    ]);
    expect(catNames(run([{ op: "addCategory", name: "X", index: -5 }]).lineup)).toEqual([
      "X",
      "A",
      "B",
      "C",
    ]);
    expect(catNames(run([{ op: "addCategory", name: "X" }]).lineup)).toEqual(["A", "B", "C", "X"]);
  });
  it("stale: category exists", () => {
    expect(run([{ op: "addCategory", name: "A" }]).stale[0]?.reason).toBe("category exists");
  });
});

describe("renameCategory", () => {
  it("renames in place", () => {
    const { lineup, stale } = run([{ op: "renameCategory", from: "B", to: "Z" }]);
    expect(stale).toEqual([]);
    expect(catNames(lineup)).toEqual(["A", "Z", "C"]);
  });
  it("to === from is a no-op", () => {
    const { lineup, stale } = run([{ op: "renameCategory", from: "B", to: "B" }]);
    expect(stale).toEqual([]);
    expect(catNames(lineup)).toEqual(["A", "B", "C"]);
  });
  it("stale: category missing / category exists", () => {
    expect(run([{ op: "renameCategory", from: "Q", to: "Z" }]).stale[0]?.reason).toBe(
      "category missing",
    );
    expect(run([{ op: "renameCategory", from: "A", to: "B" }]).stale[0]?.reason).toBe(
      "category exists",
    );
  });
});

describe("removeCategory", () => {
  it("deletes", () => {
    expect(catNames(run([{ op: "removeCategory", name: "B", channels: "delete" }]).lineup)).toEqual(
      ["A", "C"],
    );
  });
  it("moveTo appends channels, skipping names already in target (no duplicates)", () => {
    const { lineup, stale } = run([{ op: "removeCategory", name: "A", channels: { moveTo: "B" } }]);
    expect(stale).toEqual([]);
    expect(catNames(lineup)).toEqual(["B", "C"]);
    expect(names(lineup, "B")).toEqual(["Two", "Bee", "One", "Dup", "Dup"]);
    expect(names(lineup, "B").filter((n) => n === "Two")).toHaveLength(1);
  });
  it("moveTo into a real fixture category that shares names creates no duplicates", () => {
    const base = fixtures.fios();
    const src = base.categories[0];
    const dst = base.categories[1];
    if (!src || !dst) throw new Error("fixture");
    dst.channels.push(structuredClone(src.channels[0] as never));
    const { lineup } = applyOps(base, [
      { op: "removeCategory", name: src.name, channels: { moveTo: dst.name } },
    ]);
    const got = names(lineup, dst.name);
    expect(got.filter((n) => n === src.channels[0]?.name)).toHaveLength(1);
  });
  it("stale: category missing / target missing (absent or same)", () => {
    expect(run([{ op: "removeCategory", name: "Q", channels: "delete" }]).stale[0]?.reason).toBe(
      "category missing",
    );
    expect(
      run([{ op: "removeCategory", name: "A", channels: { moveTo: "Q" } }]).stale[0]?.reason,
    ).toBe("target missing");
    expect(
      run([{ op: "removeCategory", name: "A", channels: { moveTo: "A" } }]).stale[0]?.reason,
    ).toBe("target missing");
  });
});

describe("moveCategory", () => {
  it("moves, clamped", () => {
    expect(catNames(run([{ op: "moveCategory", name: "C", index: 0 }]).lineup)).toEqual([
      "C",
      "A",
      "B",
    ]);
    expect(catNames(run([{ op: "moveCategory", name: "A", index: 99 }]).lineup)).toEqual([
      "B",
      "C",
      "A",
    ]);
    expect(catNames(run([{ op: "moveCategory", name: "B", index: -3 }]).lineup)).toEqual([
      "B",
      "A",
      "C",
    ]);
  });
  it("stale: category missing", () => {
    expect(run([{ op: "moveCategory", name: "Q", index: 0 }]).stale[0]?.reason).toBe(
      "category missing",
    );
  });
});

describe("moveChannel", () => {
  it("moves to another category at index or end", () => {
    const a = run([{ op: "moveChannel", ch: { cat: "A", name: "One" }, to: "B", index: 0 }]).lineup;
    expect(names(a, "B")).toEqual(["One", "Two", "Bee"]);
    expect(names(a, "A")).not.toContain("One");
    const b = run([{ op: "moveChannel", ch: { cat: "A", name: "One" }, to: "B" }]).lineup;
    expect(names(b, "B")).toEqual(["Two", "Bee", "One"]);
  });
  it("to === own category reorders", () => {
    const { lineup, stale } = run([
      { op: "moveChannel", ch: { cat: "A", name: "One" }, to: "A", index: 2 },
    ]);
    expect(stale).toEqual([]);
    expect(names(lineup, "A")).toEqual(["Two", "Dup", "One", "Dup"]);
  });
  it("number disambiguates duplicate names, string and number alike", () => {
    const { lineup, stale } = run([
      { op: "moveChannel", ch: { cat: "A", name: "Dup", number: 4 }, to: "C" },
    ]);
    expect(stale).toEqual([]);
    expect(lineup.categories[2]?.channels[0]?.number).toBe("4");
  });
  it("stale: channel missing (absent, ambiguous, wrong number)", () => {
    expect(
      run([{ op: "moveChannel", ch: { cat: "A", name: "Q" }, to: "B" }]).stale[0]?.reason,
    ).toBe("channel missing");
    expect(
      run([{ op: "moveChannel", ch: { cat: "Q", name: "One" }, to: "B" }]).stale[0]?.reason,
    ).toBe("channel missing");
    expect(
      run([{ op: "moveChannel", ch: { cat: "A", name: "Dup" }, to: "C" }]).stale[0]?.reason,
    ).toBe("channel missing");
    expect(
      run([{ op: "moveChannel", ch: { cat: "A", name: "Dup", number: 9 }, to: "C" }]).stale[0]
        ?.reason,
    ).toBe("channel missing");
  });
  it("stale: target missing / duplicate name in target", () => {
    expect(
      run([{ op: "moveChannel", ch: { cat: "A", name: "One" }, to: "Q" }]).stale[0]?.reason,
    ).toBe("target missing");
    expect(
      run([{ op: "moveChannel", ch: { cat: "A", name: "Two" }, to: "B" }]).stale[0]?.reason,
    ).toBe("duplicate name in target");
  });
});

describe("copyChannel", () => {
  it("clones, leaving the original", () => {
    const { lineup, stale } = run([
      { op: "copyChannel", ch: { cat: "A", name: "One" }, to: "B", index: 1 },
    ]);
    expect(stale).toEqual([]);
    expect(names(lineup, "A")).toContain("One");
    expect(names(lineup, "B")).toEqual(["Two", "One", "Bee"]);
  });
  it("stale reasons", () => {
    expect(
      run([{ op: "copyChannel", ch: { cat: "A", name: "Q" }, to: "B" }]).stale[0]?.reason,
    ).toBe("channel missing");
    expect(
      run([{ op: "copyChannel", ch: { cat: "A", name: "One" }, to: "Q" }]).stale[0]?.reason,
    ).toBe("target missing");
    expect(
      run([{ op: "copyChannel", ch: { cat: "A", name: "Two" }, to: "B" }]).stale[0]?.reason,
    ).toBe("duplicate name in target");
    expect(
      run([{ op: "copyChannel", ch: { cat: "A", name: "One" }, to: "A" }]).stale[0]?.reason,
    ).toBe("same category");
  });
});

describe("removeChannel", () => {
  it("removes", () => {
    const { lineup, stale } = run([{ op: "removeChannel", ch: { cat: "B", name: "Bee" } }]);
    expect(stale).toEqual([]);
    expect(names(lineup, "B")).toEqual(["Two"]);
  });
  it("stale: channel missing", () => {
    expect(run([{ op: "removeChannel", ch: { cat: "B", name: "Q" } }]).stale[0]?.reason).toBe(
      "channel missing",
    );
  });
});

describe("reorderChannel", () => {
  it("moves within category, clamped", () => {
    expect(
      names(run([{ op: "reorderChannel", ch: { cat: "A", name: "One" }, index: 1 }]).lineup, "A"),
    ).toEqual(["Two", "One", "Dup", "Dup"]);
    expect(
      names(run([{ op: "reorderChannel", ch: { cat: "A", name: "One" }, index: 99 }]).lineup, "A"),
    ).toEqual(["Two", "Dup", "Dup", "One"]);
    expect(
      names(run([{ op: "reorderChannel", ch: { cat: "A", name: "Two" }, index: -1 }]).lineup, "A"),
    ).toEqual(["Two", "One", "Dup", "Dup"]);
  });
  it("stale: channel missing", () => {
    expect(
      run([{ op: "reorderChannel", ch: { cat: "A", name: "Q" }, index: 0 }]).stale[0]?.reason,
    ).toBe("channel missing");
  });
});
