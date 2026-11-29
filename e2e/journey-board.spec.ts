import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import {
  addCategoryTop,
  copyChannelTo,
  downloadLineup,
  fixClock,
  mockUpstream,
  renameCategory,
  startBoard,
} from "./support/routes.ts";

const GOLDEN = fileURLToPath(new URL("../tests/goldens/journey-board.json", import.meta.url));

type Lineup = { date?: string; categories: Record<string, { name: string }[]> } & Record<string, unknown>;

function withoutDate(text: string): Omit<Lineup, "date"> {
  const { date: _date, ...rest } = JSON.parse(text) as Lineup;
  return rest;
}

test("board journey: rename, add, copy, drag, download matches the golden", async ({ page }) => {
  // Tall viewport so the drag source and target are on screen together.
  await page.setViewportSize({ width: 1280, height: 1600 });
  await fixClock(page);
  await mockUpstream(page);
  await startBoard(page);

  await renameCategory(page, "Local", "NJ Locals");
  await addCategoryTop(page, "Favorites");
  await copyChannelTo(page, "Sports", "ESPN", "Favorites");

  // Collapse everything but the drag source and target, so both are visible without scrolling.
  const names = await page
    .getByRole("button", { name: /^Collapse / })
    .evaluateAll((els) => els.map((el) => (el.getAttribute("aria-label") ?? "").slice("Collapse ".length)));
  for (const name of names) {
    if (name === "Favorites" || name === "Sports") continue;
    await page.getByRole("button", { name: `Collapse ${name}`, exact: true }).click();
  }

  // One real mouse drag of a channel from Sports into Favorites.
  const row = page.getByTestId("channel-Sports-ACC Network");
  const target = page.getByTestId("category-Favorites");
  await expect(row).toBeVisible();
  await expect(target).toBeVisible();
  const from = (await row.boundingBox())!;
  const to = (await target.boundingBox())!;
  await page.mouse.move(from.x + 20, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + 24, from.y + from.height / 2 - 6, { steps: 4 });
  // Release at the bottom edge of the target, below its last row: the channel lands at the end.
  await page.mouse.move(to.x + to.width / 2, to.y + to.height - 3, { steps: 12 });
  await page.mouse.up();
  await expect(page.getByTestId("channel-Favorites-ACC Network")).toBeVisible();
  await expect(page.getByTestId("channel-Sports-ACC Network")).toHaveCount(0);

  const text = await downloadLineup(page);
  const got = withoutDate(text);

  if (process.env.UPDATE_GOLDEN === "1") writeFileSync(GOLDEN, text);
  expect(got).toEqual(withoutDate(readFileSync(GOLDEN, "utf8")));
});
