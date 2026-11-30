import { clear } from "idb-keyval";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { LineupSchema } from "../core/schemas.ts";
import { setLatestSha, setRawOverride } from "../test/msw/handlers.ts";
import { lineuparrFileText, source } from "../test/msw/fixtures.ts";
import { server } from "../test/msw/server.ts";
import {
  URLS,
  fetchBase,
  fetchRecipeUrl,
  latestSha,
  listBaseLineups,
  loadIptv,
  loadStaticData,
} from "./sources.ts";

const correctionsFiles = import.meta.glob<string>("../../public/data/corrections.json", {
  query: "?raw",
  import: "default",
  eager: true,
});
const realCorrections: unknown = JSON.parse(Object.values(correctionsFiles)[0]!);

const FILE = "US_Verizon-FIOS-All-11743_lineup.json";
const PATH = `Lineuparr/${FILE}`;
const repoRef = {
  kind: "repo",
  repo: "PiratesIRC/Dispatcharr-Lineuparr-Plugin",
  path: PATH,
  ref: "main",
} as const;

beforeEach(async () => {
  await clear();
});

/** Counts requests whose URL starts with `url` until the test ends. */
function countHits(url: string): () => number {
  let n = 0;
  const listener = ({ request }: { request: Request }) => {
    if (request.url.startsWith(url)) n++;
  };
  server.events.on("request:start", listener);
  return () => n;
}

describe("listBaseLineups", () => {
  it("puts US first and builds labels", async () => {
    const list = await listBaseLineups();
    expect(list.length).toBeGreaterThan(20);
    const firstNonUs = list.findIndex((l) => l.cc !== "US");
    expect(firstNonUs).toBeGreaterThan(0);
    expect(list.slice(0, firstNonUs).every((l) => l.cc === "US")).toBe(true);
    expect(list.slice(firstNonUs).every((l) => l.cc !== "US")).toBe(true);
    expect(list.find((l) => l.fileName === FILE)).toEqual({
      path: PATH,
      fileName: FILE,
      cc: "US",
      label: "Verizon FIOS All 11743",
    });
    const us = list.slice(0, firstNonUs).map((l) => l.label);
    expect(us).toEqual([...us].sort((a, b) => a.localeCompare(b, "en")));
  });

  it("caches the listing", async () => {
    const hits = countHits(URLS.githubContents);
    const a = await listBaseLineups();
    const b = await listBaseLineups();
    expect(b).toEqual(a);
    expect(hits()).toBe(1);
  });
});

describe("latestSha", () => {
  it("returns the first commit sha", async () => {
    setLatestSha("abc123");
    expect(await latestSha(PATH, "main")).toBe("abc123");
  });
});

describe("fetchBase", () => {
  it("repo: resolves the latest sha when none is pinned", async () => {
    const r = await fetchBase(repoRef);
    expect(r.sha).toBe(source.lineuparrSha);
    expect(Object.keys(r.lineup.categories).length).toBeGreaterThan(0);
  });

  it("repo: uses a pinned sha and sees upstream overrides", async () => {
    setRawOverride("deadbeef", PATH, { categories: { News: [{ name: "X", number: 1 }] } });
    const r = await fetchBase({ ...repoRef, sha: "deadbeef" });
    expect(r.sha).toBe("deadbeef");
    expect(r.lineup.categories.News?.[0]?.name).toBe("X");
  });

  it("repo: 404 gives a readable error", async () => {
    await expect(fetchBase({ ...repoRef, path: "Lineuparr/NOPE_lineup.json" })).rejects.toThrow(
      /HTTP 404/,
    );
  });

  it("repo: schema failure names the path", async () => {
    setRawOverride("badsha", PATH, { categories: { News: [{ name: "", number: 1 }] } });
    await expect(fetchBase({ ...repoRef, sha: "badsha" })).rejects.toThrow(
      /categories\.News\.0\.name/,
    );
  });

  it("repo: non-JSON is a readable error", async () => {
    setRawOverride("txt", PATH, "<html>");
    await expect(fetchBase({ ...repoRef, sha: "txt" })).rejects.toThrow(/not valid JSON/);
  });

  it("embedded returns the lineup as-is", async () => {
    const lineup = { categories: { A: [{ name: "X", number: 1 }] } };
    expect(await fetchBase({ kind: "embedded", lineup })).toEqual({ lineup });
  });

  describe("url", () => {
    const url = "https://example.test/base.json";
    const body = lineuparrFileText(FILE) as string;

    async function sha256(t: string): Promise<string> {
      const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
      return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
    }

    beforeEach(() => {
      server.use(http.get(url, () => new HttpResponse(body)));
    });

    it("fetches without a checksum", async () => {
      const r = await fetchBase({ kind: "url", url });
      expect(LineupSchema.safeParse(r.lineup).success).toBe(true);
      expect(r.sha).toBeUndefined();
    });

    it("accepts a matching checksum", async () => {
      const r = await fetchBase({ kind: "url", url, sha256: await sha256(body) });
      expect(Object.keys(r.lineup.categories).length).toBeGreaterThan(0);
    });

    it("rejects a checksum mismatch", async () => {
      await expect(fetchBase({ kind: "url", url, sha256: "0".repeat(64) })).rejects.toThrow(
        "Base file changed: checksum does not match the recipe",
      );
    });
  });
});

