import { clear } from "idb-keyval";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTOSAVE_KEY, serializeRecipe } from "../core/recipe/io.ts";
import type { RegionResult } from "../core/regions/types.ts";
import type { BaseRef, Lineup, Op, Recipe } from "../core/types.ts";
import { lineuparrFileText, source } from "../test/msw/fixtures.ts";
import { setLatestSha, setRawOverride } from "../test/msw/handlers.ts";
import { server } from "../test/msw/server.ts";
import { BACKUP_KEY, resetStore, setClock, useStore } from "./store.ts";

const resolveRegion = vi.hoisted(() => vi.fn());
vi.mock("../core/regions/resolve.ts", () => ({ resolveRegion }));

const FILE = "US_Verizon-FIOS_lineup.json";
const PATH = `Lineuparr/${FILE}`;
const SHA = source.lineuparrSha;
const repo = (file = FILE, sha?: string): BaseRef => ({
  kind: "repo",
  repo: "PiratesIRC/Dispatcharr-Lineuparr-Plugin",
  path: `Lineuparr/${file}`,
  ref: "main",
  ...(sha ? { sha } : {}),
});

const fixture = JSON.parse(lineuparrFileText(FILE)!) as Lineup;
const firstCat = Object.keys(fixture.categories)[0]!;
const firstChannel = fixture.categories[firstCat]![0]!.name;

const recipeOf = (over: Partial<Recipe> = {}): Recipe => ({
  schema: "lineup-builder/recipe@1",
  meta: { package: "Mine", fileName: "US_Mine_lineup.json" },
  base: repo(FILE, SHA),
  ops: [],
  regions: [],
  regionPlacement: "end",
  ...over,
});

class MemoryStorage {
  private m = new Map<string, string>();
  getItem(k: string): string | null {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.m.set(k, v);
  }
  removeItem(k: string): void {
    this.m.delete(k);
  }
  clear(): void {
    this.m.clear();
  }
}
const storage = new MemoryStorage();

const rename = (from: string, to: string): Op => ({ op: "renameCategory", from, to });
const removeFirst: Op = { op: "removeChannel", ch: { cat: firstCat, name: firstChannel } };

/** Plain-data snapshot of the state (no functions) for deep-equality checks. */
const data = (): unknown => {
  const s = useStore.getState();
  return JSON.parse(
    JSON.stringify({
      status: s.status,
      error: s.error,
      recipe: s.recipe,
      base: s.base,
      baseSha: s.baseSha,
      latestSha: s.latestSha,
      derived: s.derived,
      canUndo: s.canUndo,
      canRedo: s.canRedo,
    }),
  );
};

/** The fixture with its first channel removed, served as the new upstream version. */
function publishUpstreamWithoutFirstChannel(): void {
  const changed = structuredClone(fixture);
  changed.categories[firstCat] = changed.categories[firstCat]!.filter((c) => c.name !== firstChannel);
  setLatestSha("new");
  setRawOverride("new", PATH, changed);
}

beforeEach(async () => {
  vi.stubGlobal("localStorage", storage);
  storage.clear();
  await clear();
  resetStore();
  setClock(() => "2026-03-04");
  resolveRegion.mockReset();
  resolveRegion.mockImplementation((r: { id: string; numberStart: number }): RegionResult => ({
    regionId: r.id,
    dma: 501,
    dmaName: "New York",
    rows: [],
    channels: [
      { name: `${r.id} one`, number: r.numberStart },
      { name: `${r.id} two`, number: r.numberStart + 1 },
    ],
  }));
});

afterEach(() => {
  vi.useRealTimers();
  resetStore();
  vi.unstubAllGlobals();
});

