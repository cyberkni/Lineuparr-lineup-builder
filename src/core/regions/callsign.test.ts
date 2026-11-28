import { describe, expect, it } from "vitest";
import dmasRaw from "../../../tests/fixtures/markets/dmas.json?raw";
import feedsRaw from "../../../tests/fixtures/iptv/feeds.json?raw";
import type { IptvFeed } from "../types.ts";
import { groupFeeds, isLowPowerCallsign, normalizeCallsign } from "./callsign.ts";

const feeds = JSON.parse(feedsRaw) as IptvFeed[];
const nyc = (JSON.parse(dmasRaw) as Record<string, { cities: string[] }>)["501"]!.cities;

describe("normalizeCallsign", () => {
  const table: [string, string, string | null][] = [
    ["WCBS-TV", "WCBSTV", "WCBS"],
    ["KDEN-LD", "KDENLD", "KDEN"],
    ["WNYW", "WNYW", "WNYW"],
    ["WNET", "WNET", "WNET"],
    ["Some Name", "WCBSTV", "WCBS"],
    ["Some Name", "KGODT", "KGO"],
    ["KCTV", "KCTV", "KCTV"],
    ["WTVJ", "WTVJ", "WTVJ"],
    ["K14AB-D", "K14ABD", "K14AB"],
    ["PBS Kids", "WNETDT2", null],
    ["wcbs-tv", "x", "WCBS"],
    ["  wnyw ", "x", "WNYW"],
    ["Foo", "wcbstv", "WCBS"],
    ["Foo", "KCTV", "KCTV"],
    ["Foo", "ABCDT", null],
  ];
  for (const [name, id, want] of table) {
    it(`${JSON.stringify(name)} + ${id} -> ${want}`, () => {
      expect(normalizeCallsign(name, id)).toBe(want);
    });
  }
});

describe("isLowPowerCallsign", () => {
  it.each([
    ["KDEN-LD", true],
    ["WNYZ-LD", true],
    ["K14AB", true],
    ["W22CD-D", true],
    ["WCBS-TV", false],
    ["WXTV-DT", false],
    ["WNET", false],
  ])("%s -> %s", (d, want) => {
    expect(isLowPowerCallsign(d)).toBe(want);
  });
});

describe("groupFeeds on fixtures (NYC)", () => {
  const stations = groupFeeds(feeds, nyc);
  const by = (c: string) => stations.find((s) => s.callsign === c);

  it("includes the expected full-power stations", () => {
    for (const c of [
      "WCBS",
      "WABC",
      "WNYW",
      "WPIX",
      "WNBC",
      "WNET",
      "WNJB",
      "WWOR",
      "WNJU",
      "WXTV",
    ]) {
      expect(by(c), c).toBeDefined();
    }
  });

  it("WXTV comes from WXTV-DT feeds under ct/USPAT", () => {
    const s = by("WXTV")!;
    expect(s.display).toBe("WXTV-DT");
    expect(s.cityCode).toBe("USPAT");
    expect(s.origin).toBe("iptv-org");
    expect(s.feeds.every((f) => f.feedId === "WXTVDT")).toBe(true);
  });

  it("WCBS has its four channel feeds, sorted, with keys", () => {
    const s = by("WCBS")!;
    expect(s.display).toBe("WCBS-TV");
    expect(s.feeds.map((f) => f.channelId)).toEqual([
      "365BLK.us",
      "CBS.us",
      "Create.us",
      "Dabl.us",
    ]);
    expect(s.feeds.map((f) => f.key)).toEqual([
      "WCBS/365BLK.us",
      "WCBS/CBS.us",
      "WCBS/Create.us",
      "WCBS/Dabl.us",
    ]);
    expect(s.cityCode).toBe("USNYC");
  });

  it("output is sorted by callsign", () => {
    const names = stations.map((s) => s.callsign);
    expect(names).toEqual([...names].sort());
  });

  it("excludes feeds tagged only with s/ areas", () => {
    const feed: IptvFeed = {
      channel: "X.us",
      id: "WZZZ",
      name: "WZZZ",
      alt_names: [],
      is_main: false,
      broadcast_area: ["s/US-NY"],
      timezones: [],
      languages: ["eng"],
      format: null,
    };
    expect(groupFeeds([feed], ["USNYC"])).toEqual([]);
    expect(
      groupFeeds([{ ...feed, broadcast_area: ["s/US-NY", "ct/USNYC"] }], ["USNYC"]),
    ).toHaveLength(1);
  });

  it("picks the smallest matching city code and collapses duplicate keys", () => {
    const base: IptvFeed = {
      channel: "A.us",
      id: "WAAA",
      name: "WAAA-TV",
      alt_names: [],
      is_main: false,
      broadcast_area: ["ct/USNYC", "ct/USEWR", "ct/USOTHER"],
      timezones: [],
      languages: ["eng"],
      format: null,
    };
    const s = groupFeeds([base, { ...base, name: "WAAA" }], ["USNYC", "USEWR"]);
    expect(s).toHaveLength(1);
    expect(s[0]!.feeds).toHaveLength(1);
    expect(s[0]!.feeds[0]!.cityCode).toBe("USEWR");
    expect(s[0]!.cityCode).toBe("USEWR");
    expect(s[0]!.display).toBe("WAAA-TV");
  });

  it("is deterministic under input shuffles (20 seeded)", () => {
    const want = groupFeeds(feeds, nyc);
    let seed = 12345;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    for (let i = 0; i < 20; i++) {
      const a = [...feeds];
      for (let j = a.length - 1; j > 0; j--) {
        const k = Math.floor(rnd() * (j + 1));
        [a[j], a[k]] = [a[k]!, a[j]!];
      }
      expect(groupFeeds(a, [...nyc].reverse())).toEqual(want);
    }
  });
});
