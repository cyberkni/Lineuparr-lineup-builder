import { describe, expect, it } from "vitest";
import type { IptvChannel, Region } from "../types.ts";
import { findNumberOverlaps, nameSubchannels, newRegion, regionChannels } from "./channels.ts";
import type { Feed, Station, StationRow } from "./types.ts";

function feed(overrides: Partial<Feed> & { channelId: string; name: string }): Feed {
  return {
    key: `WXXX/${overrides.channelId}`,
    feedId: `feed-${overrides.channelId}`,
    altNames: [],
    languages: ["eng"],
    isMain: false,
    cityCode: "USNYC",
    ...overrides,
  };
}

function station(overrides: Partial<Station> & { callsign: string }): Station {
  return {
    display: overrides.callsign,
    dma: 501,
    cityCode: "USNYC",
    network: null,
    languages: ["eng"],
    categories: [],
    primary: null,
    subchannels: [],
    lowPower: false,
    origin: "iptv-org",
    ...overrides,
  };
}

function kept(st: Station): StationRow {
  return { station: st, status: { kind: "kept" } };
}

function region(overrides: Partial<Region> = {}): Region {
  return {
    id: "nyc",
    zip: "10001",
    category: "Local – New York",
    numberStart: 2000,
    rules: [],
    preferNetwork: {},
    dedupeByNetwork: true,
    includeSubchannels: [],
    excludeStations: [],
    showLowPower: false,
    ...overrides,
  };
}

const wcbs = station({
  callsign: "WCBS",
  display: "WCBS-TV",
  network: "CBS",
  primary: feed({ channelId: "WCBS.us", name: "WCBS", altNames: ["WCBS"] }),
});

