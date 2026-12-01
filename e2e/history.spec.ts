// LB-72: the Edit history panel, in the browser. Removing an early step brings its category back, and
// the download then matches one made by doing only the other edits.
import { expect, test, type Page } from "@playwright/test";
import { downloadLineup, fixClock, mockUpstream, renameCategory, startBoard, withoutDate } from "./support/routes.ts";

async function setup(page: Page): Promise<void> {
  await fixClock(page);
  await mockUpstream(page);
  await startBoard(page);
}

test("removing the first of three edits restores that category; the download matches doing only the others", async ({
  page,
  browser,
}) => {
  await setup(page);
  await page.getByRole("button", { name: "Delete Kids", exact: true }).click();
  await page.getByRole("button", { name: "Delete Faith", exact: true }).click();
  await renameCategory(page, "Music", "Tunes");
  await expect(page.getByTestId("category-Kids")).toHaveCount(0);

  const history = page.getByTestId("HistoryPanel");
  await history.getByText("Edit history (3 steps)").click();
  await history.getByRole("button", { name: /^Remove step 1: Delete category "Kids"/ }).click();
  await expect(page.getByTestId("category-Kids")).toBeVisible();
  await expect(page.getByTestId("category-Faith")).toHaveCount(0);
  await expect(page.getByTestId("category-Tunes")).toBeVisible();
  const got = await downloadLineup(page);

  const fresh = await browser.newContext({ acceptDownloads: true });
  try {
    const page2 = await fresh.newPage();
    await setup(page2);
    await page2.getByRole("button", { name: "Delete Faith", exact: true }).click();
    await renameCategory(page2, "Music", "Tunes");
    expect(withoutDate(got)).toBe(withoutDate(await downloadLineup(page2)));
  } finally {
    await fresh.close();
  }
});
