import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RegionResult } from "../core/regions/types.ts";
import type { Lineup, Recipe } from "../core/types.ts";
import { createRegionCache, deriveState, type IptvState, type StaticState } from "./derive.ts";

const resolveRegion = vi.hoisted(() => vi.fn());
vi.mock("../core/regions/resolve.ts", () => ({ resolveRegion }));

const base: Lineup = {
  package: "Base",
  date: "2020-01-01",
  categories: {
    News: [{ name: "Alpha", number: 5 }],
    Sports: [{ name: "Beta", number: "20-21" }],
  },
};

const recipe = (over: Partial<Recipe> = {}): Recipe => ({
  schema: "lineup-builder/recipe@1",
  meta: { package: "Mine", fileName: "US_Mine_lineup.json" },
  base: { kind: "embedded", lineup: base },
  ops: [],
  regions: [],
  regionPlacement: "end",
  ...over,
});

const region = (id: string, numberStart: number) => ({
  id,
  zip: "07036",
  category: `Local ${id}`,
  numberStart,
  rules: [],
  preferNetwork: {},
  dedupeByNetwork: true,
  includeSubchannels: [],
  excludeStations: [],
});

const iptv: IptvState = { channels: [], feeds: [], fetchedAt: 0, fromCache: false, offline: false };
const staticData: StaticState = {
  zipDma: {},
  dmas: {},
  corrections: { cityDma: {}, stations: {} },
};

beforeEach(() => {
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

describe("deriveState", () => {
  it("is empty without a recipe or base", () => {
    const d = deriveState(
      { recipe: null, base: null, iptv: null, staticData: null },
      { today: "2026-01-01" },
    );
    expect(d.exported).toBeNull();
    expect(d.lineup.categories).toEqual([]);
  });

  it("exports a base-only lineup with the injected date", () => {
    const d = deriveState(
      { recipe: recipe(), base, iptv: null, staticData: null },
      { today: "2026-02-03" },
    );
    expect(d.exported?.date).toBe("2026-02-03");
    expect(d.exported?.package).toBe("Mine");
    expect(Object.keys(d.exported?.categories ?? {})).toEqual(["News", "Sports"]);
    expect(d.validation.errors).toEqual([]);
    expect(resolveRegion).not.toHaveBeenCalled();
  });

  it("has no export while regions wait for data, then places them", () => {
    const r = recipe({ regions: [region("a", 100)] });
    const pending = deriveState(
      { recipe: r, base, iptv: null, staticData: null },
      { today: "2026-01-01" },
    );
    expect(pending.exported).toBeNull();
    expect(pending.regions).toEqual([]);

    const d = deriveState({ recipe: r, base, iptv, staticData }, { today: "2026-01-01" });
    expect(Object.keys(d.exported?.categories ?? {})).toEqual(["News", "Sports", "Local a"]);
    expect(d.regions).toHaveLength(1);
  });

  it("places region categories after a named category", () => {
    const r = recipe({ regions: [region("a", 100)], regionPlacement: { after: "News" } });
    const d = deriveState({ recipe: r, base, iptv, staticData }, { today: "2026-01-01" });
    expect(Object.keys(d.exported?.categories ?? {})).toEqual(["News", "Local a", "Sports"]);
  });

  it("reports overlaps between regions and with base numbers", () => {
    const r = recipe({ regions: [region("a", 100), region("b", 101), region("c", 20)] });
    const d = deriveState({ recipe: r, base, iptv, staticData }, { today: "2026-01-01" });
    expect(d.overlaps).toEqual([
      { a: "a", b: "b", from: 101, to: 101 },
      { a: "c", b: "base", from: 20, to: 20 },
    ]);
  });

  it("surfaces stale ops", () => {
    const r = recipe({ ops: [{ op: "removeChannel", ch: { cat: "News", name: "Gone" } }] });
    const d = deriveState({ recipe: r, base, iptv, staticData }, { today: "2026-01-01" });
    expect(d.stale.map((s) => s.index)).toEqual([0]);
  });

  it("memoizes resolveRegion per region and data identity", () => {
    const cache = createRegionCache();
    const r = recipe({ regions: [region("a", 100), region("b", 200)] });
    const run = (rec: Recipe, data = iptv) =>
      deriveState({ recipe: rec, base, iptv: data, staticData }, { today: "2026-01-01", cache });
    run(r);
    expect(resolveRegion).toHaveBeenCalledTimes(2);
    run({ ...r, ops: [{ op: "removeChannel", ch: { cat: "News", name: "Alpha" } }] });
    expect(resolveRegion).toHaveBeenCalledTimes(2);
    run({ ...r, regions: [r.regions[0]!, region("b", 300)] });
    expect(resolveRegion).toHaveBeenCalledTimes(3);
    run(r, { ...iptv });
    expect(resolveRegion).toHaveBeenCalledTimes(5);
  });

  it("keeps the board usable when resolveRegion throws", () => {
    resolveRegion.mockImplementation(() => {
      throw new Error("boom");
    });
    const r = recipe({ regions: [region("a", 100)] });
    const d = deriveState({ recipe: r, base, iptv, staticData }, { today: "2026-01-01" });
    expect(d.regions[0]?.channels).toEqual([]);
  });
});
