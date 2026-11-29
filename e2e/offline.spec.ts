import { expect, test, type Page } from "@playwright/test";
import { addRegion, mockUpstream, startBoard } from "./support/routes.ts";

const IPTV = "https://iptv-org.github.io/**";
const DAY = 24 * 60 * 60 * 1000;

/** Registered after mockUpstream, so it wins for iptv-org requests: the network is down for them. */
const blockIptv = (page: Page) => page.route(IPTV, (route) => route.abort("failed"));

test("offline with a cached copy: notice shows its age and the 07036 region still resolves", async ({
  browser,
}) => {
  // First visit primes the IndexedDB cache and the autosave.
  const first = await browser.newContext();
  const page1 = await first.newPage();
  await mockUpstream(page1);
  await startBoard(page1);
  await expect(page1.getByTestId("StatusChips")).toContainText("iptv-org cache");
  await expect
    .poll(() => page1.evaluate(() => Object.keys(localStorage).length))
    .toBeGreaterThan(0);
  const state = await first.storageState({ indexedDB: true });
  await first.close();

  // Second visit, two days later, with iptv-org unreachable.
  const second = await browser.newContext({ storageState: state });
  const page = await second.newPage();
  await page.clock.setFixedTime(new Date(Date.now() + 2 * DAY));
  await mockUpstream(page);
  await blockIptv(page);
  await page.goto("/");
  await expect(page.getByTestId("category-Local")).toBeVisible();

  const drawer = page.getByTestId("RegionsDrawer");
  await expect(drawer.getByRole("status").filter({ hasText: "(offline)" })).toHaveText(
    "Station data is from 2 d ago (offline)",
  );
  await addRegion(page, "07036");
  await expect(drawer.getByTestId("StationTable")).toContainText("WNET");
  await expect(drawer.getByTestId("ErrorState")).toHaveCount(0);
  await second.close();
});

test("offline with no cache: the drawer explains and offers a retry, and the board still works", async ({
  page,
}) => {
  await mockUpstream(page);
  await blockIptv(page);
  await startBoard(page);
  const drawer = page.getByTestId("RegionsDrawer");
  await drawer.getByRole("button", { name: "+ Add region" }).click();
  await drawer.getByLabel("Zip code").fill("07036");
  await drawer.getByRole("button", { name: "Confirm" }).click();
  const error = drawer.getByTestId("ErrorState");
  await expect(error).toContainText("Station data failed to load");
  await expect(page.getByTestId("category-Local")).toBeVisible();

  await page.unroute(IPTV);
  await error.getByRole("button", { name: "Retry" }).click();
  await expect(drawer.getByTestId("StationTable")).toContainText("WNET");
});
