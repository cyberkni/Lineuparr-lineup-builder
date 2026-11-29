import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AUTOSAVE_KEY,
  loadAutosave,
  parseRecipe,
  recipeUrlFromSearch,
  saveAutosave,
  serializeRecipe,
} from "./io.ts";
import type { Recipe } from "../types.ts";

const CAT = "Local – New York"; // en dash

const sampleRecipe: Recipe = {
  schema: "lineup-builder/recipe@1",
  meta: { package: "Dan Custom", description: "Café lineup — test", fileName: "US_Dan-Custom_lineup.json" },
  base: {
    kind: "embedded",
    lineup: {
      package: "Base",
      categories: {
        Sports: [{ name: "ESPN", number: 101, aliases: ["ESPN HD"], addon: { x: 1 } }],
        "2024": [{ name: "Ch é", number: "923-946" }],
      },
    },
  },
  ops: [
    { op: "addCategory", name: CAT, index: 0 },
    { op: "renameCategory", from: "Sports", to: "Sport" },
    { op: "removeCategory", name: "Old", channels: "delete" },
    { op: "removeCategory", name: "Older", channels: { moveTo: "Sport" } },
    { op: "moveCategory", name: CAT, index: 2 },
    { op: "moveChannel", ch: { cat: "Sport", name: "ESPN", number: 101 }, to: CAT, index: 1 },
    { op: "copyChannel", ch: { cat: "Sport", name: "ESPN" }, to: CAT },
    { op: "removeChannel", ch: { cat: CAT, name: "WPIX-DT (CW)", number: 2000 } },
    { op: "reorderChannel", ch: { cat: CAT, name: "WCBS-TV (CBS)" }, index: 0 },
  ],
  regions: [
    {
      id: "nyc",
      zip: "07036",
      dmaOverride: 501,
      category: CAT,
      numberStart: 2000,
      rules: [{ action: "exclude", field: "language", match: ["spa"] }],
      preferNetwork: { PBS: "WNET", "2024": "X" },
      dedupeByNetwork: true,
      includeSubchannels: ["WPIX/AntennaTV.us"],
      excludeStations: ["WXTV"],
      showLowPower: false,
    },
    {
      id: "denver",
      zip: "80205",
      category: "Local – Denver",
      numberStart: 3000,
      rules: [],
      preferNetwork: {},
      dedupeByNetwork: false,
      includeSubchannels: [],
      excludeStations: [],
      showLowPower: true,
    },
  ],
  regionPlacement: { after: "Sport" },
};

const minimalRecipeText = JSON.stringify({
  schema: "lineup-builder/recipe@1",
  meta: { package: "P", fileName: "f.json" },
  base: { kind: "url", url: "https://example.com/a.json" },
  regions: [{ id: "r", zip: "10001", category: "Local", numberStart: 2000 }],
});

function fakeStorage(impl: Partial<Storage> = {}): Storage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    key: () => null,
    getItem: (k: string) => (data.has(k) ? (data.get(k) as string) : null),
    setItem: (k: string, v: string) => {
      data.set(k, String(v));
    },
    removeItem: (k: string) => {
      data.delete(k);
    },
    ...impl,
  } as Storage & { data: Map<string, string> };
}