describe("regionChannels: names, aliases and numbers", () => {
  it("names a plain station with its network and builds aliases in card order", () => {
    const [ch] = regionChannels([kept(wcbs)], region());
    expect(ch).toEqual({
      name: "WCBS-TV (CBS)",
      number: 2000,
      aliases: ["WCBS", "WCBS-TV", "WCBS CBS"],
    });
    expect(ch).not.toHaveProperty("epg_ids");
  });

  it("uses the display name alone when the network is null", () => {
    const wkab = station({ callsign: "WKAB", display: "WKAB-TV", network: null });
    const [ch] = regionChannels([kept(wkab)], region());
    expect(ch).toEqual({ name: "WKAB-TV", number: 2000, aliases: ["WKAB", "WKAB-TV"] });
  });

  it("adds only callsign-shaped primary alt names as aliases", () => {
    const st = station({
      callsign: "WCBS",
      display: "WCBS-TV",
      network: "CBS",
      primary: feed({
        channelId: "WCBS.us",
        name: "WCBS",
        altNames: ["WCBS-DT", "CBS New York", "wcbs", "WCBS"],
      }),
    });
    const [ch] = regionChannels([kept(st)], region());
    expect(ch?.aliases).toEqual(["WCBS", "WCBS-TV", "WCBS-DT", "wcbs", "WCBS CBS"]);
  });

  it("numbers two opted-in subchannels after their parent and continues with the next station", () => {
    const antenna = feed({ channelId: "AntennaTV.us", name: "Antenna TV", key: "WPIX/AntennaTV.us" });
    const cozi = feed({ channelId: "Cozi.us", name: "Cozi TV", key: "WPIX/Cozi.us" });
    const bonus = feed({ channelId: "Bonus.us", name: "Bonus", key: "WPIX/Bonus.us" });
    const wpix = station({
      callsign: "WPIX",
      display: "WPIX",
      network: "CW",
      primary: feed({ channelId: "WPIX.us", name: "WPIX", altNames: ["WPIX"] }),
      subchannels: [antenna, cozi, bonus],
    });
    const wzzz = station({ callsign: "WZZZ", display: "WZZZ", network: null });

    const channels = regionChannels(
      [kept(wzzz), kept(wpix)],
      region({ includeSubchannels: ["WPIX/AntennaTV.us", "WPIX/Cozi.us"] }),
    );

    expect(channels.map((c) => [c.name, c.number])).toEqual([
      ["WPIX (CW)", 2000],
      ["WPIX Antenna TV", 2001],
      ["WPIX Cozi TV", 2002],
      ["WZZZ", 2003],
    ]);
  });

  it("gives a subchannel only the callsign-plus-subchannel alias, never the bare callsign", () => {
    const antenna = feed({ channelId: "AntennaTV.us", name: "Antenna TV", key: "WPIX/AntennaTV.us" });
    const wpix = station({
      callsign: "WPIX",
      display: "WPIX",
      network: "CW",
      primary: feed({ channelId: "WPIX.us", name: "WPIX" }),
      subchannels: [antenna],
    });
    const channels = regionChannels([kept(wpix)], region({ includeSubchannels: [antenna.key] }));
    const sub = channels[1];
    expect(sub).toEqual({
      name: "WPIX Antenna TV",
      number: 2001,
      aliases: ["WPIX Antenna TV"],
    });
    expect(sub?.aliases).not.toContain("WPIX");
  });

  it("uses the channelId without .us when the feed name is callsign-shaped", () => {
    const dt = feed({ channelId: "AntennaTV.us", name: "WPIX-DT", key: "WPIX/AntennaTV.us" });
    const wpix = station({ callsign: "WPIX", network: "CW", subchannels: [dt] });
    const channels = regionChannels([kept(wpix)], region({ includeSubchannels: [dt.key] }));
    expect(channels[1]?.name).toBe("WPIX AntennaTV");
    expect(channels[1]?.aliases).toEqual(["WPIX AntennaTV"]);
  });

  it("skips excluded rows entirely", () => {
    const excluded: StationRow = {
      station: station({ callsign: "WNJU", network: "Telemundo" }),
      status: { kind: "excluded", reason: { by: "manual" } },
    };
    const channels = regionChannels([excluded, kept(wcbs)], region());
    expect(channels.map((c) => c.name)).toEqual(["WCBS-TV (CBS)"]);
    expect(channels[0]?.number).toBe(2000);
  });

  it("produces the same output regardless of input row order", () => {
    const b = station({ callsign: "WBBB", network: "NBC" });
    const a = station({ callsign: "WAAA", network: "ABC" });
    const c = station({ callsign: "WCCC", network: "Fox" });
    const forward = regionChannels([kept(a), kept(b), kept(c)], region());
    const reversed = regionChannels([kept(c), kept(b), kept(a)], region());
    expect(reversed).toEqual(forward);
    expect(forward.map((ch) => ch.number)).toEqual([2000, 2001, 2002]);
  });

  it("returns integer numbers", () => {
    const channels = regionChannels([kept(wcbs)], region({ numberStart: 2100 }));
    for (const ch of channels) expect(Number.isInteger(ch.number)).toBe(true);
  });
});

describe("findNumberOverlaps", () => {
  it("returns nothing for disjoint blocks", () => {
    const out = findNumberOverlaps(
      [
        { id: "a", start: 2000, count: 100 },
        { id: "b", start: 2100, count: 100 },
      ],
      [],
    );
    expect(out).toEqual([]);
  });

  it("reports one issue with the intersection for an overlapping pair", () => {
    const out = findNumberOverlaps(
      [
        { id: "b", start: 2050, count: 100 },
        { id: "a", start: 2000, count: 100 },
      ],
      [],
    );
    expect(out).toEqual([{ a: "a", b: "b", from: 2050, to: 2099 }]);
  });

  it("reports a block containing base numbers with their min and max", () => {
    const out = findNumberOverlaps(
      [{ id: "nyc", start: 2000, count: 100 }],
      [2010, 2050, 2200],
    );
    expect(out).toEqual([{ a: "nyc", b: "base", from: 2010, to: 2050 }]);
  });

  it("skips blocks with a non-positive count", () => {
    const out = findNumberOverlaps(
      [
        { id: "empty", start: 2000, count: 0 },
        { id: "live", start: 2000, count: 100 },
      ],
      [2005],
    );
    expect(out).toEqual([{ a: "live", b: "base", from: 2005, to: 2005 }]);
  });
});