describe("init", () => {
  it("restores the autosave and loads base and data", async () => {
    const r = recipeOf({ ops: [rename(firstCat, "Renamed")] });
    storage.setItem(AUTOSAVE_KEY, serializeRecipe(r));
    await useStore.getState().init({ search: "" });
    const s = useStore.getState();
    expect(s.status).toBe("ready");
    expect(s.recipe).toEqual(r);
    expect(s.baseSha).toBe(SHA);
    expect(s.latestSha).toBeUndefined();
    expect(s.iptv?.channels.length).toBeGreaterThan(0);
    expect(s.staticData?.zipDma["07036"]).toBe(501);
    expect(s.derived.lineup.categories[0]?.name).toBe("Renamed");
    expect(s.derived.exported?.date).toBe("2026-03-04");
    expect(s.canUndo).toBe(false);
  });

  it("loads ?recipe= and backs up an existing autosave", async () => {
    const old = serializeRecipe(
      recipeOf({ meta: { package: "Old", fileName: "US_Old_lineup.json" } }),
    );
    storage.setItem(AUTOSAVE_KEY, old);
    const fromUrl = recipeOf({ meta: { package: "Shared", fileName: "US_Shared_lineup.json" } });
    server.use(
      http.get("https://example.test/r.json", () => HttpResponse.text(serializeRecipe(fromUrl))),
    );
    await useStore
      .getState()
      .init({ search: `?recipe=${encodeURIComponent("https://example.test/r.json")}` });
    const s = useStore.getState();
    expect(s.status).toBe("ready");
    expect(s.recipe?.meta.package).toBe("Shared");
    expect(storage.getItem(BACKUP_KEY)).toBe(old);
  });

  it("shows the start screen when there is nothing to restore", async () => {
    await useStore.getState().init({ search: "" });
    const s = useStore.getState();
    expect(s.status).toBe("ready");
    expect(s.recipe).toBeNull();
    expect(s.base).toBeNull();
  });

  it("reports a bad ?recipe= without loading anything", async () => {
    server.use(http.get("https://example.test/bad.json", () => HttpResponse.text("nope")));
    await useStore
      .getState()
      .init({ search: `?recipe=${encodeURIComponent("https://example.test/bad.json")}` });
    expect(useStore.getState().status).toBe("error");
    expect(useStore.getState().recipe).toBeNull();
  });

  it("leaves the board usable when iptv-org data fails", async () => {
    server.use(http.get("https://iptv-org.github.io/api/channels.json", () => HttpResponse.error()));
    storage.setItem(AUTOSAVE_KEY, serializeRecipe(recipeOf()));
    await useStore.getState().init({ search: "" });
    const s = useStore.getState();
    expect(s.status).toBe("ready");
    expect(s.iptv).toBeNull();
    expect(s.iptvError).toBeTruthy();
    expect(s.staticData).not.toBeNull();
    expect(s.derived.lineup.categories.length).toBeGreaterThan(0);
  });
});

describe("startFromBase / changeBase", () => {
  it("creates a pinned recipe with a -Custom file name", async () => {
    await useStore.getState().startFromBase(repo());
    const r = useStore.getState().recipe!;
    expect(r.meta.fileName).toBe("US_Verizon-FIOS-Custom_lineup.json");
    expect(r.meta.package).toBe(fixture.package);
    expect(r.meta.description).toBe(fixture.description);
    expect(r.ops).toEqual([]);
    expect(r.regions).toEqual([]);
    expect(r.regionPlacement).toBe("end");
    expect(r.base).toMatchObject({ kind: "repo", sha: SHA });
    expect(useStore.getState().baseSha).toBe(SHA);
    expect(useStore.getState().canUndo).toBe(false);
  });

  it("changeBase keeps ops and regions and re-derives", async () => {
    await useStore.getState().startFromBase(repo());
    useStore.getState().applyOp(removeFirst);
    useStore.getState().addRegion("07036");
    await useStore.getState().changeBase(repo("US_Verizon-FIOS-All-11743_lineup.json"));
    const n = useStore.getState();
    expect(n.recipe?.base).toMatchObject({
      path: "Lineuparr/US_Verizon-FIOS-All-11743_lineup.json",
    });
    expect(n.recipe?.ops).toHaveLength(1);
    expect(n.recipe?.regions).toHaveLength(1);
    expect(n.base?.package).toContain("All Available");
    n.undo();
    expect(useStore.getState().recipe?.base).toMatchObject({ path: PATH });
    await vi.waitFor(() => expect(useStore.getState().base?.package).toBe(fixture.package));
  });
});

