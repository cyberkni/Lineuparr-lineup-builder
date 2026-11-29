import { expect, test, type Browser } from "@playwright/test";
import { fixtureSha, mockUpstream } from "./support/routes.ts";

const FILE = "Lineuparr/US_Verizon-FIOS_lineup.json";

/** One category per entry of `sizes`, with unique, numbered channel names. */
function lineup(sizes: number[]): object {
  const categories: Record<string, object[]> = {};
  let n = 0;
  sizes.forEach((size, c) => {
    categories[`Category ${c + 1}`] = Array.from({ length: size }, () => {
      n += 1;
      return { name: `Channel ${String(n).padStart(4, "0")}`, number: n };
    });
  });
  return { package: "Perf", date: "2026-01-01", categories };
}

const thousand = lineup([...Array<number>(11).fill(83), 1000 - 11 * 83]);

/** Open the start screen with `body` served as the FIOS base, pick it, return the `board` measure. */
async function boardMeasure(browser: Browser, body: object): Promise<number> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await mockUpstream(page, { rawOverrides: { [`${fixtureSha()}/${FILE}`]: body } });
  await page.goto("/");
  await page.getByRole("button", { name: /US Verizon FIOS$/ }).click();
  await expect(page.getByTestId("category-Category 1")).toBeVisible();
  const ms = await page.evaluate<number>(
    `(() => { const m = performance.getEntriesByName("board", "measure"); return m.length ? m[m.length - 1].duration : -1; })()`,
  );
  await context.close();
  return ms;
}

test("a 1,000-channel lineup in 12 categories shows the board in under 100 ms (median of 3)", async ({
  browser,
}) => {
  const runs: number[] = [];
  for (let i = 0; i < 3; i++) runs.push(await boardMeasure(browser, thousand));
  const median = [...runs].sort((a, b) => a - b)[1]!;
  console.log(
    `board measures (ms): ${runs.map((r) => r.toFixed(1)).join(", ")}; median ${median.toFixed(1)}`,
  );
  for (const r of runs) expect(r).toBeGreaterThan(0);
  expect(median).toBeLessThan(100);
});

test("a category over 150 rows mounts only a window of rows and scrolls the rest into view", async ({
  page,
}) => {
  await mockUpstream(page, { rawOverrides: { [`${fixtureSha()}/${FILE}`]: lineup([400, 20]) } });
  await page.goto("/");
  await page.getByRole("button", { name: /US Verizon FIOS$/ }).click();
  const section = page.getByTestId("category-Category 1");
  await expect(section).toBeVisible();
  const rows = section.locator('li[data-testid^="channel-"]');
  const mounted = await rows.count();
  expect(mounted).toBeGreaterThan(0);
  expect(mounted).toBeLessThan(100);
  await expect(page.getByTestId("count-Category 1")).toHaveText("400 channels");
  await expect(section.getByTestId("channel-Category 1-Channel 0400")).toHaveCount(0);

  await section.locator("div").first().evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await expect(section.getByTestId("channel-Category 1-Channel 0400")).toBeVisible();
  expect(await rows.count()).toBeLessThan(100);
});

test("in a virtualized category, keyboard drag scrolls on and a pointer drag still drops on a collapsed section", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await mockUpstream(page, { rawOverrides: { [`${fixtureSha()}/${FILE}`]: lineup([400, 20]) } });
  await page.goto("/");
  await page.getByRole("button", { name: /US Verizon FIOS$/ }).click();
  const section = page.getByTestId("category-Category 1");
  const scroller = section.locator("div").first();
  await expect(section).toBeVisible();

  // Keyboard: lift the first row and step down past the visible window.
  await section.getByRole("button", { name: "Drag Channel 0001" }).focus();
  await page.keyboard.press("Space");
  for (let i = 0; i < 30; i++) await page.keyboard.press("ArrowDown");
  await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await expect(section.getByTestId("channel-Category 1-Channel 0001")).toHaveAttribute(
    "data-dragging",
    "true",
  );
  await page.keyboard.press("Escape");
  await expect(section.getByTestId("channel-Category 1-Channel 0001")).toHaveAttribute(
    "data-dragging",
    "false",
  );

  // Pointer: collapse the other category, then drop a row on its header.
  await page.getByRole("button", { name: "Collapse Category 2" }).click();
  await scroller.evaluate((el) => el.scrollTo(0, 0));
  const row = section.getByTestId("channel-Category 1-Channel 0002");
  const target = page.getByTestId("category-Category 2");
  const from = (await row.boundingBox())!;
  const to = (await target.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
  await expect(target).toHaveAttribute("data-drop", "ok");
  await page.mouse.up();
  await expect(page.getByTestId("count-Category 2")).toHaveText("21 channels");
  await expect(page.getByTestId("count-Category 1")).toHaveText("399 channels");
});
