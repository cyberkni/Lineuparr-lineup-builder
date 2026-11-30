import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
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
    if (name === "Sports") continue;
    await page.getByRole("button", { name: `Collapse ${name}`, exact: true }).click();
  }

  // One real mouse drag of a channel from Sports into Favorites.
  const row = page.getByTestId("channel-Sports-ACC Network");
  const target = page.getByTestId("category-Favorites");
  await expect(row).toBeVisible();
  await expect(target).toBeVisible();
  await row.scrollIntoViewIfNeeded();
  const from = (await row.boundingBox())!;
  const to = (await target.boundingBox())!;
  await page.mouse.move(from.x + 40, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + 46, from.y + from.height / 2 - 8, { steps: 4 });
  // Drop on the collapsed Favorites section: the channel is appended at its end.
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
  await expect(target).toHaveAttribute("data-drop", "ok");
  await page.mouse.up();
  await expect(page.getByTestId("channel-Sports-ACC Network")).toHaveCount(0);
  await expandAfterDrop(page, "Favorites");
  await expectDropped(page);

  const text = await downloadLineup(page);

  // Under LIVE the base comes from real upstream, so the golden (fixture-bound) cannot match.
  // Check the shape of the result instead.
  if (process.env.LIVE === "1") {
    expectLiveStructure(text);
    return;
  }

  const got = withoutDate(text);
  if (process.env.UPDATE_GOLDEN === "1") writeFileSync(GOLDEN, text);
  expect(got).toEqual(withoutDate(readFileSync(GOLDEN, "utf8")));
});

/**
 * Expand a category right after a drag. dnd-kit swallows every click for 50 ms after a drop (its
 * capture-phase click guard), so on a fast runner the first click can be eaten without toggling
 * anything. Click again until the toggle reads "Collapse", which also proves the click took effect.
 */
async function expandAfterDrop(page: Page, name: string): Promise<void> {
  await expect(async () => {
    const expand = page.getByRole("button", { name: `Expand ${name}`, exact: true });
    if ((await expand.count()) > 0) await expand.click();
    await expect(page.getByRole("button", { name: `Collapse ${name}`, exact: true })).toBeVisible({
      timeout: 500,
    });
  }).toPass();
}

/**
 * The dragged row must now be in Favorites. If it is not, report where it went (expanding every
 * category first), so a live-only failure says more than "element not found".
 */
async function expectDropped(page: Page): Promise<void> {
  try {
    await expect(page.getByTestId("channel-Favorites-ACC Network")).toBeVisible();
  } catch (error) {
    for (let n = await page.getByRole("button", { name: /^Expand / }).count(); n > 0; n--) {
      await page.getByRole("button", { name: /^Expand / }).first().click();
    }
    const where = await page
      .locator('li[data-testid$="-ACC Network"]')
      .evaluateAll((els) => els.map((el) => el.getAttribute("data-testid")));
    await test.info().attach("page", {
      body: await page.screenshot({ fullPage: true }),
      contentType: "image/png",
    });
    throw new Error(
      `ACC Network is not in Favorites after the drop; rows found: ${JSON.stringify(where)}`,
      { cause: error },
    );
  }
}

/** The journey's own edits, plus the validateLineup basics, against a live base. */
function expectLiveStructure(text: string): void {
  const lineup = JSON.parse(text) as Lineup;
  const names = Object.keys(lineup.categories);
  expect(names.length).toBeGreaterThan(0);
  expect(names).toContain("NJ Locals");
  expect(names).not.toContain("Local");
  expect(lineup.categories.Favorites?.map((c) => c.name)).toEqual(["ESPN", "ACC Network"]);
  for (const [category, channels] of Object.entries(lineup.categories)) {
    expect(channels.length, `category "${category}" is empty`).toBeGreaterThan(0);
    const channelNames = channels.map((c) => c.name);
    expect(new Set(channelNames).size, `duplicate channel in "${category}"`).toBe(channelNames.length);
  }
}