describe("base updated upstream", () => {
  it("flags latestSha and stale ops, then accepts the update", async () => {
    storage.setItem(AUTOSAVE_KEY, serializeRecipe(recipeOf({ ops: [removeFirst] })));
    publishUpstreamWithoutFirstChannel();

    await useStore.getState().init({ search: "" });
    let s = useStore.getState();
    expect(s.latestSha).toBe("new");
    expect(s.baseSha).toBe(SHA);
    expect(s.derived.stale.map((x) => x.index)).toEqual([0]);

    await s.acceptBaseUpdate();
    s = useStore.getState();
    expect(s.recipe?.base).toMatchObject({ sha: "new" });
    expect(s.baseSha).toBe("new");
    expect(s.latestSha).toBeUndefined();
    expect(s.canUndo).toBe(true);
  });

  it("usePinnedBase returns to the pinned version", async () => {
    storage.setItem(AUTOSAVE_KEY, serializeRecipe(recipeOf({ ops: [removeFirst] })));
    publishUpstreamWithoutFirstChannel();
    await useStore.getState().init({ search: "" });
    expect(useStore.getState().derived.stale).toHaveLength(1);

    await useStore.getState().usePinnedBase();
    const s = useStore.getState();
    expect(s.latestSha).toBeUndefined();
    expect(s.baseSha).toBe(SHA);
    expect(s.derived.stale).toEqual([]);
    expect(s.recipe?.base).toMatchObject({ sha: SHA });
  });
});

describe("undo / redo", () => {
  beforeEach(async () => {
    await useStore.getState().startFromBase(repo());
  });

  it("undoes ops, regions and meta changes in order", () => {
    const start = useStore.getState().recipe!;
    useStore.getState().applyOp(rename(firstCat, "A"));
    useStore.getState().addRegion("07036");
    useStore.getState().setMeta({ package: "Changed" });
    expect(useStore.getState().canUndo).toBe(true);
    expect(useStore.getState().canRedo).toBe(false);

    useStore.getState().undo();
    expect(useStore.getState().recipe?.meta.package).toBe(start.meta.package);
    expect(useStore.getState().recipe?.regions).toHaveLength(1);
    useStore.getState().undo();
    expect(useStore.getState().recipe?.regions).toHaveLength(0);
    expect(useStore.getState().recipe?.ops).toHaveLength(1);
    useStore.getState().undo();
    expect(useStore.getState().recipe).toEqual(start);
    expect(useStore.getState().canUndo).toBe(false);
    expect(useStore.getState().canRedo).toBe(true);

    useStore.getState().redo();
    useStore.getState().redo();
    useStore.getState().redo();
    expect(useStore.getState().recipe?.meta.package).toBe("Changed");
    expect(useStore.getState().canRedo).toBe(false);
  });

  it("treats a batch as one undo step", () => {
    useStore.getState().applyOps([rename(firstCat, "A"), rename("A", "B")]);
    expect(useStore.getState().recipe?.ops).toHaveLength(2);
    useStore.getState().undo();
    expect(useStore.getState().recipe?.ops).toHaveLength(0);
    expect(useStore.getState().canUndo).toBe(false);
  });

  it("clears redo on a new action", () => {
    useStore.getState().applyOp(rename(firstCat, "A"));
    useStore.getState().undo();
    expect(useStore.getState().canRedo).toBe(true);
    useStore.getState().setMeta({ package: "X" });
    expect(useStore.getState().canRedo).toBe(false);
  });

  it("caps history at 100 snapshots", () => {
    for (let i = 0; i < 105; i++) useStore.getState().applyOp(rename(`c${i}`, `c${i + 1}`));
    let undone = 0;
    while (useStore.getState().canUndo) {
      useStore.getState().undo();
      undone++;
    }
    expect(undone).toBe(100);
    expect(useStore.getState().recipe?.ops).toHaveLength(5);
  });

  it("ignores no-op changes", () => {
    useStore.getState().setMeta({ package: useStore.getState().recipe!.meta.package });
    useStore.getState().applyOps([]);
    expect(useStore.getState().canUndo).toBe(false);
  });
});

