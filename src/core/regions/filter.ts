import type { Region, Rule } from "../types.ts";
import type { Station, StationRow } from "./types.ts";

/** Pipeline steps 7-10; every station gets a row. */
export function filterStations(_stations: Station[], _region: Region): StationRow[] {
  throw new Error("not implemented: filterStations");
}

export function expandPresets(_name: "no-spanish"): Rule[] {
  throw new Error("not implemented: expandPresets");
}
