import type { Corrections, IptvChannel } from "../types.ts";
import { isLowPowerCallsign } from "./callsign.ts";
import type { Feed, RawStation, Station } from "./types.ts";

export const MAJOR_NETWORKS: readonly string[] = [
  "ABC",
  "CBS",
  "NBC",
  "FOX",
  "PBS",
  "The CW",
  "CW",
  "MyNetworkTV",
  "MNT",
  "ION",
  "ION TV",
  "Telemundo",
  "Univision",
  "UniMás",
  "Estrella TV",
  "Azteca América",
  "LATV",
  "TeleMundo Puerto Rico",
];

const CORRECTION_PREFIX = "correction:";

const fold = (s: string): string => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

const MAJOR_FOLDED: ReadonlySet<string> = new Set(MAJOR_NETWORKS.map(fold));

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function sortFeeds(feeds: Feed[]): Feed[] {
  return [...feeds].sort((a, b) => cmp(a.channelId, b.channelId) || cmp(a.feedId, b.feedId));
}

export function applyCorrections(
  stations: RawStation[],
  c: Corrections,
  dma: number,
  cityCodes: string[],
): RawStation[] {
  const out: RawStation[] = stations.map((s) => {
    const corr = c.stations[s.callsign];
    let feeds = s.feeds.map((f) => ({ ...f, altNames: [...f.altNames], languages: [...f.languages] }));
    if (corr?.dropFeeds?.length) {
      const drop = new Set(corr.dropFeeds);
      feeds = feeds.filter((f) => !drop.has(f.channelId));
    }
    for (const add of corr?.addFeeds ?? []) {
      const key = `${s.callsign}/${add.channel}`;
      if (feeds.some((f) => f.key === key)) continue;
      feeds.push({
        key,
        channelId: add.channel,
        feedId: s.callsign,
        name: add.name ?? s.display,
        altNames: [],
        languages: [],
        isMain: false,
        cityCode: s.cityCode,
      });
    }
    return { ...s, feeds: sortFeeds(feeds) };
  });

  const have = new Set(out.map((s) => s.callsign));
  for (const callsign of Object.keys(c.stations).sort()) {
    const add = c.stations[callsign]?.add;
    if (!add || have.has(callsign)) continue;
    if (!(add.dma === dma || cityCodes.includes(add.cityCode))) continue;
    const channelId = `${CORRECTION_PREFIX}${add.network}`;
    out.push({
      callsign,
      display: add.display,
      cityCode: add.cityCode,
      origin: "correction",
      feeds: [
        {
          key: `${callsign}/${channelId}`,
          channelId,
          feedId: callsign,
          name: add.display,
          altNames: [],
          languages: [...add.languages],
          isMain: false,
          cityCode: add.cityCode,
        },
      ],
    });
    have.add(callsign);
  }

  return out.sort((a, b) => cmp(a.callsign, b.callsign));
}

export function pickPrimary(
  stations: RawStation[],
  c: Corrections,
  channels: IptvChannel[],
  dma: number,
): Station[] {
  const byId = new Map<string, IptvChannel>();
  const byName = new Map<string, IptvChannel>();
  for (const ch of [...channels].sort((a, b) => cmp(a.id, b.id))) {
    if (!byId.has(ch.id)) byId.set(ch.id, ch);
    const k = fold(ch.name);
    if (!byName.has(k)) byName.set(k, ch);
  }

  // Resolve a (possibly synthetic) channel id to its iptv-org channel and display name.
  const lookup = (channelId: string): { channel: IptvChannel | null; name: string | null } => {
    if (channelId.startsWith(CORRECTION_PREFIX)) {
      const n = channelId.slice(CORRECTION_PREFIX.length);
      const channel = byName.get(fold(n)) ?? null;
      return { channel, name: channel?.name ?? n };
    }
    const channel = byId.get(channelId) ?? null;
    return { channel, name: channel?.name ?? null };
  };

  return [...stations]
    .sort((a, b) => cmp(a.callsign, b.callsign))
    .map((s): Station => {
      const corr = c.stations[s.callsign];
      const feeds = sortFeeds(s.feeds);
      let primary: Feed | null = null;

      if (corr && "primaryChannel" in corr && corr.primaryChannel === null) {
        primary = null;
      } else {
        if (typeof corr?.primaryChannel === "string") {
          primary = feeds.find((f) => f.channelId === corr.primaryChannel) ?? null;
        }
        if (!primary) {
          const flagged = (corr?.addFeeds ?? []).filter((a) => a.primary).map((a) => a.channel);
          for (const id of flagged) {
            primary = feeds.find((f) => f.channelId === id) ?? null;
            if (primary) break;
          }
        }
        if (!primary) {
          primary =
            feeds.find((f) => {
              const n = lookup(f.channelId).name;
              return n !== null && MAJOR_FOLDED.has(fold(n));
            }) ?? null;
        }
        if (!primary) primary = feeds.find((f) => f.isMain) ?? null;
      }

      // Map a synthetic correction feed onto the real iptv-org channel when it resolves.
      if (primary?.channelId.startsWith(CORRECTION_PREFIX)) {
        const real = lookup(primary.channelId).channel;
        if (real) {
          const old = primary;
          primary = { ...old, channelId: real.id, key: `${s.callsign}/${real.id}` };
          feeds[feeds.indexOf(old)] = primary;
        }
      }

      const info = primary ? lookup(primary.channelId) : { channel: null, name: null };
      return {
        callsign: s.callsign,
        display: s.display,
        dma,
        cityCode: s.cityCode,
        network: corr?.network ?? info.name ?? null,
        languages: corr?.languages ?? primary?.languages ?? [],
        categories: info.channel?.categories ?? [],
        primary,
        subchannels: feeds.filter((f) => f !== primary),
        lowPower: isLowPowerCallsign(s.display),
        origin: s.origin,
      };
    });
}