describe("serializeRecipe / parseRecipe round trip", () => {
  it("round-trips every op type, two regions, an embedded base and an en-dash category", () => {
    const text = serializeRecipe(sampleRecipe);
    const parsed = parseRecipe(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.recipe).toEqual(sampleRecipe);
    expect(serializeRecipe(parsed.recipe)).toBe(text);
  });

  it("uses 2-space indent, a trailing newline, and the card's top-level key order", () => {
    const text = serializeRecipe(sampleRecipe);
    expect(text.endsWith("}\n")).toBe(true);
    expect(text).toContain('\n  "schema": "lineup-builder/recipe@1"');
    const keys = Object.keys(JSON.parse(text));
    expect(keys).toEqual(["schema", "meta", "base", "ops", "regions", "regionPlacement"]);
    expect(Object.keys(JSON.parse(text).meta)).toEqual(["package", "description", "fileName"]);
    expect(Object.keys(JSON.parse(text).regions[0])).toEqual([
      "id",
      "zip",
      "dmaOverride",
      "category",
      "numberStart",
      "rules",
      "preferNetwork",
      "dedupeByNetwork",
      "includeSubchannels",
      "excludeStations",
      "showLowPower",
    ]);
  });

  it("is deterministic regardless of input key order and drops undefined fields", () => {
    const shuffled = {
      regionPlacement: "end",
      regions: [
        {
          showLowPower: undefined,
          excludeStations: [],
          includeSubchannels: [],
          dedupeByNetwork: true,
          preferNetwork: {},
          rules: [],
          numberStart: 2000,
          category: "Local",
          zip: "10001",
          id: "r",
        },
      ],
      ops: [{ name: "Local", index: undefined, op: "addCategory" }],
      base: { url: "https://example.com/a.json", kind: "url" },
      meta: { fileName: "f.json", package: "P", description: undefined },
      schema: "lineup-builder/recipe@1",
    } as unknown as Recipe;
    const ordered = {
      schema: "lineup-builder/recipe@1",
      meta: { package: "P", fileName: "f.json" },
      base: { kind: "url", url: "https://example.com/a.json" },
      ops: [{ op: "addCategory", name: "Local" }],
      regions: [
        {
          id: "r",
          zip: "10001",
          category: "Local",
          numberStart: 2000,
          rules: [],
          preferNetwork: {},
          dedupeByNetwork: true,
          includeSubchannels: [],
          excludeStations: [],
        },
      ],
      regionPlacement: "end",
    } as unknown as Recipe;
    expect(serializeRecipe(shuffled)).toBe(serializeRecipe(ordered));
    expect(serializeRecipe(ordered)).not.toContain("undefined");
  });
});

describe("parseRecipe errors", () => {
  it("reports invalid JSON with the parser message", () => {
    const r = parseRecipe("{not json");
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.startsWith("This file is not valid JSON (")).toBe(true);
    expect(r.error.endsWith(").")).toBe(true);
  });

  it.each([["[]"], ["42"], ["null"], ['"text"'], ['{"meta":{}}'], ['{"schema":5}'], ['{"schema":"other@1"}']])(
    "rejects non-recipe input %s",
    (text) => {
      expect(parseRecipe(text)).toEqual({
        ok: false,
        error: "This file is not a Lineup Builder recipe.",
      });
    },
  );

  it("names an unsupported recipe format", () => {
    expect(parseRecipe('{"schema":"lineup-builder/recipe@2"}')).toEqual({
      ok: false,
      error:
        "This recipe uses format lineup-builder/recipe@2, which this version of Lineup Builder cannot read.",
    });
  });

  it("reports damaged recipes with the path of the first issue", () => {
    const bad = JSON.parse(minimalRecipeText);
    bad.regions[0].zip = "123";
    const r = parseRecipe(JSON.stringify(bad));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.startsWith("The recipe is damaged: regions.0.zip: ")).toBe(true);
    expect(r.error).not.toContain("; ");
  });

  it("joins at most three issues with '; '", () => {
    const bad = JSON.parse(minimalRecipeText);
    bad.regions[0] = { id: 1, zip: "x", category: 2, numberStart: "a" };
    bad.meta = { package: 3, fileName: 4 };
    bad.regionPlacement = "middle";
    const r = parseRecipe(JSON.stringify(bad));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.startsWith("The recipe is damaged: ")).toBe(true);
    const parts = r.error.slice("The recipe is damaged: ".length).split("; ");
    expect(parts).toHaveLength(3);
  });
});

describe("parseRecipe defaults", () => {
  it("fills defaults for a minimal region", () => {
    const r = parseRecipe(minimalRecipeText);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const [region] = r.recipe.regions;
    if (!region) throw new Error("expected one region");
    expect(region.dedupeByNetwork).toBe(true);
    expect(region.rules).toEqual([]);
    expect(region.includeSubchannels).toEqual([]);
    expect(region.excludeStations).toEqual([]);
    expect(region.preferNetwork).toEqual({});
    expect(region.showLowPower).toBe(false);
    expect(r.recipe.regionPlacement).toBe("end");
    expect(r.recipe.ops).toEqual([]);
  });

  it("does not overwrite explicit values", () => {
    const obj = JSON.parse(minimalRecipeText);
    obj.regions[0].dedupeByNetwork = false;
    obj.regions[0].showLowPower = true;
    const r = parseRecipe(JSON.stringify(obj));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const [region] = r.recipe.regions;
    if (!region) throw new Error("expected one region");
    expect(region.dedupeByNetwork).toBe(false);
    expect(region.showLowPower).toBe(true);
  });
});

