import type { Channel, Region } from "../types.ts";
import type { NumberOverlap, StationRow } from "./types.ts";

/** Pipeline steps 11-12. */
export function regionChannels(_rows: StationRow[], _region: Region): Channel[] {
  throw new Error("not implemented: regionChannels");
}

export function findNumberOverlaps(
  _blocks: { id: string; start: number; count: number }[],
  _baseNumbers: number[],
): NumberOverlap[] {
  throw new Error("not implemented: findNumberOverlaps");
}

export function newRegion(
  _zip: string,
  _opts: { existing: Region[]; baseNumbers: number[]; dmaName: string | null },
): Region {
  throw new Error("not implemented: newRegion");
}
