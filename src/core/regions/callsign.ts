import type { IptvFeed } from "../types.ts";
import type { Feed, RawStation } from "./types.ts";

const CALLSIGN_RE = /^[KW]([A-Z]{2,3}|\d{2}[A-Z]{2})$/;
const HYPHEN_SUFFIX_RE = /-(TV|DT|LD|CD|D)$/;
const ID_SUFFIX_RE = /(TV|DT|LD|CD)$/;

const isShaped = (s: string): boolean => CALLSIGN_RE.test(s);

/** "WCBS-TV" -> "WCBS"; returns null when the feed cannot be tied to a callsign. */
export function normalizeCallsign(feedName: string, feedId: string): string | null {
  const name = feedName.trim().toUpperCase();
  const stripped = name.replace(HYPHEN_SUFFIX_RE, "");
  if (stripped !== name && isShaped(stripped)) return stripped;
  if (isShaped(name)) return name;
  const id = feedId.trim().toUpperCase();
  if (isShaped(id)) return id;
  if (id.length >= 5 && ID_SUFFIX_RE.test(id)) {
    const base = id.slice(0, -2);
    if (isShaped(base)) return base;
  }
  return null;
}

export function isLowPowerCallsign(display: string): boolean {
  return /-(LD|CD)$/i.test(display) || /^[KW]\d{2}[A-Z]{2}/i.test(display);
}

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Pipeline steps 3-4, sorted by callsign. */
export function groupFeeds(feeds: IptvFeed[], cityCodes: string[]): RawStation[] {
  const wanted = new Set(cityCodes);
  const byCall = new Map<string, { feeds: Feed[]; suffixed: string[] }>();

  for (const f of feeds) {
    const matching = (f.broadcast_area ?? [])
      .filter((a) => a.startsWith("ct/"))
      .map((a) => a.slice(3))
      .filter((c) => wanted.has(c))
      .sort(cmp);
    if (matching.length === 0) continue;
    const callsign = normalizeCallsign(f.name, f.id);
    if (callsign === null) continue;

    let entry = byCall.get(callsign);
    if (!entry) {
      entry = { feeds: [], suffixed: [] };
      byCall.set(callsign, entry);
    }
    entry.feeds.push({
      key: `${callsign}/${f.channel}`,
      channelId: f.channel,
      feedId: f.id,
      name: f.name,
      altNames: f.alt_names,
      languages: f.languages,
      isMain: f.is_main,
      cityCode: matching[0]!,
    });
    const trimmed = f.name.trim();
    if (/-[A-Za-z]+$/.test(trimmed)) entry.suffixed.push(trimmed);
  }

  const stations: RawStation[] = [];
  for (const [callsign, entry] of byCall) {
    // Sort on every field so the surviving duplicate does not depend on input order.
    const sorted = [...entry.feeds].sort(
      (a, b) =>
        cmp(a.channelId, b.channelId) ||
        cmp(a.feedId, b.feedId) ||
        cmp(a.cityCode, b.cityCode) ||
        cmp(a.name, b.name) ||
        cmp(JSON.stringify(a), JSON.stringify(b)),
    );
    const seen = new Set<string>();
    const unique = sorted.filter((f) => (seen.has(f.key) ? false : (seen.add(f.key), true)));
    stations.push({
      callsign,
      display: [...entry.suffixed].sort(cmp)[0] ?? callsign,
      cityCode: unique.map((f) => f.cityCode).sort(cmp)[0]!,
      feeds: unique,
      origin: "iptv-org",
    });
  }
  return stations.sort((a, b) => cmp(a.callsign, b.callsign));
}
