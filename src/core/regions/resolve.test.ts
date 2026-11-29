import { describe, expect, it } from "vitest";
import correctionsRaw from "../../../public/data/corrections.json?raw";
import channelsRaw from "../../../tests/fixtures/iptv/channels.json?raw";
import feedsRaw from "../../../tests/fixtures/iptv/feeds.json?raw";
import dmasRaw from "../../../tests/fixtures/markets/dmas.json?raw";
import zipDmaRaw from "../../../tests/fixtures/markets/zip-dma.json?raw";
import { RegionSchema } from "../schemas.ts";
import type { Corrections, DmaInfo, IptvChannel, IptvFeed, Region } from "../types.ts";
import { newRegion } from "./channels.ts";
import { expandPresets } from "./filter.ts";
import { resolveRegion } from "./resolve.ts";
import type { RegionData, RegionResult, StationRow } from "./types.ts";

const data: RegionData = {
  zipDma: JSON.parse(zipDmaRaw) as Record<string, number>,
  dmas: JSON.parse(dmasRaw) as Record<string, DmaInfo>,
  feeds: JSON.parse(feedsRaw) as IptvFeed[],
  channels: JSON.parse(channelsRaw) as IptvChannel[],
  corrections: JSON.parse(correctionsRaw) as Corrections,
};

function nycRegion(over: Partial<Region> = {}): Region {
  return {
    ...newRegion("07036", { existing: [], baseNumbers: [], dmaName: "New York" }),
    numberStart: 2000,
    rules: expandPresets("no-spanish"),
    preferNetwork: { PBS: "WNET" },
    excludeStations: ["WTBY", "WRNN"],
    ...over,
  };
}

const rowOf = (res: RegionResult, cs: string): StationRow => {
  const row = res.rows.find((r) => r.station.callsign === cs);
  if (!row) throw new Error(`no row for ${cs}`);
  return row;
};
const keptSet = (res: RegionResult) =>
  res.rows
    .filter((r) => r.status.kind === "kept")
    .map((r) => r.station.callsign)
    .sort();

describe("resolveRegion 07036", () => {
  const res = resolveRegion(nycRegion(), data);

  it("resolves the NYC DMA", () => {
    expect(res.dma).toBe(501);
    expect(res.dmaName).toBe("New York");
    expect(res.error).toBeUndefined();
  });

  it("keeps exactly the worked-example set", () => {
    expect(keptSet(res)).toEqual(
      ["WABC", "WCBS", "WNBC", "WNET", "WNYW", "WPIX", "WPXN", "WWOR"].sort(),
    );
    expect(rowOf(res, "WPXN").station.network).toBe("ION TV");
  });

  it("gives every excluded station exactly one reason", () => {
    expect(rowOf(res, "WNJB").status).toEqual({
      kind: "excluded",
      reason: { by: "dedupe", keptCallsign: "WNET" },
    });
    for (const cs of ["WNJU", "WXTV", "WFUT"]) {
      expect(rowOf(res, cs).status, cs).toEqual({
        kind: "excluded",
        reason: { by: "rule", ruleIndex: 0 },
      });
    }
    const fold = (x: string) => x.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
    const rule0 = expandPresets("no-spanish")[0];
    expect(rule0?.field).toBe("network");
    expect(rule0?.action).toBe("exclude");
    expect(rule0?.match.map(fold)).toContain("unimas");
    expect(rowOf(res, "WFUT").station.network).toBe("UniMas");
    expect(rule0?.match.map(fold)).toContain(fold(rowOf(res, "WFUT").station.network ?? ""));
    for (const cs of ["WTBY", "WRNN"]) {
      expect(rowOf(res, cs).status, cs).toEqual({ kind: "excluded", reason: { by: "manual" } });
    }
    const lows = res.rows.filter((r) => r.station.lowPower);
    expect(lows.map((r) => r.station.callsign).sort()).toEqual(
      ["W41DO", "WKOB", "WMBQ", "WNMF", "WNWT", "WNYN", "WNYX", "WXNY"].sort(),
    );
    for (const r of lows) expect(r.status).toEqual({ kind: "excluded", reason: { by: "lowPower" } });
    const reasons = new Set(["rule", "dedupe", "manual", "lowPower"]);
    for (const r of res.rows) {
      if (r.status.kind === "excluded") expect(reasons.has(r.status.reason.by)).toBe(true);
    }
  });

  it("keeps WWOR on its own merit, not as a dedupe loser to WRNN", () => {
    const wwor = rowOf(res, "WWOR");
    expect(wwor.status).toEqual({ kind: "kept" });
    for (const r of res.rows) {
      if (r.status.kind === "excluded" && r.status.reason.by === "dedupe") {
        expect(r.status.reason.keptCallsign).not.toBe("WRNN");
      }
    }
    expect(rowOf(res, "WRNN").status).toEqual({ kind: "excluded", reason: { by: "manual" } });
  });

  it("WPIX is not an ABC dedupe candidate", () => {
    const abc = res.rows.find((r) => r.dedupe?.network === "ABC");
    expect(abc?.dedupe?.candidates ?? []).not.toContain("WPIX");
    expect(rowOf(res, "WPIX").station.network).toBe("The CW");
    expect(rowOf(res, "WXTV").station.origin).toBe("iptv-org");
  });

  it("numbers channels from numberStart in station order", () => {
    expect(res.channels).toHaveLength(8);
    res.channels.forEach((c, i) => expect(c.number).toBe(2000 + i));
  });
});

