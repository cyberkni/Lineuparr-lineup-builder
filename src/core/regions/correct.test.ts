import { describe, expect, it, vi } from "vitest";
import type { Corrections, IptvChannel } from "../types.ts";
import { MAJOR_NETWORKS, applyCorrections, pickPrimary } from "./correct.ts";
import type { Feed, RawStation } from "./types.ts";

vi.mock("./callsign", () => ({
  isLowPowerCallsign: (display: string) => /-(LD|CD)$/i.test(display) || /^[KW]\d{2}[A-Z]{2}/i.test(display),
}));

const feed = (cs: string, channelId: string, over: Partial<Feed> = {}): Feed => ({
  key: `${cs}/${channelId}`,
  channelId,
  feedId: cs,
  name: `${cs}-DT`,
  altNames: [],
  languages: ["eng"],
  isMain: false,
  cityCode: "ct/USNYC",
  ...over,
});

const station = (cs: string, feeds: Feed[], over: Partial<RawStation> = {}): RawStation => ({
  callsign: cs,
  display: `${cs}-TV`,
  cityCode: "ct/USNYC",
  feeds,
  origin: "iptv-org",
  ...over,
});

const ch = (id: string, name: string, categories: string[] = []): IptvChannel => ({
  id,
  name,
  alt_names: [],
  network: null,
  owners: [],
  country: "US",
  categories,
});

const channels: IptvChannel[] = [
  ch("ABC.us", "ABC", ["general"]),
  ch("NBC.us", "NBC", ["general"]),
  ch("CBS.us", "CBS", ["news"]),
  ch("Telemundo.us", "Telemundo"),
  ch("Univision.us", "Univision", ["general"]),
  ch("UniMas.us", "UniMas"),
  ch("MNT.us", "MNT"),
  ch("TheCW.us", "The CW"),
  ch("365BLK.us", "365BLK"),
  ch("AntennaTV.us", "Antenna TV"),
  ch("GreatEntertainmentTelevision.us", "Great Entertainment Television"),
  ch("RewindTV.us", "Rewind TV"),
  ch("TrueCrimeNetwork.us", "True Crime Network"),
];

function one<T>(a: T[]): T {
  const x = a[0];
  if (x === undefined) throw new Error("expected one element");
  return x;
}
function two<T>(a: T[]): [T, T] {
  const [x, y] = a;
  if (x === undefined || y === undefined) throw new Error("expected two elements");
  return [x, y];
}

const empty: Corrections = { cityDma: {}, stations: {} };
const codes = ["ct/USNYC"];

describe("MAJOR_NETWORKS", () => {
  it("lists the iptv-org names", () => {
    expect(MAJOR_NETWORKS).toContain("MNT");
    expect(MAJOR_NETWORKS).toContain("The CW");
    expect(MAJOR_NETWORKS).toContain("ION TV");
  });
});