describe("loadIptv", () => {
  const T0 = 1_700_000_000_000;
  const DAY = 24 * 60 * 60 * 1000;

  it("fetches fresh data and then serves the cache", async () => {
    const hits = countHits(URLS.iptvChannels);
    const a = await loadIptv(T0);
    expect(a).toMatchObject({ fetchedAt: T0, fromCache: false, offline: false });
    expect(a.channels.length).toBeGreaterThan(0);
    expect(a.feeds.length).toBeGreaterThan(0);
    const b = await loadIptv(T0 + DAY - 1000);
    expect(b).toMatchObject({ fetchedAt: T0, fromCache: true, offline: false });
    expect(hits()).toBe(1);
  });

  it("falls back to a stale cache when the network fails", async () => {
    await loadIptv(T0);
    server.use(http.get(URLS.iptvChannels, () => HttpResponse.error()));
    const r = await loadIptv(T0 + DAY + 1000);
    expect(r).toMatchObject({ fetchedAt: T0, fromCache: true, offline: true });
  });

  it("throws with no cache and no network", async () => {
    server.use(http.get(URLS.iptvFeeds, () => HttpResponse.error()));
    await expect(loadIptv(T0)).rejects.toThrow(/network/i);
  });
});

describe("loadStaticData", () => {
  it("loads and validates the static files", async () => {
    const d = await loadStaticData();
    expect(d.zipDma["07036"]).toBe(501);
    expect(d.dmas["501"]?.name).toBe("New York");
  });

  it("serves the corrections the app ships with", async () => {
    const d = await loadStaticData();
    expect(d.corrections).toEqual(realCorrections);
  });

  it("passes empty corrections through when a test overrides them", async () => {
    server.use(
      http.get("*/data/corrections.json", () =>
        HttpResponse.json({ cityDma: {}, stations: {} }),
      ),
    );
    const d = await loadStaticData();
    expect(d.corrections).toEqual({ cityDma: {}, stations: {} });
  });
});

describe("fetchRecipeUrl", () => {
  it("returns text", async () => {
    server.use(http.get("https://example.test/r.json", () => new HttpResponse('{"a":1}')));
    expect(await fetchRecipeUrl("https://example.test/r.json")).toBe('{"a":1}');
  });

  it("reports HTTP errors readably", async () => {
    server.use(
      http.get("https://example.test/r.json", () => new HttpResponse("no", { status: 500 })),
    );
    await expect(fetchRecipeUrl("https://example.test/r.json")).rejects.toThrow(/HTTP 500/);
  });
});

describe("unmocked requests", () => {
  it("fail instead of reaching the network", async () => {
    await expect(fetchRecipeUrl("https://unmocked.example.test/x")).rejects.toThrow();
  });
});