describe("autosave", () => {
  it("round-trips through storage", () => {
    const s = fakeStorage();
    saveAutosave(sampleRecipe, s);
    expect(s.data.get(AUTOSAVE_KEY)).toBe(serializeRecipe(sampleRecipe));
    expect(loadAutosave(s)).toEqual(sampleRecipe);
  });

  it("returns null when nothing is saved", () => {
    expect(loadAutosave(fakeStorage())).toBeNull();
  });

  it("returns null when getItem throws", () => {
    const s = fakeStorage({
      getItem: () => {
        throw new Error("denied");
      },
    });
    expect(loadAutosave(s)).toBeNull();
  });

  it("returns null for stored garbage", () => {
    const s = fakeStorage();
    s.data.set(AUTOSAVE_KEY, "{oops");
    expect(loadAutosave(s)).toBeNull();
  });

  it("does not throw when setItem throws", () => {
    const s = fakeStorage({
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    });
    expect(() => saveAutosave(sampleRecipe, s)).not.toThrow();
  });
});

describe("recipeUrlFromSearch", () => {
  it("returns an encoded https URL", () => {
    const url = "https://gist.example.com/raw/abc.lineup-recipe.json?x=1&y=2";
    expect(recipeUrlFromSearch(`?recipe=${encodeURIComponent(url)}`)).toBe(url);
  });

  it("accepts http URLs", () => {
    expect(recipeUrlFromSearch("?recipe=http%3A%2F%2Fexample.com%2Fr.json")).toBe(
      "http://example.com/r.json",
    );
  });

  it("rejects javascript: URLs", () => {
    expect(recipeUrlFromSearch("?recipe=javascript%3Aalert(1)")).toBeNull();
  });

  it("returns null when the parameter is missing or not a URL", () => {
    expect(recipeUrlFromSearch("")).toBeNull();
    expect(recipeUrlFromSearch("?other=https%3A%2F%2Fa.example")).toBeNull();
    expect(recipeUrlFromSearch("?recipe=not-a-url")).toBeNull();
  });
});

describe("LB-58: serializer and parser fallbacks", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("writes unknown top-level keys after the known ones, sorted", () => {
    const withExtra = { ...sampleRecipe, zeta: 1, alpha: true } as unknown as Recipe;
    const keys = Object.keys(JSON.parse(serializeRecipe(withExtra)) as object);
    expect(keys.slice(-2)).toEqual(["alpha", "zeta"]);
    expect(keys[0]).toBe("schema");
  });

  it("canonicalizes a non-object meta, a non-array regions list and a non-object region", () => {
    const odd = (patch: object) => JSON.parse(serializeRecipe({ ...sampleRecipe, ...patch } as Recipe)) as Record<string, unknown>;
    expect(odd({ meta: null }).meta).toBeNull();
    expect(odd({ regions: { b: 1, a: 2 } }).regions).toEqual({ a: 2, b: 1 });
    expect(odd({ regions: ["x"] }).regions).toEqual(["x"]);
  });

  it("rejects a non-array regions list and a non-object region with a damaged-recipe error", () => {
    const base = JSON.parse(serializeRecipe(sampleRecipe)) as Record<string, unknown>;
    for (const regions of ["nope", ["nope"]]) {
      const res = parseRecipe(JSON.stringify({ ...base, regions }));
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error).toMatch(/^The recipe is damaged: regions/);
    }
  });

  it("reports a non-Error JSON failure by its string value", () => {
    vi.spyOn(JSON, "parse").mockImplementationOnce(() => {
      throw "boom";
    });
    expect(parseRecipe("{}")).toEqual({ ok: false, error: "This file is not valid JSON (boom)." });
  });

  it("uses the global localStorage when no storage is passed", () => {
    const s = fakeStorage();
    vi.stubGlobal("localStorage", s);
    saveAutosave(sampleRecipe);
    expect(s.data.has(AUTOSAVE_KEY)).toBe(true);
    expect(loadAutosave()).toEqual(sampleRecipe);
  });

  it("treats a localStorage getter that throws as no storage", () => {
    const desc = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get() {
        throw new Error("SecurityError");
      },
    });
    try {
      expect(loadAutosave()).toBeNull();
      expect(() => saveAutosave(sampleRecipe)).not.toThrow();
    } finally {
      if (desc) Object.defineProperty(globalThis, "localStorage", desc);
      else delete (globalThis as { localStorage?: Storage }).localStorage;
    }
  });
});
