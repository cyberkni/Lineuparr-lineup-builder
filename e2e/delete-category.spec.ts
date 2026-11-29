// LB-60: the 🗑 Delete button on a base category, in the browser. The category leaves the board and the
// downloaded lineup, and the exported recipe carries the removal so a replay removes it again.
import { expect, test } from "@playwright/test";
import {
  downloadLineup,
  exportRecipe,
  fixClock,
  mockUpstream,
  startBoard,
  withoutDate,
} from "./support/routes.ts";

const CAT = "News";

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

  // 1. The board: click the trash can, keep "Delete N channels", confirm.
  await page.getByRole("button", { name: `Delete ${CAT}`, exact: true }).click();
  const dialog = page.getByTestId("delete-category-dialog");
  await expect(dialog.getByRole("radio", { name: /^Delete \d+ channels?$/ })).toBeChecked();
  await dialog.getByRole("button", { name: "Delete category" }).click();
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