describe("newRegion", () => {
  it("builds the category with an en dash and the id from the DMA name", () => {
    const r = newRegion("10001", {
      existing: [],
      baseNumbers: [],
      dmaName: "New York-Newark (NJ)",
    });
    expect(r.category).toBe("Local – New York");
    expect(r.id).toBe("new-york-newark-nj");
    expect(r.category).toContain("–");
  });

  it("keeps the id unique among existing regions", () => {
    const first = newRegion("10001", { existing: [], baseNumbers: [], dmaName: "New York-Newark" });
    const second = newRegion("10002", {
      existing: [first],
      baseNumbers: [],
      dmaName: "New York-Newark",
    });
    expect(second.id).toBe("new-york-newark-2");
  });

  it("skips a block used by a base number and by an existing region", () => {
    const existing = [region({ id: "other", numberStart: 2100 })];
    const r = newRegion("10001", {
      existing,
      baseNumbers: [2050],
      dmaName: "New York-Newark",
    });
    expect(r.numberStart).toBe(2200);
  });

  it("keeps a leading-zero zip as a string", () => {
    const r = newRegion("07036", { existing: [], baseNumbers: [], dmaName: "New York-Newark" });
    expect(r.zip).toBe("07036");
    expect(typeof r.zip).toBe("string");
  });

  it("uses the zip for id and category when the DMA name is null", () => {
    const r = newRegion("07036", { existing: [], baseNumbers: [], dmaName: null });
    expect(r.id).toBe("zip-07036");
    expect(r.category).toBe("Local – 07036");
  });

  it("applies the card defaults and omits dmaOverride", () => {
    const r = newRegion("10001", { existing: [], baseNumbers: [], dmaName: "New York" });
    expect(r).toEqual({
      id: "new-york",
      zip: "10001",
      category: "Local – New York",
      numberStart: 2000,
      rules: [],
      preferNetwork: {},
      dedupeByNetwork: true,
      includeSubchannels: [],
      excludeStations: [],
      showLowPower: false,
    });
    expect(r).not.toHaveProperty("dmaOverride");
  });
});

describe("LB-58: deterministic tie-breaks and fallbacks", () => {
  const names = (rows: StationRow[]) => regionChannels(rows, region()).map((c) => c.name);

  it("orders stations sharing a callsign by display, in either input order", () => {
    const a = station({ callsign: "WXYZ", display: "WXYZ-CD" });
    const b = station({ callsign: "WXYZ", display: "WXYZ-TV" });
    expect(names([kept(b), kept(a)])).toEqual(["WXYZ-CD", "WXYZ-TV"]);
    expect(names([kept(a), kept(b)])).toEqual(["WXYZ-CD", "WXYZ-TV"]);
  });

  it("breaks a callsign and display tie by network, null first", () => {
    const none = station({ callsign: "WXYZ" });
    const abc = station({ callsign: "WXYZ", network: "ABC" });
    expect(names([kept(abc), kept(none)])).toEqual(["WXYZ", "WXYZ (ABC)"]);
    expect(names([kept(none), kept(abc)])).toEqual(["WXYZ", "WXYZ (ABC)"]);
  });

  it("breaks a full tie by primary feed key, no primary first", () => {
    const sub = feed({ channelId: "Sub.us", name: "Sub", key: "WXYZ/Sub.us" });
    const bare = station({ callsign: "WXYZ", subchannels: [sub] });
    const withPrimary = station({
      callsign: "WXYZ",
      primary: feed({ channelId: "WXYZ.us", name: "WXYZ", key: "WXYZ/WXYZ.us" }),
    });
    const r = region({ includeSubchannels: ["WXYZ/Sub.us"] });
    const order = (rows: StationRow[]) => regionChannels(rows, r).map((c) => `${c.number} ${c.name}`);
    const expected = ["2000 WXYZ", "2001 WXYZ Sub", "2002 WXYZ"];
    expect(order([kept(withPrimary), kept(bare)])).toEqual(expected);
    expect(order([kept(bare), kept(withPrimary)])).toEqual(expected);
  });

  it("findNumberOverlaps: same-id blocks and several base numbers give a stable order", () => {
    const blocks = [
      { id: "x", start: 2100, count: 50 },
      { id: "x", start: 2000, count: 200 },
      { id: "w", start: 2150, count: 10 },
    ];
    const expected = [
      { a: "w", b: "x", from: 2150, to: 2159 },
      { a: "x", b: "base", from: 2001, to: 2120 },
      { a: "x", b: "base", from: 2120, to: 2120 },
      { a: "x", b: "x", from: 2100, to: 2149 },
    ];
    expect(findNumberOverlaps(blocks, [2120, 2005, 2001])).toEqual(expected);
    expect(findNumberOverlaps([...blocks].reverse(), [2001, 2120, 2005])).toEqual(expected);
  });

  it("findNumberOverlaps: same id and start fall back to the end of the block", () => {
    const blocks = [
      { id: "x", start: 2000, count: 100 },
      { id: "x", start: 2000, count: 50 },
    ];
    const expected = [
      { a: "x", b: "base", from: 2010, to: 2010 },
      { a: "x", b: "base", from: 2010, to: 2010 },
      { a: "x", b: "x", from: 2000, to: 2049 },
    ];
    expect(findNumberOverlaps(blocks, [2010])).toEqual(expected);
    expect(findNumberOverlaps([...blocks].reverse(), [2010])).toEqual(expected);
  });

  it("newRegion falls back to the zip id when the DMA name has no letters or digits", () => {
    const r = newRegion("10001", { existing: [], baseNumbers: [], dmaName: "—" });
    expect(r.id).toBe("zip-10001");
    // Only the id is slugged; the category keeps the DMA's short name as given.
    expect(r.category).toBe("Local – —");
  });

  it("newRegion skips a taken -2 suffix", () => {
    const existing = [region({ id: "denver" }), region({ id: "denver-2", numberStart: 2100 })];
    const r = newRegion("80205", { existing, baseNumbers: [], dmaName: "Denver" });
    expect(r.id).toBe("denver-3");
  });
});

