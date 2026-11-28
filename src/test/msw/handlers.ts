import { http, HttpResponse } from "msw";
import { URLS } from "../../data/sources.ts";
import {
  corrections,
  dmas,
  iptvChannels,
  iptvFeeds,
  lineuparrContents,
  lineuparrFileText,
  source,
  zipDma,
} from "./fixtures.ts";

let latest = source.lineuparrSha;
const rawOverrides = new Map<string, string>();

/** Make the commits endpoint report a different latest sha. */
export function setLatestSha(sha: string): void {
  latest = sha;
}

/** Serve `body` for `<rawBase>/<sha>/<path>` instead of the fixture. */
export function setRawOverride(sha: string, path: string, body: unknown): void {
  rawOverrides.set(`${sha}/${path}`, typeof body === "string" ? body : JSON.stringify(body));
}

export function resetOverrides(): void {
  latest = source.lineuparrSha;
  rawOverrides.clear();
}

export const handlers = [
  http.get(URLS.githubContents, () => HttpResponse.json(lineuparrContents)),
  http.get(URLS.githubCommits, () => HttpResponse.json([{ sha: latest }])),
  http.get(`${URLS.rawBase}/:sha/Lineuparr/:file`, ({ params }) => {
    const sha = String(params.sha);
    const file = String(params.file);
    const over = rawOverrides.get(`${sha}/Lineuparr/${file}`);
    if (over !== undefined) {
      return new HttpResponse(over, { headers: { "content-type": "application/json" } });
    }
    const body = lineuparrFileText(file);
    if (body === undefined) return new HttpResponse("Not Found", { status: 404 });
    return new HttpResponse(body, { headers: { "content-type": "application/json" } });
  }),
  http.get(URLS.iptvChannels, () => HttpResponse.json(iptvChannels)),
  http.get(URLS.iptvFeeds, () => HttpResponse.json(iptvFeeds)),
  http.get("*/data/zip-dma.json", () => HttpResponse.json(zipDma)),
  http.get("*/data/dmas.json", () => HttpResponse.json(dmas)),
  http.get("*/data/corrections.json", () => HttpResponse.json(corrections)),
];
