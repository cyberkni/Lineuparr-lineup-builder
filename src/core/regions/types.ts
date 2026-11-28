import type { Channel, Corrections, DmaInfo, IptvChannel, IptvFeed } from "../types.ts";

export type Feed = {
  key: string; // "WPIX/AntennaTV.us"
  channelId: string;
  feedId: string;
  name: string;
  altNames: string[];
  languages: string[];
  isMain: boolean;
  cityCode: string;
};

export type RawStation = {
  callsign: string;
  display: string;
  cityCode: string;
  feeds: Feed[];
  origin: "iptv-org" | "correction";
};

export type Station = {
  callsign: string;
  display: string;
  dma: number;
  cityCode: string;
  network: string | null;
  languages: string[];
  categories: string[];
  primary: Feed | null;
  subchannels: Feed[];
  lowPower: boolean;
  origin: "iptv-org" | "correction";
};

export type ExclusionReason =
  | { by: "lowPower" }
  | { by: "rule"; ruleIndex: number }
  | { by: "dedupe"; keptCallsign: string }
  | { by: "manual" };

export type StationRow = {
  station: Station;
  status: { kind: "kept" } | { kind: "excluded"; reason: ExclusionReason };
  dedupe?: {
    network: string;
    candidates: string[];
    chosen: string;
    /** preferNetwork pick that a rule had excluded */
    preferIgnored?: string;
  };
};

export type RegionData = {
  zipDma: Record<string, number>;
  dmas: Record<string, DmaInfo>;
  feeds: IptvFeed[];
  channels: IptvChannel[];
  corrections: Corrections;
};

export type RegionResult = {
  regionId: string;
  dma: number | null;
  dmaName: string | null;
  error?: "unknown-zip";
  rows: StationRow[];
  channels: Channel[];
};

export type NumberOverlap = { a: string; b: string | "base"; from: number; to: number };
