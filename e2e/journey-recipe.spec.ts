import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import {
  BOARD_BASE_FILE,
  addCategoryTop,
  addRegion,
  copyChannelTo,
  downloadLineup,
  exportRecipe,
  fixClock,
  mockUpstream,
  renameCategory,
  startBoard,
  withoutDate,
} from "./support/routes.ts";

const VARIANT = readFileSync(
  fileURLToPath(new URL(`../tests/fixtures/lineuparr/variants/${BOARD_BASE_FILE}`, import.meta.url)),
  "utf8",
);

const OLD_SHA = "1".repeat(40);
const NEW_SHA = "f".repeat(40);
const RECIPE_URL = "https://recipes.example.test/shared.lineup-recipe.json";

/** A few edits and a region, so the recipe has ops, a region and rules. */
async function buildEditedBoard(page: Page): Promise<void> {
  await startBoard(page);
  await renameCategory(page, "Local", "NJ Locals");
  await addCategoryTop(page, "Favorites");
  await copyChannelTo(page, "Sports", "ESPN", "Favorites");
  await addRegion(page, "07036");
  await page.getByTestId("RegionsDrawer").getByRole("button", { name: "No Spanish" }).click();
}

async function importRecipeFile(page: Page, text: string): Promise<void> {
  await page.getByLabel("Recipe file").setInputFiles({
    name: "shared.lineup-recipe.json",
    mimeType: "application/json",
    buffer: Buffer.from(text),
  });
}

test("recipe restore: a new browser context rebuilds the same lineup from the exported recipe", async ({
  page,
  browser,
}) => {
  await fixClock(page);
  await mockUpstream(page);
  await buildEditedBoard(page);
  const first = await downloadLineup(page);
  const recipe = await exportRecipe(page);

  const fresh = await browser.newContext({ acceptDownloads: true });
  try {
    const page2 = await fresh.newPage();
    // Empty storage in the new context: nothing to autosave-restore, so the start screen shows.
    await fixClock(page2);
    await mockUpstream(page2);
    await page2.goto("/");
    await expect(page2.getByTestId("StartScreen")).toBeVisible();
    await importRecipeFile(page2, recipe);
    await expect(page2.getByTestId("category-NJ Locals")).toBeVisible();
    await expect(page2.getByTestId("RegionCard")).toHaveCount(1);
    const second = await downloadLineup(page2);
    expect(withoutDate(second)).toBe(withoutDate(first));
  } finally {
    await fresh.close();
  }
});

test("recipe restore: a newer upstream base without a targeted channel shows the banner and the stale op", async ({
  page,
  browser,
}) => {
  test.skip(process.env.LIVE === "1", "fixture-served");
  await fixClock(page);
  await mockUpstream(page);
  await buildEditedBoard(page);
  const recipe = JSON.parse(await exportRecipe(page)) as { base: { sha?: string } };
  recipe.base.sha = OLD_SHA;

  const fresh = await browser.newContext({ acceptDownloads: true });
  try {
    const page2 = await fresh.newPage();
    await fixClock(page2);
    await mockUpstream(page2, {
      latestSha: NEW_SHA,
      rawOverrides: { [`${NEW_SHA}/Lineuparr/${BOARD_BASE_FILE}`]: VARIANT },
    });
    await page2.goto("/");
    await importRecipeFile(page2, JSON.stringify(recipe));
    await expect(page2.getByTestId("BaseUpdatedBanner")).toBeVisible();
    const attention = page2.getByTestId("NeedsAttention");
    await expect(attention).toBeVisible();
    await expect(attention).toContainText('Copy "ESPN" from Sports to Favorites');
    await expect(attention.getByRole("listitem")).toHaveCount(1);
  } finally {
    await fresh.close();
  }
});

test("recipe restore: reload restores the autosaved state", async ({ page }) => {
  await fixClock(page);
  await mockUpstream(page);
  await buildEditedBoard(page);
  await expect(page.getByTestId("channel-Favorites-ESPN")).toBeVisible();

  // Autosave is debounced: wait until the last edit (the No Spanish rules) has reached storage.
  await expect
    .poll(() =>
      page.evaluate(() => {
        const store = (globalThis as unknown as { localStorage: { getItem(k: string): string | null } })
          .localStorage;
        const raw = store.getItem("lineup-builder:recipe");
        const saved = raw ? (JSON.parse(raw) as { regions?: { rules: unknown[] }[] }) : null;
        return (saved?.regions?.[0]?.rules.length ?? 0) > 0;
      }),
    )
    .toBe(true);

  await page.reload();
  await expect(page.getByTestId("category-NJ Locals")).toBeVisible();
  await expect(page.getByTestId("channel-Favorites-ESPN")).toBeVisible();
  await expect(page.getByTestId("RegionCard")).toHaveCount(1);
  await expect(page.getByTestId("StartScreen")).toHaveCount(0);
});

test("recipe restore: ?recipe=<url> loads a shared recipe in one step", async ({ page, browser }) => {
  test.skip(process.env.LIVE === "1", "fixture-served");
  await fixClock(page);
  await mockUpstream(page);
  await buildEditedBoard(page);
  const recipe = await exportRecipe(page);
  const expected = await downloadLineup(page);

  const fresh = await browser.newContext({ acceptDownloads: true });
  try {
    const page2 = await fresh.newPage();
    await fixClock(page2);
    await mockUpstream(page2, { files: { [RECIPE_URL]: recipe } });
    await page2.goto(`/?recipe=${encodeURIComponent(RECIPE_URL)}`);
    await expect(page2.getByTestId("category-NJ Locals")).toBeVisible();
    await expect(page2.getByTestId("channel-Favorites-ESPN")).toBeVisible();
    await expect(page2.getByTestId("RegionCard")).toHaveCount(1);
    expect(withoutDate(await downloadLineup(page2))).toBe(withoutDate(expected));
  } finally {
    await fresh.close();
  }
});
