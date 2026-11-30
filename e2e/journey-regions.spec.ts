import { expect, test, type Locator } from "@playwright/test";
import { addRegion, fixClock, mockUpstream, startBoard } from "./support/routes.ts";

/** Callsign-or-display name at the start of a board row's test id suffix, e.g. "WABC-TV (ABC)" -> "WABC-TV". */
const stationOf = (rowTestId: string, category: string): string =>
  rowTestId.slice(`channel-${category}-`.length).split(" ")[0] ?? "";

async function regionCategories(board: Locator): Promise<string[]> {
  return board.locator('[data-region="true"]').evaluateAll((els) =>
    els.map((el) => (el.getAttribute("data-testid") ?? "").slice("category-".length)),
  );
}

test("regions journey: 07036 with rules and picks, then three regions without overlap", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 1200 });
  await fixClock(page);
  await mockUpstream(page);
  await startBoard(page);

  const drawer = page.getByTestId("RegionsDrawer");
  const board = page.getByTestId("LineupBoard");

  await addRegion(page, "07036");
  const card = drawer.getByTestId("RegionCard").first();
  await card.getByRole("button", { name: "No Spanish" }).click();
  await card.getByRole("radio", { name: "Prefer WNET for PBS" }).click();
  await card.getByRole("checkbox", { name: "Include WTBY" }).uncheck();
  await card.getByRole("checkbox", { name: "Include WRNN" }).uncheck();
  // Live iptv-org also lists WLNY-TV, which the pinned fixtures lack. It is a real station: Wikipedia
  // (https://en.wikipedia.org/wiki/WLNY-TV, checked 2026-11-30) gives virtual channel 55, an independent
  // station (CBS alternate), licensed to Riverhead, New York. Treat it like WTBY and WRNN, and skip
  // when the row is absent (fixtures).
  const wlny = card.getByRole("checkbox", { name: "Include WLNY" });
  if ((await wlny.count()) > 0) await wlny.uncheck();

  const [nyc] = await regionCategories(board);
  expect(nyc).toBeTruthy();
  const rows = board.getByTestId(`category-${nyc}`).locator('li[data-testid^="channel-"]');
  await expect(rows).toHaveCount(8);
  const ids = await rows.evaluateAll((els) => els.map((el) => el.getAttribute("data-testid") ?? ""));
  // Exactly this set; board order follows channel numbers, which the journey does not pin.
  expect(ids.map((id) => stationOf(id, nyc!)).sort()).toEqual([
    "WCBS-TV",
    "WNBC",
    "WNYW",
    "WABC-TV",
    "WPIX",
    "WNET",
    "WWOR-TV",
    "WPXN-TV",
  ].sort());

  await addRegion(page, "80205");
  await addRegion(page, "94040");

  const regions = await regionCategories(board);
  expect(regions).toHaveLength(3);
  expect(regions[0]).toBe(nyc);
  // The three region categories sit at the end of the board, after every base category.
  const all = await board
    .locator("[data-region]")
    .evaluateAll((els) => els.map((el) => el.getAttribute("data-region")));
  expect(all.slice(-3)).toEqual(["true", "true", "true"]);
  expect(all.slice(0, -3).every((v) => v === "false")).toBe(true);

  // No overlap warnings anywhere in the drawer.
  await expect(drawer.getByRole("alert")).toHaveCount(0);
  await expect(drawer.getByText(/overlap/i)).toHaveCount(0);

  // Every excluded station says why.
  const cards = drawer.getByTestId("RegionCard");
  await expect(cards).toHaveCount(3);
  for (let i = 0; i < 3; i++) {
    const trs = cards.nth(i).getByTestId("StationTable").locator("tbody > tr").filter({
      has: cards.page().locator("th[scope=row]"),
    });
    const n = await trs.count();
    expect(n).toBeGreaterThan(0);
    let excluded = 0;
    for (let r = 0; r < n; r++) {
      const row = trs.nth(r);
      const kept = await row.getByRole("checkbox").first().isChecked();
      if (kept) continue;
      excluded++;
      await expect(row).toContainText(/excluded: (low-power|rule \d+|dedupe → \S+|manual)/);
    }
    if (i === 0) expect(excluded).toBeGreaterThan(0);
  }
});
