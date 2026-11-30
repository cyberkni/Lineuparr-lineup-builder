import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, type Download, type Page } from "@playwright/test";

const FIXTURES = fileURLToPath(new URL("../../tests/fixtures/", import.meta.url));
const REPO = "PiratesIRC/Dispatcharr-Lineuparr-Plugin";

const fixtureText = (rel: string): string => readFileSync(`${FIXTURES}${rel}`, "utf8");
export const fixtureSha = (): string =>
  (JSON.parse(fixtureText("SOURCE.json")) as { lineuparrSha: string }).lineuparrSha;

export type UpstreamOptions = {
  /** What the commits endpoint reports as the newest sha (default: the fixture sha). */
  latestSha?: string;
  /** Body served for `<sha>/<path>` (path like `Lineuparr/US_X_lineup.json`) instead of the fixture. */
  rawOverrides?: Record<string, string | object>;
  /** Extra absolute URLs to serve (for `?recipe=` journeys): url -> body. */
  files?: Record<string, string | object>;
};

const asText = (body: string | object): string =>
  typeof body === "string" ? body : JSON.stringify(body);

const JSON_HEADERS = { "content-type": "application/json", "access-control-allow-origin": "*" };

/**
 * LIVE only: when `GITHUB_TOKEN` is set (the canary), send api.github.com requests with it, because
 * unauthenticated calls share a 60-an-hour limit per IP and GitHub runners share IPs. Without the
 * variable this does nothing, so local `LIVE=1` runs are unchanged.
 *
 * The token must never reach a trace, which records the headers of every request the browser makes
 * and of every `route.continue`/`route.fetch` override. So the authorized request is made with
 * Node's own `fetch`, which Playwright does not see, and the browser request is fulfilled with the
 * answer. The trace then holds only the browser's original headers and GitHub's response. A failed
 * fetch aborts with a fixed message, never one built from the request.
 */
async function authorizeGitHubApi(page: Page): Promise<void> {
  const token = process.env.GITHUB_TOKEN;
  if (!token) return;
  await page.route("https://api.github.com/**", async (route) => {
    const request = route.request();
    // Drop HTTP/2 pseudo-headers and `host`; Node's fetch sets those itself.
    const sent = Object.entries(await request.allHeaders()).filter(
      ([k]) => !k.startsWith(":") && k !== "host",
    );
    let res: Response;
    try {
      res = await fetch(request.url(), {
        method: request.method(),
        headers: { ...Object.fromEntries(sent), authorization: `Bearer ${token}` },
        body: request.postDataBuffer() ?? undefined,
      });
    } catch {
      return route.abort("failed");
    }
    const headers = Object.fromEntries(
      [...res.headers].filter(([k]) => !["content-encoding", "content-length"].includes(k)),
    );
    return route.fulfill({
      status: res.status,
      headers,
      body: Buffer.from(await res.arrayBuffer()),
    });
  });
}

/**
 * Serve every upstream request (GitHub API, raw GitHub, iptv-org) from `tests/fixtures/`, the way the
 * MSW handlers do. Any other non-localhost request is aborted and fails the test. A no-op when
 * `LIVE=1`, so the same journeys can run against the real upstream.
 */
export async function mockUpstream(page: Page, opts: UpstreamOptions = {}): Promise<void> {
  if (process.env.LIVE === "1") {
    await authorizeGitHubApi(page);
    return;
  }
  const latest = opts.latestSha ?? fixtureSha();
  const overrides = new Map(
    Object.entries(opts.rawOverrides ?? {}).map(([k, v]) => [k, asText(v)] as const),
  );
  const files = new Map(Object.entries(opts.files ?? {}).map(([k, v]) => [k, asText(v)] as const));

  await page.route(/^https?:\/\//, async (route) => {
    const url = new URL(route.request().url());
    const host = url.hostname;
    if (host === "localhost" || host === "127.0.0.1" || host === "[::1]") return route.continue();

    const json = (body: string, status = 200) =>
      route.fulfill({ status, headers: JSON_HEADERS, body });

    const extra = files.get(url.href) ?? files.get(url.origin + url.pathname);
    if (extra !== undefined) return json(extra);

    if (host === "api.github.com") {
      if (url.pathname === `/repos/${REPO}/contents/Lineuparr`) {
        return json(fixtureText("lineuparr/contents.json"));
      }
      if (url.pathname === `/repos/${REPO}/commits`) return json(JSON.stringify([{ sha: latest }]));
    } else if (host === "raw.githubusercontent.com") {
      const m = new RegExp(`^/${REPO}/([^/]+)/(Lineuparr/[^/]+)$`).exec(url.pathname);
      if (m) {
        const sha = m[1] ?? "";
        const path = m[2] ?? "";
        const over = overrides.get(`${sha}/${path}`);
        if (over !== undefined) return json(over);
        try {
          return json(fixtureText(`lineuparr/${path.slice("Lineuparr/".length)}`));
        } catch {
          return json("Not Found", 404);
        }
      }
    } else if (host === "iptv-org.github.io") {
      if (url.pathname === "/api/channels.json") return json(fixtureText("iptv/channels.json"));
      if (url.pathname === "/api/feeds.json") return json(fixtureText("iptv/feeds.json"));
    }

    expect.soft(url.href, "unmocked network request").toBe("a request served from tests/fixtures");
    return route.abort("failed");
  });
}

