import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Region } from "../types.ts";
import { expandPresets, filterStations } from "./filter.ts";
import type { Station } from "./types.ts";

function st(callsign: string, o: Partial<Station> = {}): Station {
  return {
    callsign,
    display: callsign,
    dma: 501,
    cityCode: "ct/USNYC",
    network: null,
    languages: ["eng"],
    categories: [],
    primary: null,
    subchannels: [],
    lowPower: false,
    origin: "iptv-org",
    ...o,
  };
}

function region(o: Partial<Region> = {}): Region {
  return {
    id: "r",
    zip: "07036",
    category: "NYC",
    numberStart: 100,
    rules: [],
    preferNetwork: {},
    dedupeByNetwork: true,
    includeSubchannels: [],
    excludeStations: [],
    ...o,
  };
}

const statusOf = (rows: ReturnType<typeof filterStations>, cs: string) =>
  rows.find((r) => r.station.callsign === cs)!.status;

describe("filterStations", () => {
  it("excludes low-power unless showLowPower", () => {
    const s = [st("WAAA-LD", { lowPower: true }), st("WBBB")];
    expect(statusOf(filterStations(s, region()), "WAAA-LD")).toEqual({
      kind: "excluded",
      reason: { by: "lowPower" },
    });
    expect(statusOf(filterStations(s, region({ showLowPower: true })), "WAAA-LD")).toEqual({
      kind: "kept",
    });
  });

  it("first matching rule wins (include before exclude)", () => {
    const s = [st("WAAA", { network: "ABC" }), st("WBBB", { network: "NBC" })];
    const r = region({
      dedupeByNetwork: false,
      rules: [
        { action: "include", field: "callsign", match: ["WAAA"] },
        { action: "exclude", field: "network", match: ["ABC", "NBC"] },
      ],
    });
    const rows = filterStations(s, r);
    expect(statusOf(rows, "WAAA")).toEqual({ kind: "kept" });
    expect(statusOf(rows, "WBBB")).toEqual({
      kind: "excluded",
      reason: { by: "rule", ruleIndex: 1 },
    });
  });

  it("matches language, category and callsign globs", () => {
    const s = [
      st("WABC", { languages: ["spa"] }),
      st("KXYZ", { categories: ["news"] }),
      st("WQRS-LD", { lowPower: true }),
      st("WNET"),
    ];
    const r = region({
      showLowPower: true,
      rules: [
        { action: "exclude", field: "language", match: ["spa"] },
        { action: "exclude", field: "category", match: ["News"] },
        { action: "exclude", field: "callsign", match: ["*LD"] },
      ],
    });
    const rows = filterStations(s, r);
    expect(statusOf(rows, "WABC")).toEqual({ kind: "excluded", reason: { by: "rule", ruleIndex: 0 } });
    expect(statusOf(rows, "KXYZ")).toEqual({ kind: "excluded", reason: { by: "rule", ruleIndex: 1 } });
    expect(statusOf(rows, "WQRS-LD")).toEqual({
      kind: "excluded",
      reason: { by: "rule", ruleIndex: 2 },
    });
    expect(statusOf(rows, "WNET")).toEqual({ kind: "kept" });
    const w = filterStations(
      s,
      region({ rules: [{ action: "exclude", field: "callsign", match: ["W*"] }] }),
    );
    expect(statusOf(w, "WNET")).toEqual({ kind: "excluded", reason: { by: "rule", ruleIndex: 0 } });
    expect(statusOf(w, "KXYZ")).toEqual({ kind: "kept" });
  });

  it("No Spanish network rule excludes WNJU tagged eng", () => {
    const s = [st("WNJU", { network: "Telemundo", languages: ["eng"] })];
    const rows = filterStations(s, region({ rules: expandPresets("no-spanish") }));
    expect(rows[0]!.status).toEqual({ kind: "excluded", reason: { by: "rule", ruleIndex: 0 } });
  });

  it("folds diacritics: UniMas matches UniMás", () => {
    const s = [st("WFUT", { network: "UniMas" })];
    const rows = filterStations(s, region({ rules: expandPresets("no-spanish") }));
    expect(rows[0]!.status).toEqual({ kind: "excluded", reason: { by: "rule", ruleIndex: 0 } });
  });

  describe("dedupe", () => {
    const pbs = () => [st("WNJB", { network: "PBS" }), st("WNET", { network: "PBS" })];

    it("preferNetwork picks the winner", () => {
      const rows = filterStations(pbs(), region({ preferNetwork: { PBS: "WNET" } }));
      expect(statusOf(rows, "WNJB")).toEqual({
        kind: "excluded",
        reason: { by: "dedupe", keptCallsign: "WNET" },
      });
      expect(statusOf(rows, "WNET")).toEqual({ kind: "kept" });
      expect(rows[0]!.dedupe).toEqual({
        network: "PBS",
        candidates: ["WNET", "WNJB"],
        chosen: "WNET",
      });
    });

    it("matches preferNetwork key case-insensitively", () => {
      const rows = filterStations(pbs(), region({ preferNetwork: { pbs: "WNJB" } }));
      expect(statusOf(rows, "WNJB")).toEqual({ kind: "kept" });
    });

    it("defaults to callsign A-Z", () => {
      const rows = filterStations(pbs(), region());
      expect(statusOf(rows, "WNET")).toEqual({ kind: "kept" });
    });

    it("records preferIgnored when the preferred station was excluded by a rule", () => {
      const three = [...pbs(), st("WLIW", { network: "PBS" })];
      const rows = filterStations(
        three,
        region({
          preferNetwork: { PBS: "WNJB" },
          rules: [{ action: "exclude", field: "callsign", match: ["WNJB"] }],
        }),
      );
      expect(statusOf(rows, "WNJB")).toEqual({ kind: "excluded", reason: { by: "rule", ruleIndex: 0 } });
      expect(statusOf(rows, "WLIW")).toEqual({ kind: "kept" });
      expect(statusOf(rows, "WNET")).toEqual({
        kind: "excluded",
        reason: { by: "dedupe", keptCallsign: "WLIW" },
      });
      expect(rows.find((r) => r.station.callsign === "WLIW")!.dedupe).toMatchObject({
        chosen: "WLIW",
        preferIgnored: "WNJB",
      });
    });

    it("full-power beats low-power even when the low-power callsign sorts first", () => {
      const s = [st("WAAA-LD", { network: "MNT", lowPower: true }), st("WZZZ", { network: "MNT" })];
      const rows = filterStations(s, region({ showLowPower: true }));
      expect(statusOf(rows, "WZZZ")).toEqual({ kind: "kept" });
      expect(statusOf(rows, "WAAA-LD")).toEqual({
        kind: "excluded",
        reason: { by: "dedupe", keptCallsign: "WZZZ" },
      });
    });

    it("dedupeByNetwork false keeps both", () => {
      const rows = filterStations(pbs(), region({ dedupeByNetwork: false }));
      expect(rows.every((r) => r.status.kind === "kept")).toBe(true);
      expect(rows.every((r) => r.dedupe === undefined)).toBe(true);
    });

    it("ignores null networks", () => {
      const rows = filterStations([st("WAAA"), st("WBBB")], region());
      expect(rows.every((r) => r.status.kind === "kept")).toBe(true);
    });
  });

  it("manual exclude of the dedupe winner leaves both excluded with distinct reasons", () => {
    const s = [st("WNJB", { network: "PBS" }), st("WNET", { network: "PBS" })];
    const rows = filterStations(
      s,
      region({ preferNetwork: { PBS: "WNET" }, excludeStations: ["WNET"] }),
    );
    expect(statusOf(rows, "WNET")).toEqual({ kind: "excluded", reason: { by: "manual" } });
    expect(statusOf(rows, "WNJB")).toEqual({
      kind: "excluded",
      reason: { by: "dedupe", keptCallsign: "WNET" },
    });
  });

  it("manual exclude of a plain station", () => {
    const rows = filterStations([st("WAAA")], region({ excludeStations: ["WAAA"] }));
    expect(rows[0]!.status).toEqual({ kind: "excluded", reason: { by: "manual" } });
  });

  it("property: one row per input in order, valid status, independent of input order", () => {
    const stationArb = fc.record({
      cs: fc.stringMatching(/^[WK][A-D]{2,3}$/),
      net: fc.constantFrom(null, "PBS", "ABC", "UniMas"),
      lp: fc.boolean(),
      lang: fc.constantFrom("eng", "spa"),
    });
    fc.assert(
      fc.property(
        fc.uniqueArray(stationArb, { selector: (x) => x.cs, maxLength: 8 }),
        fc.boolean(),
        fc.array(fc.constantFrom("WAB", "KBC", "WCD"), { maxLength: 3 }),
        (items, dedupe, manual) => {
          const stations = items.map((x) =>
            st(x.cs, { network: x.net, lowPower: x.lp, languages: [x.lang] }),
          );
          const r = region({
            dedupeByNetwork: dedupe,
            excludeStations: manual,
            rules: expandPresets("no-spanish"),
          });
          const rows = filterStations(stations, r);
          expect(rows.map((x) => x.station.callsign)).toEqual(stations.map((x) => x.callsign));
          for (const row of rows) {
            expect(["kept", "excluded"]).toContain(row.status.kind);
          }
          const rev = filterStations([...stations].reverse(), r);
          const byCs = (rs: typeof rows) =>
            Object.fromEntries(rs.map((x) => [x.station.callsign, x.status]));
          expect(byCs(rev)).toEqual(byCs(rows));
        },
      ),
    );
  });
});

describe("expandPresets", () => {
  it("returns the No Spanish rules", () => {
    expect(expandPresets("no-spanish")).toEqual([
      {
        action: "exclude",
        field: "network",
        match: [
          "Telemundo",
          "Univision",
          "UniMás",
          "TeleXitos",
          "Estrella TV",
          "Azteca América",
          "LATV",
          "TeleMundo Puerto Rico",
        ],
      },
      { action: "exclude", field: "language", match: ["spa"] },
    ]);
  });
});