describe("resolveRegion without excludeStations", () => {
  const res = resolveRegion(nycRegion({ excludeStations: [] }), data);

  it("also keeps WTBY and WRNN, and still WWOR and WPXN", () => {
    for (const cs of ["WTBY", "WRNN", "WWOR", "WPXN"]) {
      expect(rowOf(res, cs).status, cs).toEqual({ kind: "kept" });
    }
  });

  it("gives WRNN Shop LC without MNT, WTBY no network, WWOR MNT", () => {
    const wrnn = rowOf(res, "WRNN").station;
    expect(wrnn.network).toBe("Shop LC");
    expect(wrnn.primary?.channelId).toBe("ShopLC.us");
    expect([wrnn.primary, ...wrnn.subchannels].some((f) => f?.channelId === "MNT.us")).toBe(false);
    const wtby = rowOf(res, "WTBY").station;
    expect(wtby.network).toBeNull();
    expect(wtby.primary).toBeNull();
    expect(rowOf(res, "WWOR").station.network).toBe("MNT");
  });
});

describe("languages from corrections", () => {
  const res = resolveRegion(nycRegion({ excludeStations: [] }), data);
  it("tags English and Spanish stations", () => {
    for (const cs of ["WNBC", "WPIX", "WRNN"]) {
      expect(rowOf(res, cs).station.languages, cs).toEqual(["eng"]);
    }
    for (const cs of ["WNJU", "WXTV", "WFUT"]) {
      expect(rowOf(res, cs).station.languages, cs).toEqual(["spa"]);
    }
  });
});

describe("subchannels", () => {
  it("names an opted-in subchannel decision-13 style, numbered right after its station", () => {
    const res = resolveRegion(nycRegion({ includeSubchannels: ["WPIX/AntennaTV.us"] }), data);
    const i = res.channels.findIndex((c) => c.name === "WPIX Antenna TV");
    expect(i).toBeGreaterThan(0);
    const parent = res.channels[i - 1];
    expect(parent?.name).toMatch(/^WPIX/);
    expect(res.channels[i]?.number).toBe((parent?.number as number) + 1);
  });
});

describe("zip handling", () => {
  it("returns an error state for an unknown zip", () => {
    const res = resolveRegion(nycRegion({ zip: "00000" }), data);
    expect(res).toEqual({
      regionId: "new-york",
      dma: null,
      dmaName: null,
      error: "unknown-zip",
      rows: [],
      channels: [],
    });
  });

  it("resolves an unknown zip when dmaOverride is set", () => {
    const res = resolveRegion(nycRegion({ zip: "00000", dmaOverride: 501 }), data);
    expect(res.error).toBeUndefined();
    expect(res.dma).toBe(501);
    expect(res.channels.length).toBeGreaterThan(0);
  });

  it("resolves a leading-zero zip given as a string", () => {
    expect(resolveRegion(nycRegion({ zip: "07036" }), data).dma).toBe(501);
  });

  it("rejects a numeric zip in the schema instead of padding it", () => {
    const bad = { ...nycRegion(), zip: 7036 };
    expect(RegionSchema.safeParse(bad).success).toBe(false);
    expect(RegionSchema.safeParse(nycRegion()).success).toBe(true);
  });

  it("treats a malformed zip string as unknown", () => {
    expect(resolveRegion(nycRegion({ zip: "7036" }), data).error).toBe("unknown-zip");
  });
});

function seededShuffle<T>(arr: T[], seed: number): T[] {
  const a = [...arr];
  let s = seed;
  for (let i = a.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) % 4294967296;
    const j = s % (i + 1);
    [a[i], a[j]] = [a[j] as T, a[i] as T];
  }
  return a;
}

describe("determinism", () => {
  it("is independent of feed and channel order (20 seeded shuffles)", () => {
    const region = nycRegion({ includeSubchannels: ["WPIX/AntennaTV.us"] });
    const expected = resolveRegion(region, data);
    for (let seed = 1; seed <= 20; seed++) {
      const shuffled: RegionData = {
        ...data,
        feeds: seededShuffle(data.feeds, seed),
        channels: seededShuffle(data.channels, seed + 100),
      };
      expect(resolveRegion(region, shuffled)).toEqual(expected);
    }
  });
});

describe("LB-58: resolveRegion fallbacks", () => {
  const iptvFeed = (channel: string, isMain: boolean): IptvFeed => ({
    channel,
    id: "WTST",
    name: "WTST",
    alt_names: [],
    is_main: isMain,
    broadcast_area: ["ct/USTST"],
    timezones: ["America/New_York"],
    languages: ["eng"],
    format: "1080i",
  });
  const tiny: RegionData = {
    zipDma: { "12345": 700 },
    dmas: { "700": { name: "Testville", cities: ["USTST"], states: ["US-XX"] } },
    feeds: [iptvFeed("NBC.us", true), iptvFeed("Mystery.us", false)],
    channels: [
      { id: "NBC.us", name: "NBC", alt_names: [], network: null, owners: [], country: "US", categories: [] },
    ],
    corrections: { cityDma: {}, stations: {} },
  };
  const tinyRegion = (over: Partial<Region> = {}): Region => ({
    ...newRegion("12345", { existing: [], baseNumbers: [], dmaName: "Testville" }),
    ...over,
  });

  it("keeps a callsign-shaped subchannel name when iptv-org has no channel for it", () => {
    const res = resolveRegion(tinyRegion({ includeSubchannels: ["WTST/Mystery.us"] }), tiny);
    expect(res.dmaName).toBe("Testville");
    expect(res.channels.map((c) => c.name)).toEqual(["WTST (NBC)", "WTST Mystery"]);
  });

  it("a dmaOverride with no DMA entry resolves with no cities and no name", () => {
    const res = resolveRegion(tinyRegion({ dmaOverride: 999 }), tiny);
    expect(res).toEqual({ regionId: "testville", dma: 999, dmaName: null, rows: [], channels: [] });
  });
});