describe("regions and stale ops", () => {
  beforeEach(async () => {
    await useStore.getState().startFromBase(repo());
  });

  it("adds a region named from the DMA, and a board rename goes through updateRegion", () => {
    useStore.getState().addRegion("07036");
    const r = useStore.getState().recipe!.regions[0]!;
    expect(r).toMatchObject({ id: "new-york", zip: "07036", category: "Local – New York" });
    expect(useStore.getState().derived.regions).toHaveLength(1);

    useStore.getState().updateRegion(r.id, { category: "My Locals" });
    const st = useStore.getState();
    expect(st.recipe?.regions[0]?.category).toBe("My Locals");
    expect(st.recipe?.ops).toEqual([]);
    expect(Object.keys(st.derived.exported!.categories).at(-1)).toBe("My Locals");

    st.removeRegion(r.id);
    expect(useStore.getState().recipe?.regions).toEqual([]);
  });

  describe("moveRegion", () => {
    const ids = () => useStore.getState().recipe!.regions.map((r) => r.id);
    const addThree = () => {
      for (const zip of ["07036", "80205", "60601"]) useStore.getState().addRegion(zip);
      return ids();
    };

    it("moves first to last and last to first, never touching numberStart", () => {
      const [a, b, c] = addThree() as [string, string, string];
      const starts = Object.fromEntries(useStore.getState().recipe!.regions.map((r) => [r.id, r.numberStart]));
      useStore.getState().moveRegion(a, 2);
      expect(ids()).toEqual([b, c, a]);
      useStore.getState().moveRegion(a, 0);
      expect(ids()).toEqual([a, b, c]);
      const after = Object.fromEntries(useStore.getState().recipe!.regions.map((r) => [r.id, r.numberStart]));
      expect(after).toEqual(starts);
    });

    it("clamps out-of-range indexes", () => {
      const [a, b, c] = addThree() as [string, string, string];
      useStore.getState().moveRegion(a, 99);
      expect(ids()).toEqual([b, c, a]);
      useStore.getState().moveRegion(a, -5);
      expect(ids()).toEqual([a, b, c]);
    });

    it("is a no-op for the same index or an unknown id", () => {
      const [a] = addThree() as [string];
      const before = data();
      useStore.getState().moveRegion(a, 0);
      useStore.getState().moveRegion("nope", 1);
      useStore.getState().moveRegion(a, -3);
      expect(data()).toEqual(before);
    });

    it("is a no-op without a recipe", () => {
      resetStore();
      useStore.getState().moveRegion("x", 1);
      expect(useStore.getState().canUndo).toBe(false);
    });

    it("is one undo step and derived output follows the new order", () => {
      const [a, b, c] = addThree() as [string, string, string];
      const cats = () => Object.keys(useStore.getState().derived.exported!.categories);
      const regionCats = () => useStore.getState().recipe!.regions.map((r) => r.category);
      const original = [...regionCats()];
      useStore.getState().moveRegion(a, 2);
      expect(ids()).toEqual([b, c, a]);
      expect(useStore.getState().derived.regions.map((r) => r.regionId)).toEqual([b, c, a]);
      expect(cats().filter((n) => original.includes(n))).toEqual(regionCats());
      useStore.getState().undo();
      expect(ids()).toEqual([a, b, c]);
      expect(cats().filter((n) => original.includes(n))).toEqual(original);
    });
  });

  it("ignores an invalid zip", () => {
    useStore.getState().addRegion("1234");
    expect(useStore.getState().recipe?.regions).toEqual([]);
  });

  it("places region categories per regionPlacement using the resolved channels", () => {
    useStore.getState().addRegion("07036");
    useStore.getState().setRegionPlacement({ after: firstCat });
    const exported = useStore.getState().derived.exported!;
    const cats = Object.keys(exported.categories);
    expect(cats[0]).toBe(firstCat);
    expect(cats[1]).toBe("Local – New York");
    expect(exported.categories["Local – New York"]).toHaveLength(2);
    expect(resolveRegion).toHaveBeenCalledTimes(1);
  });

  it("drops and retargets stale ops", () => {
    useStore.getState().applyOps([
      { op: "removeChannel", ch: { cat: firstCat, name: "No Such Channel" } },
      { op: "removeChannel", ch: { cat: firstCat, name: "Also Missing" } },
    ]);
    expect(useStore.getState().derived.stale.map((s) => s.index)).toEqual([0, 1]);
    useStore.getState().retargetStaleOp(0, removeFirst);
    expect(useStore.getState().derived.stale.map((s) => s.index)).toEqual([1]);
    useStore.getState().dropStaleOp(1);
    expect(useStore.getState().derived.stale).toEqual([]);
    expect(useStore.getState().recipe?.ops).toHaveLength(1);
  });
});

