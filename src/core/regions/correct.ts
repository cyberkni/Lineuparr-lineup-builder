import type { Corrections, IptvChannel } from "../types.ts";
import type { RawStation, Station } from "./types.ts";

export const MAJOR_NETWORKS: readonly string[] = [];

export function applyCorrections(
  _stations: RawStation[],
  _c: Corrections,
  _dma: number,
  _cityCodes: string[],
): RawStation[] {
  throw new Error("not implemented: applyCorrections");
}

export function pickPrimary(
  _stations: RawStation[],
  _c: Corrections,
  _channels: IptvChannel[],
  _dma: number,
): Station[] {
  throw new Error("not implemented: pickPrimary");
}
