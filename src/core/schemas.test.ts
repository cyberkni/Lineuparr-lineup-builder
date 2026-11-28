import { describe, expect, it } from "vitest";
import { ChannelSchema, RecipeSchema, RegionSchema } from "./schemas.ts";

const minimalRecipe = {
  schema: "lineup-builder/recipe@1",
  meta: { package: "Mine", fileName: "US_Mine_lineup.json" },
  base: {
    kind: "repo",
    repo: "PiratesIRC/Dispatcharr-Lineuparr-Plugin",
    path: "Lineuparr/US_Default_lineup.json",
    ref: "main",
  },
  ops: [],
  regions: [],
  regionPlacement: "end",
};

describe("RecipeSchema", () => {
  it("parses a minimal valid recipe", () => {
    expect(RecipeSchema.safeParse(minimalRecipe).success).toBe(true);
  });

  it("rejects a wrong schema string", () => {
    const r = RecipeSchema.safeParse({ ...minimalRecipe, schema: "lineup-builder/recipe@2" });
    expect(r.success).toBe(false);
  });
});

describe("ChannelSchema", () => {
  it("keeps unknown fields on parse", () => {
    const ch = { name: "ESPN", number: 5, addon: { a: 1 }, custom_thing: [1, 2], notes: "n" };
    expect(ChannelSchema.parse(ch)).toEqual(ch);
  });

  it("accepts a range string number", () => {
    expect(ChannelSchema.safeParse({ name: "X", number: "923-946" }).success).toBe(true);
  });

  it("rejects a non-numeric string number", () => {
    expect(ChannelSchema.safeParse({ name: "X", number: "abc" }).success).toBe(false);
  });
});

describe("RegionSchema", () => {
  const region = {
    id: "nyc",
    zip: "07036",
    category: "Local",
    numberStart: 2000,
    rules: [],
    preferNetwork: {},
    dedupeByNetwork: true,
    includeSubchannels: [],
    excludeStations: [],
  };

  it("keeps leading-zero zips as strings", () => {
    expect(RegionSchema.parse(region).zip).toBe("07036");
  });

  it("rejects non 5-digit zips", () => {
    expect(RegionSchema.safeParse({ ...region, zip: "7036" }).success).toBe(false);
  });
});
