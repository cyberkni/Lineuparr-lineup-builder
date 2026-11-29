/**
 * The checklist: one named test per non-region item of the spec's "Tricky behaviors" list, plus the
 * base-plus-edits golden. Items that belong to the region pipeline are covered by LB-30.
 * Overlap with the module unit tests is intentional.
 */
import { describe, expect, it } from "vitest";
import { assembleLineup, exportLineup, type ExportInput } from "./export/lineup.ts";
import { validateLineup } from "./export/validate.ts";
import { toWorking } from "./lineup.ts";
import { applyOps } from "./recipe/apply.ts";
import { compactOps } from "./recipe/compact.ts";
import {
  AUTOSAVE_KEY,
  loadAutosave,
  parseRecipe,
  saveAutosave,
  serializeRecipe,
} from "./recipe/io.ts";
import type { Category, Lineup, Op, Recipe, WorkingLineup } from "./types.ts";

const raws = import.meta.glob<string>("../../tests/fixtures/lineuparr/US_*.json", {
  eager: true,
  query: "?raw",
  import: "default",
});

function fixture(fileName: string): Lineup {
  const key = Object.keys(raws).find((k) => k.endsWith(`/${fileName}`));
  const text = key === undefined ? undefined : raws[key];
  if (text === undefined) throw new Error(`missing fixture ${fileName}`);
  return JSON.parse(text) as Lineup;
}

const BASE_NAME = "US_Verizon-FIOS-All-11743_lineup.json";
const baseLineup = fixture(BASE_NAME);
const base = toWorking(baseLineup);

const EN = "Local – New York"; // en dash

const mini = (cats: Record<string, Array<Record<string, unknown>>>): WorkingLineup =>
  toWorking({ package: "Mini", categories: cats } as Lineup);

const names = (w: WorkingLineup): string[] => w.categories.map((c) => c.name);
const chNames = (w: WorkingLineup, cat: string): string[] =>
  (w.categories.find((c) => c.name === cat)?.channels ?? []).map((c) => c.name);

function input(lineup: WorkingLineup, over: Partial<ExportInput> = {}): ExportInput {
  return {
    lineup,
    regionCategories: [],
    placement: "end",
    meta: { package: "Mini", fileName: "US_Mini_lineup.json" },
    source: "SRC",
    notes: "NOTES",
    today: "2026-01-01",
    ...over,
  };
}

/** Minimal in-memory Storage. */
class FakeStorage implements Storage {
  private data = new Map<string, string>();
  get length(): number {
    return this.data.size;
  }
  clear(): void {
    this.data.clear();
  }
  getItem(k: string): string | null {
    return this.data.get(k) ?? null;
  }
  key(i: number): string | null {
    return [...this.data.keys()][i] ?? null;
  }
  removeItem(k: string): void {
    this.data.delete(k);
  }
  setItem(k: string, v: string): void {
    this.data.set(k, v);
  }
}

function recipeOf(ops: Op[], over: Partial<Recipe> = {}): Recipe {
  return {
    schema: "lineup-builder/recipe@1",
    meta: { package: "Mini", fileName: "US_Mini_lineup.json" },
    base: { kind: "url", url: "https://example.invalid/base.json" },
    ops,
    regions: [],
    regionPlacement: "end",
    ...over,
  };
}