describe("applyCorrections", () => {
  it("drops feeds and does not mutate the input", () => {
    const input = [station("WPIX", [feed("WPIX", "ABC.us"), feed("WPIX", "AntennaTV.us")])];
    const snapshot = structuredClone(input);
    const out = applyCorrections(input, { cityDma: {}, stations: { WPIX: { dropFeeds: ["ABC.us"] } } }, 501, codes);
    expect(out[0]?.feeds.map((f) => f.channelId)).toEqual(["AntennaTV.us"]);
    expect(input).toEqual(snapshot);
  });

  it("adds feeds with the station's city code, skipping existing keys", () => {
    const input = [station("WNBC", [feed("WNBC", "NBC.us")])];
    const c: Corrections = {
      cityDma: {},
      stations: {
        WNBC: { addFeeds: [{ channel: "NBC.us" }, { channel: "Univision.us", name: "Custom" }] },
      },
    };
    const out = applyCorrections(input, c, 501, codes);
    expect(out[0]?.feeds.map((f) => f.key)).toEqual(["WNBC/NBC.us", "WNBC/Univision.us"]);
    expect(out[0]?.feeds[1]).toMatchObject({
      feedId: "WNBC",
      name: "Custom",
      altNames: [],
      languages: [],
      isMain: false,
      cityCode: "ct/USNYC",
    });
  });

  const addC: Corrections = {
    cityDma: {},
    stations: {
      WZZZ: { add: { dma: 501, cityCode: "ct/USZZZ", network: "Univision", display: "WZZZ-DT", languages: ["spa"] } },
    },
  };

  it("adds a station only for a matching dma or city code", () => {
    const byDma = applyCorrections([], addC, 501, []);
    expect(byDma).toHaveLength(1);
    expect(byDma[0]).toMatchObject({ callsign: "WZZZ", origin: "correction", cityCode: "ct/USZZZ" });
    expect(byDma[0]?.feeds[0]).toMatchObject({ channelId: "correction:Univision", languages: ["spa"] });
    expect(applyCorrections([], addC, 751, ["ct/USZZZ"])).toHaveLength(1);
    expect(applyCorrections([], addC, 751, codes)).toHaveLength(0);
  });

  it("add for an existing callsign is a no-op", () => {
    const input = [station("WZZZ", [feed("WZZZ", "CBS.us")])];
    const out = applyCorrections(input, addC, 501, codes);
    expect(out).toEqual(input);
  });

  it("sorts stations by callsign and feeds by channel id", () => {
    const input = [
      station("WNBC", [feed("WNBC", "NBC.us"), feed("WNBC", "AntennaTV.us")]),
      station("WABC", [feed("WABC", "ABC.us")]),
    ];
    const out = applyCorrections(input, addC, 501, codes);
    expect(out.map((s) => s.callsign)).toEqual(["WABC", "WNBC", "WZZZ"]);
    expect(out[1]?.feeds.map((f) => f.channelId)).toEqual(["AntennaTV.us", "NBC.us"]);
  });
});