describe("op-addressed actions", () => {
  const cats = (): string[] => useStore.getState().derived.lineup.categories.map((cat) => cat.name);
  const opsOf = (): Op[] => useStore.getState().recipe!.ops;
  const second = Object.keys(fixture.categories)[1]!;
  const third = Object.keys(fixture.categories)[2]!;
  const a: Op = { op: "moveCategory", name: firstCat, index: 1 };
  const b: Op = { op: "moveCategory", name: second, index: 0 };
  const c: Op = { op: "moveCategory", name: third, index: 0 };

  beforeEach(async () => {
    await useStore.getState().startFromBase(repo());
  });

  it("removeOps removes several ops as one undo step", () => {
    useStore.getState().applyOps([a, b, c]);
    useStore.getState().removeOps([0, 2]);
    expect(opsOf()).toEqual([b]);
    useStore.getState().undo();
    expect(opsOf()).toEqual([a, b, c]);
    useStore.getState().undo();
    expect(opsOf()).toEqual([]);
    expect(useStore.getState().canUndo).toBe(false);
  });

  it("removeOps ignores bad indices without an undo step", () => {
    useStore.getState().removeOps([0]);
    expect(useStore.getState().canUndo).toBe(false);
    useStore.getState().applyOp(a);
    useStore.getState().undo();
    const before = data();
    for (const bad of [[], [9], [-1], [1.5], [Number.NaN]]) useStore.getState().removeOps(bad);
    expect(data()).toEqual(before);
    expect(useStore.getState().canRedo).toBe(true);
  });

  it("removeOps([1, 1]) removes one op", () => {
    useStore.getState().applyOps([a, b, c]);
    useStore.getState().removeOps([1, 1]);
    expect(opsOf()).toEqual([a, c]);
  });

  it("removing a removeCategory op brings the category back in place", () => {
    const original = Object.keys(fixture.categories);
    useStore.getState().applyOp({ op: "removeCategory", name: second, channels: "delete" });
    expect(cats()).not.toContain(second);
    useStore.getState().removeOps([0]);
    expect(cats()).toEqual(original);
  });

  it("removing an op a later op depends on makes the later op stale", () => {
    useStore.getState().applyOps([
      rename(firstCat, "Renamed"),
      { op: "moveChannel", ch: { cat: second, name: fixture.categories[second]![0]!.name }, to: "Renamed" },
    ]);
    expect(useStore.getState().derived.stale).toEqual([]);
    useStore.getState().removeOps([0]);
    expect(useStore.getState().derived.stale.map((s) => s.index)).toEqual([0]);
  });

  it("replaceOp switches a category delete to a move", () => {
    const moved = fixture.categories[second]!.length;
    const original: Op = { op: "removeCategory", name: second, channels: "delete" };
    useStore.getState().applyOp(original);
    const size = (): number => useStore.getState().derived.exported!.categories[firstCat]!.length;
    const before = size();
    useStore.getState().replaceOp(0, { op: "removeCategory", name: second, channels: { moveTo: firstCat } });
    expect(size()).toBe(before + moved);
    expect(cats()).not.toContain(second);
    useStore.getState().undo();
    expect(opsOf()).toEqual([original]);
  });

  it("replaceOp is a no-op for an equal op or a bad index", () => {
    useStore.getState().applyOp(a);
    useStore.getState().undo();
    useStore.getState().redo();
    useStore.getState().replaceOp(0, { ...a });
    useStore.getState().replaceOp(1, b);
    useStore.getState().replaceOp(-1, b);
    expect(opsOf()).toEqual([a]);
    useStore.getState().undo();
    expect(useStore.getState().canUndo).toBe(false);
  });

  it("clears redo after either action", () => {
    useStore.getState().applyOp(a);
    useStore.getState().applyOp(b);
    useStore.getState().undo();
    expect(useStore.getState().canRedo).toBe(true);
    useStore.getState().removeOps([0]);
    expect(useStore.getState().canRedo).toBe(false);

    useStore.getState().applyOp(c);
    useStore.getState().applyOp(a);
    useStore.getState().undo();
    expect(useStore.getState().canRedo).toBe(true);
    useStore.getState().replaceOp(0, b);
    expect(useStore.getState().canRedo).toBe(false);
  });

  it("does nothing without a recipe", () => {
    resetStore();
    useStore.getState().removeOps([0]);
    useStore.getState().replaceOp(0, a);
    expect(useStore.getState().recipe).toBeNull();
  });
});

