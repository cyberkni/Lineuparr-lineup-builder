import type { Channel, IptvChannel, Region } from "../types.ts";
import type { Feed, NumberOverlap, Station, StationRow } from "./types.ts";

const CALLSIGN_RE = /^[KW][A-Z0-9]{2,5}(-[A-Z]{1,2})?$/i;
const BLOCK_SIZE = 100;
const FIRST_BLOCK = 2000;

const isCallsignShaped = (s: string): boolean => CALLSIGN_RE.test(s);

/** Plain code-point comparison; never locale-dependent, so output is reproducible. */
const cmp = (x: string | number, y: string | number): number => (x < y ? -1 : x > y ? 1 : 0);

const unique = (values: string[]): string[] => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    if (!seen.has(v)) {
      seen.add(v);
      out.push(v);
    }
  }
  return out;
};

/** Stations sorted by callsign; ties broken by display, network and primary key for determinism. */
function compareStations(a: Station, b: Station): number {
  return (
    cmp(a.callsign, b.callsign) ||
    cmp(a.display, b.display) ||
    cmp(a.network ?? "", b.network ?? "") ||
    cmp(a.primary?.key ?? "", b.primary?.key ?? "")
  );
}

function stationChannel(st: Station, number: number): Channel {
  const network = st.network ? st.network : null;
  const name = network ? `${st.display} (${network})` : st.display;
  const primaryAltNames = (st.primary?.altNames ?? []).filter(isCallsignShaped);
  const aliases = unique([
    st.callsign,
    st.display,
    ...primaryAltNames,
    ...(network ? [`${st.callsign} ${network}`] : []),
  ]);
  return { name, number, aliases };
}

function subchannelChannel(st: Station, feed: Feed, number: number): Channel {
  const raw = feed.name.trim();
  const sub = raw && !isCallsignShaped(raw) ? raw : feed.channelId.replace(/\.us$/i, "");
  return { name: `${st.display} ${sub}`, number, aliases: [`${st.callsign} ${sub}`] };
}

/**
 * iptv-org names most subchannel feeds after the parent callsign ("WPIX"), which regionChannels cannot
 * turn into a name. Give those subchannels their iptv-org channel name ("Antenna TV") so the output is
 * "WPIX Antenna TV" (README decision 13). Feeds with a descriptive name, or whose channel id is unknown,
 * keep their feed name. Primary feeds are never changed.
 */
export function nameSubchannels(stations: Station[], channels: IptvChannel[]): Station[] {
  const byId = new Map(channels.map((c) => [c.id, c.name]));
  return stations.map((st) => ({
    ...st,
    subchannels: st.subchannels.map((f) => {
      const name = byId.get(f.channelId);
      return isCallsignShaped(f.name.trim()) && name ? { ...f, name } : f;
    }),
  }));
}

/** Pipeline steps 11-12: kept stations become channel rows with names, aliases and numbers. */
export function regionChannels(rows: StationRow[], region: Region): Channel[] {
  const stations = rows
    .filter((r) => r.status.kind === "kept")
    .map((r) => r.station)
    .sort(compareStations);
  const wanted = new Set(region.includeSubchannels);
  const out: Channel[] = [];
  let next = region.numberStart;
  for (const st of stations) {
    out.push(stationChannel(st, next++));
    for (const feed of st.subchannels) {
      if (wanted.has(feed.key)) out.push(subchannelChannel(st, feed, next++));
    }
  }
  return out;
}

/** Number-block overlaps: pairwise block intersections, and blocks that contain a base number. */
export function findNumberOverlaps(
  blocks: { id: string; start: number; count: number }[],
  baseNumbers: number[],
): NumberOverlap[] {
  const ranges = blocks
    .filter((b) => b.count > 0)
    .map((b) => ({ id: b.id, from: b.start, to: b.start + b.count - 1 }))
    .sort((x, y) => cmp(x.id, y.id) || x.from - y.from || x.to - y.to);

  const out: NumberOverlap[] = [];
  for (let i = 0; i < ranges.length; i++) {
    const a = ranges[i]!;

    let baseMin: number | null = null;
    let baseMax: number | null = null;
    for (const n of baseNumbers) {
      if (n >= a.from && n <= a.to) {
        baseMin = baseMin === null || n < baseMin ? n : baseMin;
        baseMax = baseMax === null || n > baseMax ? n : baseMax;
      }
    }
    if (baseMin !== null && baseMax !== null) {
      out.push({ a: a.id, b: "base", from: baseMin, to: baseMax });
    }

    for (let j = i + 1; j < ranges.length; j++) {
      const b = ranges[j]!;
      const from = Math.max(a.from, b.from);
      const to = Math.min(a.to, b.to);
      if (from <= to) out.push({ a: a.id, b: b.id, from, to });
    }
  }

  return out.sort(
    (x, y) => cmp(x.a, y.a) || cmp(x.b, y.b) || x.from - y.from || x.to - y.to,
  );
}

/** Slug of a DMA name, or null when there is no usable name. */
function dmaSlug(dmaName: string | null): string | null {
  if (dmaName === null) return null;
  const slug = dmaName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug === "" ? null : slug;
}

function uniqueId(base: string, existing: Region[]): string {
  const taken = new Set(existing.map((r) => r.id));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base}-${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/** DMA name up to the first "-" or "(", trimmed. */
function shortName(dmaName: string): string {
  const cut = dmaName.search(/[-(]/);
  return (cut >= 0 ? dmaName.slice(0, cut) : dmaName).trim();
}

function pickNumberStart(existing: Region[], baseNumbers: number[]): number {
  for (let start = FIRST_BLOCK; ; start += BLOCK_SIZE) {
    const end = start + BLOCK_SIZE - 1;
    if (baseNumbers.some((n) => n >= start && n <= end)) continue;
    const overlapsRegion = existing.some(
      (r) => r.numberStart <= end && start <= r.numberStart + BLOCK_SIZE - 1,
    );
    if (!overlapsRegion) return start;
  }
}

/**
 * Creates a default region for a zip. `channelEstimate` is accepted for the LB-18 signature but does not
 * affect the number block choice, which depends only on base numbers and existing regions.
 */
export function newRegion(
  zip: string,
  opts: {
    existing: Region[];
    baseNumbers: number[];
    dmaName: string | null;
    channelEstimate?: number;
  },
): Region {
  const { existing, baseNumbers, dmaName } = opts;
  const id = uniqueId(dmaSlug(dmaName) ?? `zip-${zip}`, existing);
  const short = dmaName === null ? "" : shortName(dmaName);
  const category = `Local – ${short || zip}`;
  return {
    id,
    zip,
    category,
    numberStart: pickNumberStart(existing, baseNumbers),
    rules: [],
    preferNetwork: {},
    dedupeByNetwork: true,
    includeSubchannels: [],
    excludeStations: [],
    showLowPower: false,
  };
}