describe("pickPrimary", () => {
  it("WPIX: drop ABC, network CW, primaryChannel null", () => {
    const c: Corrections = {
      cityDma: {},
      stations: { WPIX: { dropFeeds: ["ABC.us"], network: "CW", primaryChannel: null } },
    };
    const raw = [station("WPIX", [feed("WPIX", "ABC.us"), feed("WPIX", "AntennaTV.us"), feed("WPIX", "TheCW.us")])];
    const s = one(pickPrimary(applyCorrections(raw, c, 501, codes), c, channels, 501));
    expect(s.primary).toBeNull();
    expect(s.network).toBe("CW");
    expect(s.subchannels.map((f) => f.channelId)).toEqual(["AntennaTV.us", "TheCW.us"]);
    expect(s.dma).toBe(501);
  });

  it("WNBC: addFeeds primary NBC, drop Telemundo", () => {
    const c: Corrections = {
      cityDma: {},
      stations: { WNBC: { addFeeds: [{ channel: "NBC.us", primary: true }], dropFeeds: ["Telemundo.us"] } },
    };
    const raw = [station("WNBC", [feed("WNBC", "Telemundo.us"), feed("WNBC", "AntennaTV.us")])];
    const s = one(pickPrimary(applyCorrections(raw, c, 501, codes), c, channels, 501));
    expect(s.primary?.channelId).toBe("NBC.us");
    expect(s.network).toBe("NBC");
    expect(s.categories).toEqual(["general"]);
    expect(s.subchannels.map((f) => f.channelId)).toEqual(["AntennaTV.us"]);
  });

  it("WNJU: languages override", () => {
    const c: Corrections = { cityDma: {}, stations: { WNJU: { languages: ["spa"] } } };
    const raw = [station("WNJU", [feed("WNJU", "Telemundo.us")])];
    const s = one(pickPrimary(raw, c, channels, 501));
    expect(s.network).toBe("Telemundo");
    expect(s.languages).toEqual(["spa"]);
  });

  it("primaryChannel string selects that feed", () => {
    const c: Corrections = { cityDma: {}, stations: { WAAA: { primaryChannel: "AntennaTV.us" } } };
    const raw = [station("WAAA", [feed("WAAA", "CBS.us"), feed("WAAA", "AntennaTV.us")])];
    const s = one(pickPrimary(raw, c, channels, 501));
    expect(s.primary?.channelId).toBe("AntennaTV.us");
    expect(s.network).toBe("Antenna TV");
  });

  const wxtvFeeds = () =>
    ["GreatEntertainmentTelevision.us", "RewindTV.us", "TrueCrimeNetwork.us", "UniMas.us"].map((id) =>
      feed("WXTV", id),
    );

  it("WXTV without correction: UniMas via fold", () => {
    const s = one(pickPrimary([station("WXTV", wxtvFeeds())], empty, channels, 501));
    expect(s.primary?.channelId).toBe("UniMas.us");
    expect(s.network).toBe("UniMas");
  });

  it("WXTV with Univision correction", () => {
    const c: Corrections = {
      cityDma: {},
      stations: {
        WXTV: { network: "Univision", languages: ["spa"], addFeeds: [{ channel: "Univision.us", primary: true }] },
      },
    };
    const s = one(pickPrimary(applyCorrections([station("WXTV", wxtvFeeds())], c, 501, codes), c, channels, 501));
    expect(s.primary?.channelId).toBe("Univision.us");
    expect(s.network).toBe("Univision");
    expect(s.languages).toEqual(["spa"]);
    expect(s.subchannels).toHaveLength(4);
  });

  it("WWOR with MNT feed", () => {
    const raw = [station("WWOR", [feed("WWOR", "AntennaTV.us"), feed("WWOR", "MNT.us")])];
    const s = one(pickPrimary(raw, empty, channels, 501));
    expect(s.primary?.channelId).toBe("MNT.us");
    expect(s.network).toBe("MNT");
  });

  it("major network beats an isMain 365BLK that sorts first", () => {
    const raw = [station("WAAA", [feed("WAAA", "365BLK.us", { isMain: true }), feed("WAAA", "CBS.us")])];
    const s = one(pickPrimary(raw, empty, channels, 501));
    expect(s.primary?.channelId).toBe("CBS.us");
    expect(s.categories).toEqual(["news"]);
  });

  it("falls back to isMain, then to no primary", () => {
    const main = station("WAAA", [feed("WAAA", "AntennaTV.us"), feed("WAAA", "365BLK.us", { isMain: true })]);
    const none = station("WBBB", [feed("WBBB", "AntennaTV.us")]);
    const [a, b] = two(pickPrimary([main, none], empty, channels, 501));
    expect(a.primary?.channelId).toBe("365BLK.us");
    expect(b.primary).toBeNull();
    expect(b.network).toBeNull();
    expect(b.languages).toEqual([]);
    expect(b.categories).toEqual([]);
    expect(b.subchannels).toHaveLength(1);
  });

  it("maps a correction-added station onto the iptv-org channel and sets lowPower", () => {
    const c: Corrections = {
      cityDma: {},
      stations: {
        WZZZ: {
          add: { dma: 501, cityCode: "ct/USZZZ", network: "univision", display: "WZZZ-LD", languages: ["spa"] },
        },
      },
    };
    const s = one(pickPrimary(applyCorrections([], c, 501, codes), c, channels, 501));
    expect(s.primary).toMatchObject({ channelId: "Univision.us", key: "WZZZ/Univision.us" });
    expect(s.network).toBe("Univision");
    expect(s.languages).toEqual(["spa"]);
    expect(s.lowPower).toBe(true);
    expect(s.origin).toBe("correction");
  });

  it("keeps the correction network name when no iptv-org channel matches", () => {
    const c: Corrections = {
      cityDma: {},
      stations: {
        WZZZ: {
          add: { dma: 501, cityCode: "ct/USZZZ", network: "Estrella TV", display: "WZZZ-DT", languages: ["spa"] },
        },
      },
    };
    const s = one(pickPrimary(applyCorrections([], c, 501, codes), c, channels, 501));
    expect(s.primary?.channelId).toBe("correction:Estrella TV");
    expect(s.network).toBe("Estrella TV");
  });

  it("is independent of input order", () => {
    const raw = [
      station("WBBB", [feed("WBBB", "CBS.us"), feed("WBBB", "NBC.us")]),
      station("WAAA", [feed("WAAA", "NBC.us"), feed("WAAA", "ABC.us")]),
    ];
    const a = pickPrimary(raw, empty, channels, 501);
    const b = pickPrimary(
      [...raw].reverse().map((s) => ({ ...s, feeds: [...s.feeds].reverse() })),
      empty,
      [...channels].reverse(),
      501,
    );
    expect(b).toEqual(a);
    expect(a[0]?.primary?.channelId).toBe("ABC.us");
  });
});

