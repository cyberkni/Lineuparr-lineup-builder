// LB-60: the 🗑 Delete button on a base category, in the browser. The category leaves the board and the
// downloaded lineup, and the exported recipe carries the removal so a replay removes it again.
import { expect, test, type Page } from "@playwright/test";
import {
  downloadLineup,
  exportRecipe,
  fixClock,
  mockUpstream,
  startBoard,
  withoutDate,
} from "./support/routes.ts";

const CAT = "News";

// The e2e tsconfig has no DOM lib, so read window.scrollY through globalThis.
const scrollY = (page: Page): Promise<number> =>
  page.evaluate(() => (globalThis as unknown as { scrollY: number }).scrollY);

test("Delete removes a base category from the board, the download and (via the recipe) a replay", async ({
  page,
  browser,
}) => {
  await fixClock(page);
  await mockUpstream(page);
  await startBoard(page);

  const section = page.getByTestId(`category-${CAT}`);
  await expect(section).toBeVisible();
  const before = JSON.parse(await downloadLineup(page)) as { categories: Record<string, unknown[]> };
  expect(Object.keys(before.categories)).toContain(CAT);

  // 1. The board: click the trash can. No dialog; the undo row replaces the section in view.
  const trash = page.getByRole("button", { name: `Delete ${CAT}`, exact: true });
  await trash.scrollIntoViewIfNeeded();
  const scrolled = await scrollY(page);
  await trash.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const undoRow = page.getByTestId("UndoRow");
  await expect(undoRow).toBeVisible();
  await expect(undoRow).toBeInViewport({ ratio: 1 });
  expect(await scrollY(page)).toBe(scrolled);
  await expect(section).toHaveCount(0);
  await expect(page.locator(`[data-testid^="channel-${CAT}-"]`)).toHaveCount(0);

  // 2. The final lineup: the key is gone and every other category is unchanged.
  const first = await downloadLineup(page);
  const after = JSON.parse(first) as { categories: Record<string, unknown[]> };
  expect(Object.keys(after.categories)).toEqual(Object.keys(before.categories).filter((c) => c !== CAT));
  for (const [name, channels] of Object.entries(after.categories)) {
    expect(channels, name).toEqual(before.categories[name]);
  }

  // 3. The recipe: one removeCategory op for that name.
  const recipe = await exportRecipe(page);
  expect((JSON.parse(recipe) as { ops: unknown[] }).ops).toEqual([
    { op: "removeCategory", name: CAT, channels: "delete" },
  ]);

  // Replay in a fresh context: the category stays gone and the download matches.
  const fresh = await browser.newContext({ acceptDownloads: true });
  try {
    const page2 = await fresh.newPage();
    await fixClock(page2);
    await mockUpstream(page2);
    await page2.goto("/");
    await page2.getByLabel("Recipe file").setInputFiles({
      name: "deleted.lineup-recipe.json",
      mimeType: "application/json",
      buffer: Buffer.from(recipe),
    });
    await expect(page2.getByTestId("category-Local")).toBeVisible();
    await expect(page2.getByTestId(`category-${CAT}`)).toHaveCount(0);
    expect(withoutDate(await downloadLineup(page2))).toBe(withoutDate(first));
  } finally {
    await fresh.close();
  }
});

test("Undo from the row brings the category back and the download matches the original", async ({
  page,
}) => {
  await fixClock(page);
  await mockUpstream(page);
  await startBoard(page);

  const before = await downloadLineup(page);
  await page.getByRole("button", { name: `Delete ${CAT}`, exact: true }).click();
  await expect(page.getByTestId(`category-${CAT}`)).toHaveCount(0);
  await page.getByRole("button", { name: `Undo delete ${CAT}` }).click();
  await expect(page.getByTestId(`category-${CAT}`)).toBeVisible();
  await expect(page.getByTestId("UndoRow")).toHaveCount(0);
  expect(withoutDate(await downloadLineup(page))).toBe(withoutDate(before));
});