describe("tricky behaviors: ops, export, recipe", () => {
  it("rename chain A→B→C compacts to A→C", () => {
    const w = mini({ A: [{ name: "x", number: 1 }] });
    const ops: Op[] = [
      { op: "renameCategory", from: "A", to: "B" },
      { op: "renameCategory", from: "B", to: "C" },
    ];
    expect(compactOps(w, ops)).toEqual([{ op: "renameCategory", from: "A", to: "C" }]);
  });

  it("renaming back to the original removes the op entirely", () => {
    const w = mini({ A: [{ name: "x", number: 1 }] });
    const ops: Op[] = [
      { op: "renameCategory", from: "A", to: "B" },
      { op: "renameCategory", from: "B", to: "A" },
    ];
    expect(compactOps(w, ops)).toEqual([]);
  });

  it("copy a channel, then rename or move the original: the copy is unaffected and the ×2 count follows", () => {
    const w = mini({
      A: [{ name: "ESPN", number: 570, addon: { k: 1 } }],
      B: [{ name: "Other", number: 2 }],
      C: [{ name: "Spare", number: 3 }],
    });
    const copy: Op = { op: "copyChannel", ch: { cat: "A", name: "ESPN" }, to: "B" };
    const afterCopy = applyOps(w, [copy]).lineup;
    const original = afterCopy.categories.find((c) => c.name === "A")?.channels[0];
    const copied = afterCopy.categories.find((c) => c.name === "B")?.channels[1];
    expect(copied).toEqual(original);
    expect(copied).not.toBe(original); // deep copy

    const moved = applyOps(w, [copy, { op: "moveChannel", ch: { cat: "A", name: "ESPN" }, to: "C" }]);
    expect(moved.stale).toEqual([]);
    expect(chNames(moved.lineup, "B")).toEqual(["Other", "ESPN"]);
    expect(chNames(moved.lineup, "C")).toEqual(["Spare", "ESPN"]);
    expect(chNames(moved.lineup, "A")).toEqual([]);
    // Name count across categories (what the ×2 chip shows): 2 after the move, 2 before.
    const count = (l: WorkingLineup): number =>
      l.categories.flatMap((c) => c.channels).filter((c) => c.name === "ESPN").length;
    expect(count(afterCopy)).toBe(2);
    expect(count(moved.lineup)).toBe(2);

    const renamed = applyOps(w, [copy, { op: "renameCategory", from: "A", to: "A2" }]);
    expect(renamed.stale).toEqual([]);
    expect(chNames(renamed.lineup, "B")).toEqual(["Other", "ESPN"]);
  });

  it("moving a channel into a category that already has that name is blocked (stale: duplicate name in target)", () => {
    const w = mini({
      A: [{ name: "ESPN", number: 570 }],
      B: [{ name: "ESPN", number: 571 }],
    });
    const { lineup, stale } = applyOps(w, [
      { op: "moveChannel", ch: { cat: "A", name: "ESPN" }, to: "B" },
    ]);
    expect(stale).toHaveLength(1);
    expect(stale[0]?.reason).toBe("duplicate name in target");
    expect(lineup).toEqual(w);
  });

  it("removeCategory with moveTo into a category that already holds duplicates does not double them", () => {
    const w = mini({
      A: [
        { name: "ESPN", number: 570 },
        { name: "Fresh", number: 1 },
      ],
      B: [{ name: "ESPN", number: 570 }],
    });
    const { lineup, stale } = applyOps(w, [
      { op: "removeCategory", name: "A", channels: { moveTo: "B" } },
    ]);
    expect(stale).toEqual([]);
    expect(names(lineup)).toEqual(["B"]);
    expect(chNames(lineup, "B")).toEqual(["ESPN", "Fresh"]);
  });

  it("when the base drops a channel upstream, the op targeting it is stale and later ops still apply", () => {
    const upstream = mini({ A: [{ name: "Keep", number: 1 }], B: [{ name: "Other", number: 2 }] });
    const ops: Op[] = [
      { op: "removeChannel", ch: { cat: "A", name: "Dropped" } },
      { op: "renameCategory", from: "B", to: "B2" },
      { op: "moveChannel", ch: { cat: "A", name: "Keep" }, to: "B2" },
    ];
    const { lineup, stale } = applyOps(upstream, ops);
    expect(stale.map((s) => [s.index, s.reason])).toEqual([[0, "channel missing"]]);
    expect(chNames(lineup, "B2")).toEqual(["Other", "Keep"]);
  });

  it("base number ranges and unknown fields (addon, epg_ids, notes) pass through export untouched", () => {
    const original = {
      name: "Range",
      number: "923-946",
      aliases: ["R"],
      epg_ids: ["a.us", "b.us"],
      addon: { deep: [1, { x: null }] },
      notes: "keep me",
      future_field: { z: 1 },
    };
    const w = mini({ A: [original, { name: "Pad", number: 5 }], B: [{ name: "Other", number: 6 }] });
    const { lineup } = applyOps(w, [
      { op: "moveChannel", ch: { cat: "A", name: "Range" }, to: "B", index: 0 },
    ]);
    const out = exportLineup(input(lineup)) as Lineup;
    expect(out.categories.B?.[0]).toEqual(original);
    expect(JSON.stringify(out.categories.B?.[0])).toBe(JSON.stringify(original));
  });

  it("unicode category names (en dash) round-trip through recipe, localStorage and export", () => {
    const w = mini({ News: [{ name: "HLN", number: 101 }] });
    const recipe = recipeOf([{ op: "renameCategory", from: "News", to: EN }]);

    const parsed = parseRecipe(serializeRecipe(recipe));
    expect(parsed.ok).toBe(true);
    expect(parsed.ok && parsed.recipe).toEqual(recipe);

    const storage = new FakeStorage();
    saveAutosave(recipe, storage);
    expect(storage.getItem(AUTOSAVE_KEY)).toContain(EN);
    const restored = loadAutosave(storage);
    expect(restored).toEqual(recipe);

    const out = exportLineup(input(applyOps(w, restored?.ops ?? []).lineup));
    expect(Object.keys(out.categories)).toEqual([EN]);
    expect(JSON.stringify(out)).toContain(EN);
  });

  it("export order is deterministic: category order, then channel order", () => {
    const w = mini({
      Zeta: [
        { name: "b", number: 2 },
        { name: "a", number: 1 },
      ],
      Alpha: [{ name: "c", number: 3 }],
    });
    const regions: Category[] = [{ name: "R", channels: [{ name: "r", number: 9 }] }];
    const run = (): string =>
      JSON.stringify(exportLineup(input(applyOps(w, []).lineup, { regionCategories: regions })));
    const first = run();
    expect(run()).toBe(first);
    const out = JSON.parse(first) as Lineup;
    expect(Object.keys(out.categories)).toEqual(["Zeta", "Alpha", "R"]);
    expect(out.categories.Zeta?.map((c) => c.name)).toEqual(["b", "a"]);
    expect(Object.keys(out)).toEqual(["package", "date", "source", "notes", "categories"]);
  });

  it("a corrupt recipe import returns a readable error", () => {
    for (const text of ["", "{not json", "[]", '{"schema":"other"}', '{"schema":"lineup-builder/recipe@1"}']) {
      const r = parseRecipe(text);
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.error.length).toBeGreaterThan(10);
        expect(r.error).not.toMatch(/\[object|NaN/);
      }
    }
  });

  it("an older-schema recipe import returns a readable error", () => {
    const r = parseRecipe(JSON.stringify({ ...recipeOf([]), schema: "lineup-builder/recipe@0" }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("lineup-builder/recipe@0");
  });
});

describe("base + edits golden", () => {
  const ops: Op[] = [
    { op: "renameCategory", from: "Local", to: EN },
    { op: "addCategory", name: "Weather", index: 2 },
    { op: "copyChannel", ch: { cat: "Sports", name: "ESPN" }, to: "News" },
    { op: "moveChannel", ch: { cat: "News", name: "HLN" }, to: "Weather" },
    { op: "removeChannel", ch: { cat: "Sports", name: "ACC Network" } },
    { op: "renameCategory", from: "Faith", to: "Faith & Family" },
    { op: "removeCategory", name: "Adult & PPV", channels: { moveTo: "Movies" } },
    { op: "reorderChannel", ch: { cat: "Kids", name: "Disney Channel" }, index: 3 },
    { op: "moveCategory", name: "Music", index: 0 },
    { op: "moveChannel", ch: { cat: "Kids", name: "Disney XD" }, to: "Weather", index: 0 },
    { op: "copyChannel", ch: { cat: "Sports", name: "ESPN" }, to: "Weather" },
    { op: "moveCategory", name: EN, index: 3 },
  ];

  it("has 12 ops and none are stale", () => {
    expect(ops).toHaveLength(12);
    expect(applyOps(base, ops).stale).toEqual([]);
  });

  it("matches the golden file and validates clean", async () => {
    const { lineup } = applyOps(base, ops);
    const text =
      JSON.stringify(
        exportLineup(
          input(lineup, {
            meta: { package: baseLineup.package as string, fileName: BASE_NAME },
            source: "Lineup Builder: base US_Verizon-FIOS-All-11743; regions none",
            notes: "Built with Lineup Builder (recipe@1).",
          }),
        ),
        null,
        2,
      ) + "\n";
    expect(validateLineup(assembleLineup(input(lineup)), BASE_NAME).errors).toEqual([]);
    await expect(text).toMatchFileSnapshot("../../tests/goldens/base-plus-edits.json");
  });
});