describe("LB-58: pickPrimary tie-breaks and fallbacks", () => {
  const empty: Corrections = { cityDma: {}, stations: {} };

  it("orders feeds sharing a channel id by feed id, in either input order", () => {
    const a = feed("WAAA", "AntennaTV.us", { feedId: "a", isMain: true, key: "WAAA/a" });
    const b = feed("WAAA", "AntennaTV.us", { feedId: "b", isMain: true, key: "WAAA/b" });
    for (const feeds of [
      [b, a],
      [a, b],
    ]) {
      const s = one(pickPrimary([station("WAAA", feeds)], empty, channels, 501));
      expect(s.primary?.feedId).toBe("a");
      expect(s.subchannels.map((f) => f.feedId)).toEqual(["b"]);
    }
  });

  it("first channel wins on a duplicate id, and the lowest id wins on a folded-name clash", () => {
    const list = [
      ch("CBS2.us", "Cbs "),
      ch("CBS.us", "CBS", ["news"]),
      ch("CBS.us", "CBS Duplicate", ["other"]),
    ];
    const raw = [station("WAAA", [feed("WAAA", "correction:cbs")])];
    const s = one(pickPrimary(raw, empty, list, 501));
    expect(s.primary?.channelId).toBe("CBS.us");
    expect(s.primary?.key).toBe("WAAA/CBS.us");
    expect(s.network).toBe("CBS");
    expect(s.categories).toEqual(["news"]);
  });

  it("an isMain feed with an unknown channel id has no network or categories", () => {
    const raw = [station("WAAA", [feed("WAAA", "Unknown.us", { isMain: true })])];
    const s = one(pickPrimary(raw, empty, channels, 501));
    expect(s.primary?.channelId).toBe("Unknown.us");
    expect(s.network).toBeNull();
    expect(s.categories).toEqual([]);
  });

  it("a primaryChannel the station lacks falls through to the major-network pick", () => {
    const c: Corrections = { cityDma: {}, stations: { WAAA: { primaryChannel: "Missing.us" } } };
    const raw = [station("WAAA", [feed("WAAA", "AntennaTV.us"), feed("WAAA", "ABC.us")])];
    const s = one(pickPrimary(raw, c, channels, 501));
    expect(s.primary?.channelId).toBe("ABC.us");
    expect(s.network).toBe("ABC");
  });

  it("flagged addFeeds the station lacks are skipped until one matches", () => {
    const c: Corrections = {
      cityDma: {},
      stations: {
        WAAA: {
          addFeeds: [
            { channel: "Missing.us", primary: true },
            { channel: "AntennaTV.us", primary: true },
          ],
        },
      },
    };
    const raw = [station("WAAA", [feed("WAAA", "ABC.us"), feed("WAAA", "AntennaTV.us")])];
    expect(one(pickPrimary(raw, c, channels, 501)).primary?.channelId).toBe("AntennaTV.us");
  });

  it("no flagged addFeed present falls back to the major network", () => {
    const c: Corrections = {
      cityDma: {},
      stations: { WAAA: { addFeeds: [{ channel: "Missing.us", primary: true }] } },
    };
    const raw = [station("WAAA", [feed("WAAA", "AntennaTV.us"), feed("WAAA", "NBC.us")])];
    expect(one(pickPrimary(raw, c, channels, 501)).primary?.channelId).toBe("NBC.us");
  });
});