describe("nameSubchannels", () => {
  const antennaTv: IptvChannel = {
    id: "AntennaTV.us",
    name: "Antenna TV",
    alt_names: [],
    network: "Antenna TV",
    owners: [],
    country: "US",
    categories: [],
  };
  const wpix = station({
    callsign: "WPIX",
    display: "WPIX",
    network: "CW",
    primary: feed({ channelId: "WPIX.us", name: "WPIX" }),
    subchannels: [feed({ channelId: "AntennaTV.us", name: "WPIX" })],
  });

  it("gives a callsign-shaped subchannel feed its iptv-org channel name", () => {
    const [st] = nameSubchannels([wpix], [antennaTv]);
    expect(st!.subchannels[0]!.name).toBe("Antenna TV");
    const channels = regionChannels(
      [kept(st!)],
      region({ includeSubchannels: ["WXXX/AntennaTV.us"] }),
    );
    expect(channels.map((c) => c.name)).toEqual(["WPIX (CW)", "WPIX Antenna TV"]);
  });

  it("keeps a descriptive subchannel feed name", () => {
    const st = station({
      callsign: "WPIX",
      subchannels: [feed({ channelId: "AntennaTV.us", name: "Antenna TV HD" })],
    });
    const [out] = nameSubchannels([st], [antennaTv]);
    expect(out!.subchannels[0]!.name).toBe("Antenna TV HD");
  });

  it("keeps a subchannel whose channel id is unknown", () => {
    const st = station({
      callsign: "WPIX",
      subchannels: [feed({ channelId: "Missing.us", name: "WPIX" })],
    });
    const [out] = nameSubchannels([st], [antennaTv]);
    expect(out!.subchannels[0]!.name).toBe("WPIX");
  });

  it("leaves the primary feed untouched", () => {
    const st = station({
      callsign: "WPIX",
      primary: feed({ channelId: "AntennaTV.us", name: "WPIX" }),
      subchannels: [feed({ channelId: "AntennaTV.us", name: "WPIX" })],
    });
    const [out] = nameSubchannels([st], [antennaTv]);
    expect(out!.primary).toEqual(st.primary);
    expect(out!.subchannels[0]!.name).toBe("Antenna TV");
  });
});
