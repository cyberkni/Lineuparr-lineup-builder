import type { Region } from "../types.ts";
import { groupFeeds } from "./callsign.ts";
import { regionChannels } from "./channels.ts";
import { applyCorrections, pickPrimary } from "./correct.ts";
import { filterStations } from "./filter.ts";
import type { RegionData, RegionResult, Station } from "./types.ts";

const ZIP_RE = /^\d{5}$/;
const CALLSIGN_RE = /^[KW][A-Z0-9]{2,5}(-[A-Z]{1,2})?$/i;

/**
 * iptv-org names most subchannel feeds after the parent callsign ("WPIX"), which regionChannels cannot
 * turn into a name. Give those subchannels their iptv-org channel name ("Antenna TV") so the output is
 * "WPIX Antenna TV" (README decision 13).
 */
function nameSubchannels(stations: Station[], channels: RegionData["channels"]): Station[] {
  const byId = new Map(channels.map((c) => [c.id, c.name]));
  return stations.map((st) => ({
    ...st,
    subchannels: st.subchannels.map((f) => {
      const name = byId.get(f.channelId);
      return CALLSIGN_RE.test(f.name.trim()) && name ? { ...f, name } : f;
    }),
  }));
}

/** Pipeline steps 1-12: zip to DMA, group and correct feeds, filter, name and number. Pure. */
export function resolveRegion(region: Region, data: RegionData): RegionResult {
  const zipDma = ZIP_RE.test(region.zip) ? data.zipDma[region.zip] : undefined;
  const dma = region.dmaOverride ?? zipDma;
  if (dma === undefined) {
    return { regionId: region.id, dma: null, dmaName: null, error: "unknown-zip", rows: [], channels: [] };
  }
  const info = data.dmas[String(dma)];
  const cityCodes = info?.cities ?? [];
  const raw = groupFeeds(data.feeds, cityCodes);
  const corrected = applyCorrections(raw, data.corrections, dma, cityCodes);
  const stations = nameSubchannels(
    pickPrimary(corrected, data.corrections, data.channels, dma),
    data.channels,
  );
  const rows = filterStations(stations, region);
  return {
    regionId: region.id,
    dma,
    dmaName: info?.name ?? null,
    rows,
    channels: regionChannels(rows, region),
  };
}
