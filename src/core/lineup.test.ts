import { describe, expect, it } from "vitest";
import { firstNumber, fromWorking, toWorking } from "./lineup.ts";
import type { Lineup } from "./types.ts";

const lineup: Lineup = {
  package: "Test",
  date: "2026-01-01",
  description: "d",
  source: "s",
  futureField: { x: 1 },
  categories: {
    Zeta: [{ name: "Z1", number: 1 }],
    Alpha: [
      { name: "A1", number: "923-946", addon: { k: 1 }, epg_ids: ["a"] },
      { name: "A2", number: 5 },
    ],
  },
};

describe("toWorking / fromWorking", () => {
  it("preserves category and channel order", () => {
    const w = toWorking(lineup);
    expect(w.categories.map((c) => c.name)).toEqual(["Zeta", "Alpha"]);
    expect(w.categories[1]?.channels.map((c) => c.name)).toEqual(["A1", "A2"]);
  });

  it("preserves header fields and unknown top-level keys", () => {
    const w = toWorking(lineup);
    expect(w.header).toEqual({
      package: "Test",
      date: "2026-01-01",
      description: "d",
      source: "s",
      futureField: { x: 1 },
    });
    expect("categories" in w.header).toBe(false);
  });

  it("round-trips deep-equal including key order", () => {
    const out = fromWorking(toWorking(lineup));
    expect(out).toEqual(lineup);
    expect(Object.keys(out)).toEqual(Object.keys(lineup));
    expect(Object.keys(out.categories)).toEqual(["Zeta", "Alpha"]);
    expect(JSON.stringify(out)).toBe(JSON.stringify(lineup));
  });

  it("preserves unknown channel fields", () => {
    const ch = toWorking(lineup).categories[1]?.channels[0];
    expect(ch?.addon).toEqual({ k: 1 });
    expect(ch?.epg_ids).toEqual(["a"]);
  });
});

describe("firstNumber", () => {
  it("parses ranges", () => expect(firstNumber("923-946")).toBe(923));
  it("passes numbers through", () => expect(firstNumber(5)).toBe(5));
  it("parses plain numeric strings", () => expect(firstNumber("12")).toBe(12));
});
