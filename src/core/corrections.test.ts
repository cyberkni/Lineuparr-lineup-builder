import { describe, expect, it } from "vitest";
import correctionsRaw from "../../public/data/corrections.json?raw";
import channelsRaw from "../../tests/fixtures/iptv/channels.json?raw";
import feedsRaw from "../../tests/fixtures/iptv/feeds.json?raw";
import sourceRaw from "../../tests/fixtures/SOURCE.json?raw";
import { CorrectionsSchema } from "./schemas.ts";

// Raw imports keep the JSON files out of the tsconfig project file list.
type FixtureFeed = { channel: string; name: string; broadcast_area: string[] };
const corrections: unknown = JSON.parse(correctionsRaw);
const parsed = CorrectionsSchema.parse(corrections);
const allFeeds = JSON.parse(feedsRaw) as FixtureFeed[];
const channelIds = new Set((JSON.parse(channelsRaw) as { id: string }[]).map((c) => c.id));
const source = JSON.parse(sourceRaw) as { cityLists: Record<string, string[]> };
const nyc = new Set((source.cityLists["501"] ?? []).map((c) => `ct/${c}`));

const callsignOf = (name: string) => name.replace(/-(TV|DT|LD|CD)$/, "");
const lowPower = (name: string) => /-(LD|CD)$/.test(name);

// callsign -> channel ids, across the whole fixture
const feedsByCallsign = new Map<string, Set<string>>();
for (const f of allFeeds) {
  const cs = callsignOf(f.name);
  if (!feedsByCallsign.has(cs)) feedsByCallsign.set(cs, new Set());
  feedsByCallsign.get(cs)?.add(f.channel);
}

const MAJOR = [
  "ABC.us",
  "CBS.us",
  "NBC.us",
  "Fox.us",
  "PBS.us",
  "TheCW.us",
  "MNT.us",
  "IONTV.us",
  "Telemundo.us",
  "Univision.us",
  "UniMas.us",
];

describe("shipped corrections.json", () => {
  it("parses with CorrectionsSchema", () => {
    expect(CorrectionsSchema.safeParse(corrections).success).toBe(true);
  });

  it("uses callsign-shaped station keys", () => {
    for (const key of Object.keys(parsed.stations)) {
      expect(key).toMatch(/^[KW][A-Z]{2,3}$/);
    }
  });

  it("ends every feed channel id in .us", () => {
    for (const s of Object.values(parsed.stations)) {
      for (const id of s.dropFeeds ?? []) expect(id).toMatch(/\.us$/);
      for (const f of s.addFeeds ?? []) expect(f.channel).toMatch(/\.us$/);
    }
  });

  it("uses 3-digit DMA codes", () => {
    for (const dma of Object.values(parsed.cityDma)) expect(String(dma)).toMatch(/^\d{3}$/);
    for (const s of Object.values(parsed.stations)) {
      if (s.add) expect(String(s.add.dma)).toMatch(/^\d{3}$/);
    }
  });

  it("drops only feeds the station really has in the fixtures", () => {
    for (const [cs, s] of Object.entries(parsed.stations)) {
      for (const id of s.dropFeeds ?? []) {
        expect(feedsByCallsign.get(cs)?.has(id), `${cs} drops ${id}`).toBe(true);
      }
    }
  });

  it("references channels that exist in the fixtures", () => {
    for (const [cs, s] of Object.entries(parsed.stations)) {
      for (const f of s.addFeeds ?? []) {
        expect(channelIds.has(f.channel), `${cs} adds ${f.channel}`).toBe(true);
      }
      if (typeof s.primaryChannel === "string") {
        expect(channelIds.has(s.primaryChannel), `${cs} primary`).toBe(true);
      }
    }
  });

  it("sets languages on every station whose primary feed is corrected", () => {
    for (const [cs, s] of Object.entries(parsed.stations)) {
      const ownIds = feedsByCallsign.get(cs) ?? new Set<string>();
      const corrected =
        (s.addFeeds ?? []).some((a) => a.primary) ||
        (typeof s.primaryChannel === "string" && !ownIds.has(s.primaryChannel));
      if (corrected) expect(s.languages?.length ?? 0, `${cs} languages`).toBeGreaterThan(0);
    }
  });

  it("never uses add for a callsign that already has feeds", () => {
    for (const [cs, s] of Object.entries(parsed.stations)) {
      if (s.add) expect(feedsByCallsign.has(cs), `${cs} already exists`).toBe(false);
    }
  });

  it("leaves no two full-power NYC stations sharing a major-network primary except PBS", () => {
    const byCs = new Map<string, Set<string>>();
    for (const f of allFeeds) {
      if (!f.broadcast_area.some((a) => nyc.has(a)) || lowPower(f.name)) continue;
      const cs = callsignOf(f.name);
      if (!byCs.has(cs)) byCs.set(cs, new Set());
      byCs.get(cs)?.add(f.channel);
    }
    const owners = new Map<string, string[]>();
    for (const [cs, set] of byCs) {
      const fix = parsed.stations[cs];
      const ids = new Set(set);
      for (const id of fix?.dropFeeds ?? []) ids.delete(id);
      for (const a of fix?.addFeeds ?? []) ids.add(a.channel);
      const explicit = fix?.addFeeds?.find((a) => a.primary)?.channel;
      const primary =
        typeof fix?.primaryChannel === "string"
          ? fix.primaryChannel
          : (explicit ?? MAJOR.find((m) => ids.has(m)));
      if (!primary || !MAJOR.includes(primary)) continue;
      owners.set(primary, [...(owners.get(primary) ?? []), cs].sort());
    }
    for (const [channel, list] of owners) {
      if (channel === "PBS.us") expect(list).toEqual(["WNET", "WNJB"]);
      else expect(list, channel).toHaveLength(1);
    }
    expect(owners.get("MNT.us")).toEqual(["WWOR"]);
    expect(owners.get("TheCW.us")).toEqual(["WPIX"]);
    expect(owners.get("Univision.us")).toEqual(["WXTV"]);
    expect(owners.get("UniMas.us")).toEqual(["WFUT"]);
    expect(owners.get("NBC.us")).toEqual(["WNBC"]);
    expect(owners.get("ABC.us")).toEqual(["WABC"]);
  });
});
