import type {
  BaseRef,
  Corrections,
  DmaInfo,
  IptvChannel,
  IptvFeed,
  Lineup,
} from "../core/types.ts";

export type BaseListing = { path: string; fileName: string; cc: string; label: string };

/** Single source of URLs. */
export const URLS = {
  githubContents:
    "https://api.github.com/repos/PiratesIRC/Dispatcharr-Lineuparr-Plugin/contents/Lineuparr",
  githubCommits: "https://api.github.com/repos/PiratesIRC/Dispatcharr-Lineuparr-Plugin/commits",
  rawBase: "https://raw.githubusercontent.com/PiratesIRC/Dispatcharr-Lineuparr-Plugin",
  iptvChannels: "https://iptv-org.github.io/api/channels.json",
  iptvFeeds: "https://iptv-org.github.io/api/feeds.json",
} as const;

/** US first, then alphabetical. */
export function listBaseLineups(_ref?: string): Promise<BaseListing[]> {
  throw new Error("not implemented: listBaseLineups");
}

export function fetchBase(_ref: BaseRef): Promise<{ lineup: Lineup; sha?: string }> {
  throw new Error("not implemented: fetchBase");
}

export function latestSha(_path: string, _ref: string): Promise<string> {
  throw new Error("not implemented: latestSha");
}

export function loadIptv(_now?: number): Promise<{
  channels: IptvChannel[];
  feeds: IptvFeed[];
  fetchedAt: number;
  fromCache: boolean;
  offline: boolean;
}> {
  throw new Error("not implemented: loadIptv");
}

export function loadStaticData(): Promise<{
  zipDma: Record<string, number>;
  dmas: Record<string, DmaInfo>;
  corrections: Corrections;
}> {
  throw new Error("not implemented: loadStaticData");
}

export function fetchRecipeUrl(_url: string): Promise<string> {
  throw new Error("not implemented: fetchRecipeUrl");
}
