import type { Region } from "../types.ts";
import { groupFeeds } from "./callsign.ts";
import { nameSubchannels, regionChannels } from "./channels.ts";
import { applyCorrections, pickPrimary } from "./correct.ts";
import { filterStations } from "./filter.ts";
import type { RegionData, RegionResult } from "./types.ts";

const ZIP_RE = /^\d{5}$/;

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
