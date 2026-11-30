import { CorrectionsSchema } from "../../core/schemas.ts";
import type { Corrections, DmaInfo, IptvChannel, IptvFeed } from "../../core/types.ts";

const files = import.meta.glob<string>("../../../tests/fixtures/**/*.json", {
  query: "?raw",
  import: "default",
  eager: true,
});

function text(rel: string): string {
  const body = files[`../../../tests/fixtures/${rel}`];
  if (body === undefined) throw new Error(`Missing fixture: ${rel}`);
  return body;
}

function json<T>(rel: string): T {
  return JSON.parse(text(rel)) as T;
}

export const lineuparrContents = json<{ name: string; path: string }[]>("lineuparr/contents.json");
export const iptvChannels = json<IptvChannel[]>("iptv/channels.json");
export const iptvFeeds = json<IptvFeed[]>("iptv/feeds.json");
export const zipDma = json<Record<string, number>>("markets/zip-dma.json");
export const dmas = json<Record<string, DmaInfo>>("markets/dmas.json");
const correctionsFiles = import.meta.glob<string>("../../../public/data/corrections.json", {
  query: "?raw",
  import: "default",
  eager: true,
});
const realCorrections: unknown = JSON.parse(Object.values(correctionsFiles)[0]!);

/** The corrections the app ships with. Parsed at import time, so a broken file fails every test. */
export const corrections: Corrections = CorrectionsSchema.parse(realCorrections);
export const source = json<{ lineuparrSha: string }>("SOURCE.json");

/** Raw text of a Lineuparr fixture file by bare file name, or undefined. */
export function lineuparrFileText(file: string): string | undefined {
  try {
    return text(`lineuparr/${file}`);
  } catch {
    return undefined;
  }
}
