import type { IptvFeed } from "../types.ts";
import type { RawStation } from "./types.ts";

/** "WCBS-TV" -> "WCBS" */
export function normalizeCallsign(_feedName: string, _feedId: string): string | null {
  throw new Error("not implemented: normalizeCallsign");
}

export function isLowPowerCallsign(_display: string): boolean {
  throw new Error("not implemented: isLowPowerCallsign");
}

/** Pipeline steps 3-4, sorted by callsign. */
export function groupFeeds(_feeds: IptvFeed[], _cityCodes: string[]): RawStation[] {
  throw new Error("not implemented: groupFeeds");
}
