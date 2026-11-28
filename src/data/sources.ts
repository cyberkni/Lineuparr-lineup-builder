import type {
  BaseRef,
  Corrections,
  DmaInfo,
  IptvChannel,
  IptvFeed,
  Lineup,
} from "../core/types.ts";
import { get, set } from "idb-keyval";
import { CorrectionsSchema, DmaInfoSchema, LineupSchema } from "../core/schemas.ts";
import { z } from "zod";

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

const HOUR = 60 * 60 * 1000;
const LISTING_TTL = HOUR;
const IPTV_TTL = 24 * HOUR;

/** Absolute URL for a same-origin path; works in the browser and in Node tests. */
function appUrl(path: string): string {
  const base = (import.meta.env.BASE_URL as string | undefined) ?? "/";
  const rel = `${base.replace(/\/?$/, "/")}${path}`;
  const origin = (globalThis as { location?: { href: string } }).location?.href ?? "http://localhost/";
  return new URL(rel, origin).href;
}

async function request(url: string, what: string): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url);
  } catch {
    throw new Error(`Could not reach the network while loading ${what}.`);
  }
  if (!res.ok) {
    throw new Error(`Could not load ${what}: the server answered HTTP ${res.status}.`);
  }
  return res;
}

async function getJson(url: string, what: string): Promise<unknown> {
  const res = await request(url, what);
  try {
    return await res.json();
  } catch {
    throw new Error(`Could not read ${what}: the response is not valid JSON.`);
  }
}

function describeIssue(err: z.ZodError): string {
  const issue = err.issues[0];
  const path = issue?.path.join(".") || "(root)";
  return `${path}: ${issue?.message ?? "invalid"}`;
}

function parseWith<T extends z.ZodType>(schema: T, data: unknown, what: string): z.infer<T> {
  const r = schema.safeParse(data);
  if (!r.success) throw new Error(`${what} is not valid (${describeIssue(r.error)}).`);
  return r.data;
}

async function cacheGet<T>(key: string): Promise<T | undefined> {
  try {
    return (await get(key)) as T | undefined;
  } catch {
    return undefined;
  }
}

async function cacheSet(key: string, value: unknown): Promise<void> {
  try {
    await set(key, value);
  } catch {
    // Cache is best-effort.
  }
}

/** US first, then alphabetical. */
export async function listBaseLineups(ref = "main"): Promise<BaseListing[]> {
  const key = `listing:${ref}`;
  const cached = await cacheGet<{ at: number; items: BaseListing[] }>(key);
  if (cached && Date.now() - cached.at < LISTING_TTL) return cached.items;

  const data = await getJson(
    `${URLS.githubContents}?ref=${encodeURIComponent(ref)}`,
    "the list of base lineups",
  );
  if (!Array.isArray(data)) throw new Error("The list of base lineups has an unexpected format.");
  const items: BaseListing[] = [];
  for (const e of data as { name?: unknown; path?: unknown }[]) {
    if (typeof e?.name !== "string" || typeof e.path !== "string") continue;
    if (!e.name.endsWith("_lineup.json")) continue;
    const us = e.name.indexOf("_");
    if (us < 0) continue;
    items.push({
      path: e.path,
      fileName: e.name,
      cc: e.name.slice(0, us),
      label: e.name.slice(us + 1, -"_lineup.json".length).replaceAll("-", " "),
    });
  }
  items.sort((a, b) => {
    if ((a.cc === "US") !== (b.cc === "US")) return a.cc === "US" ? -1 : 1;
    return (
      a.cc.localeCompare(b.cc, "en") ||
      a.label.localeCompare(b.label, "en") ||
      a.fileName.localeCompare(b.fileName, "en")
    );
  });
  await cacheSet(key, { at: Date.now(), items });
  return items;
}

export async function latestSha(path: string, ref: string): Promise<string> {
  const url = `${URLS.githubCommits}?path=${encodeURIComponent(path)}&sha=${encodeURIComponent(ref)}&per_page=1`;
  const data = await getJson(url, "the latest base version");
  const sha = Array.isArray(data) ? (data[0] as { sha?: unknown } | undefined)?.sha : undefined;
  if (typeof sha !== "string") throw new Error(`No commit found for ${path} on ${ref}.`);
  return sha;
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function parseLineup(text: string): Lineup {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error("The base file is not valid JSON.");
  }
  return parseWith(LineupSchema, json, "The base file");
}

export async function fetchBase(ref: BaseRef): Promise<{ lineup: Lineup; sha?: string }> {
  switch (ref.kind) {
    case "embedded":
      return { lineup: ref.lineup };
    case "url": {
      const text = await (await request(ref.url, "the base file")).text();
      if (ref.sha256) {
        const actual = await sha256Hex(text);
        if (actual !== ref.sha256.toLowerCase()) {
          throw new Error("Base file changed: checksum does not match the recipe");
        }
      }
      return { lineup: parseLineup(text) };
    }
    case "repo": {
      const sha = ref.sha ?? (await latestSha(ref.path, ref.ref));
      const text = await (await request(`${URLS.rawBase}/${sha}/${ref.path}`, "the base file")).text();
      return { lineup: parseLineup(text), sha };
    }
  }
}

export async function loadIptv(now: number = Date.now()): Promise<{
  channels: IptvChannel[];
  feeds: IptvFeed[];
  fetchedAt: number;
  fromCache: boolean;
  offline: boolean;
}> {
  const [channels, feeds, fetchedAt] = await Promise.all([
    cacheGet<IptvChannel[]>("iptv:channels"),
    cacheGet<IptvFeed[]>("iptv:feeds"),
    cacheGet<number>("iptv:fetchedAt"),
  ]);
  const cache =
    channels && feeds && typeof fetchedAt === "number" ? { channels, feeds, fetchedAt } : null;
  if (cache && now - cache.fetchedAt < IPTV_TTL) {
    return { ...cache, fromCache: true, offline: false };
  }
  try {
    const [ch, fe] = await Promise.all([
      getJson(URLS.iptvChannels, "the iptv-org channel list"),
      getJson(URLS.iptvFeeds, "the iptv-org feed list"),
    ]);
    if (!Array.isArray(ch) || !Array.isArray(fe)) {
      throw new Error("The iptv-org data has an unexpected format.");
    }
    await Promise.all([
      cacheSet("iptv:channels", ch),
      cacheSet("iptv:feeds", fe),
      cacheSet("iptv:fetchedAt", now),
    ]);
    return {
      channels: ch as IptvChannel[],
      feeds: fe as IptvFeed[],
      fetchedAt: now,
      fromCache: false,
      offline: false,
    };
  } catch (err) {
    if (cache) return { ...cache, fromCache: true, offline: true };
    throw err;
  }
}

export async function loadStaticData(): Promise<{
  zipDma: Record<string, number>;
  dmas: Record<string, DmaInfo>;
  corrections: Corrections;
}> {
  const [zipDma, dmas, corrections] = await Promise.all([
    getJson(appUrl("data/zip-dma.json"), "the zip code table"),
    getJson(appUrl("data/dmas.json"), "the market table"),
    getJson(appUrl("data/corrections.json"), "the station corrections"),
  ]);
  return {
    zipDma: parseWith(z.record(z.string(), z.number().int()), zipDma, "The zip code table"),
    dmas: parseWith(z.record(z.string(), DmaInfoSchema), dmas, "The market table"),
    corrections: parseWith(CorrectionsSchema, corrections, "The station corrections"),
  };
}

export async function fetchRecipeUrl(url: string): Promise<string> {
  return (await request(url, "the recipe")).text();
}