describe("autosave", () => {
  it("writes a compacted recipe after the debounce", async () => {
    await useStore.getState().startFromBase(repo());
    vi.useFakeTimers();
    storage.clear();
    useStore.getState().applyOp(rename(firstCat, "B"));
    useStore.getState().applyOp(rename("B", "C"));
    vi.advanceTimersByTime(299);
    expect(storage.getItem(AUTOSAVE_KEY)).toBeNull();
    vi.advanceTimersByTime(1);
    const saved = JSON.parse(storage.getItem(AUTOSAVE_KEY)!) as Recipe;
    expect(saved.ops).toEqual([rename(firstCat, "C")]);
    expect(useStore.getState().recipe?.ops).toHaveLength(2);
    const exported = JSON.parse(useStore.getState().exportRecipeText()) as Recipe;
    expect(exported.ops).toEqual([rename(firstCat, "C")]);
  });
});

describe("importRecipe", () => {
  it("rejects garbage and changes nothing", async () => {
    await useStore.getState().startFromBase(repo());
    useStore.getState().applyOp(rename(firstCat, "A"));
    const before = data();
    const res = await useStore.getState().importRecipe("{ not json");
    expect(res.ok).toBe(false);
    expect(res.ok ? "" : res.error).toBeTruthy();
    expect(data()).toEqual(before);
  });

  it("rejects when the base cannot be fetched and changes nothing", async () => {
    await useStore.getState().startFromBase(repo());
    const before = data();
    const bad = recipeOf({ base: repo("US_Missing_lineup.json", SHA) });
    const res = await useStore.getState().importRecipe(serializeRecipe(bad));
    expect(res.ok).toBe(false);
    expect(data()).toEqual(before);
  });

  it("imports a valid recipe as one undo step", async () => {
    await useStore.getState().startFromBase(repo());
    const incoming = recipeOf({ meta: { package: "Imported", fileName: "US_Imported_lineup.json" } });
    expect(await useStore.getState().importRecipe(serializeRecipe(incoming))).toEqual({ ok: true });
    expect(useStore.getState().recipe).toEqual(incoming);
    useStore.getState().undo();
    expect(useStore.getState().recipe?.meta.package).toBe(fixture.package);
  });
});