// ---------------------------------------------------------------------------------------------
// Journey helpers shared by the three specs.
// ---------------------------------------------------------------------------------------------

export const BOARD_BASE = "US Verizon FIOS All 11743";
export const BOARD_BASE_FILE = "US_Verizon-FIOS-All-11743_lineup.json";

/** Open the app and start from the All 11743 fixture base; resolves once the board is showing. */
export async function startBoard(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: BOARD_BASE, exact: true }).click();
  await expect(page.getByTestId("category-Local")).toBeVisible();
}

async function readDownload(download: Download): Promise<string> {
  return readFileSync(await download.path(), "utf8");
}

/** Click Download lineup, then Download (or Download anyway); returns the downloaded text. */
export async function downloadLineup(page: Page): Promise<string> {
  await page.getByRole("button", { name: "Download lineup" }).click();
  const dialog = page.getByRole("dialog", { name: "Download lineup" });
  const saved = page.waitForEvent("download");
  await dialog.getByRole("button", { name: /^Download( anyway)?$/ }).click();
  return readDownload(await saved);
}

/** Click Export recipe; returns the downloaded recipe text. */
export async function exportRecipe(page: Page): Promise<string> {
  const saved = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export recipe" }).click();
  return readDownload(await saved);
}

/** Replace the `date` header so two downloads from different days compare equal. */
export const withoutDate = (text: string): string =>
  text.replace(/^(\s*"date":\s*)"[^"]*"/m, '$1"<date>"');

/** Rename a category through the pencil button. */
export async function renameCategory(page: Page, from: string, to: string): Promise<void> {
  await page.getByRole("button", { name: `Rename ${from}`, exact: true }).click();
  const input = page.getByRole("textbox", { name: `New name for ${from}`, exact: true });
  await input.fill(to);
  await input.press("Enter");
  await expect(page.getByTestId(`category-${to}`)).toBeVisible();
}

/** Add a category at the top of the board. */
export async function addCategoryTop(page: Page, name: string): Promise<void> {
  await page.getByTestId("add-category-top").click();
  const dialog = page.getByRole("dialog", { name: "Add category" });
  await dialog.getByRole("textbox", { name: "Category name" }).fill(name);
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByTestId(`category-${name}`)).toBeVisible();
}

/** Copy a channel to another category with the row menu. */
export async function copyChannelTo(
  page: Page,
  cat: string,
  channel: string,
  to: string,
): Promise<void> {
  await page.getByTestId(`menu-${cat}-${channel}`).click();
  await page.getByRole("menuitem", { name: "Copy to…" }).click();
  await page.getByRole("menuitem", { name: to, exact: true }).click();
  await expect(page.getByTestId(`channel-${to}-${channel}`)).toBeVisible();
}

/**
 * Freeze `Date.now()` so the `date` header and the iptv-org date inside `source` are the same on
 * every run (timers keep running).
 */
export async function fixClock(page: Page): Promise<void> {
  await page.clock.setFixedTime(new Date("2026-07-20T12:00:00Z"));
}

/** Add a region by zip and wait for its station table. */
export async function addRegion(page: Page, zip: string): Promise<void> {
  const drawer = page.getByTestId("RegionsDrawer");
  const before = await drawer.getByTestId("RegionCard").count();
  await drawer.getByRole("button", { name: "+ Add region" }).click();
  await drawer.getByLabel("Zip code").fill(zip);
  await drawer.getByRole("button", { name: "Confirm" }).click();
  await expect(drawer.getByTestId("RegionCard")).toHaveCount(before + 1);
  await expect(
    drawer.getByTestId("RegionCard").nth(before).getByTestId("StationTable"),
  ).toBeVisible();
}
