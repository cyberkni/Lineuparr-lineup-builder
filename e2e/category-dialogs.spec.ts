// LB-68: the category dialogs (Add, Remove Spanish; Delete is an undo row since LB-70) open over the page, not under the bottom
// toolbar. Each one sits fully inside a 1280x800 viewport, inside the modal backdrop, and the page does
// not scroll when it opens.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { fixClock, mockUpstream, startBoard } from "./support/routes.ts";

const VIEWPORT = { width: 1280, height: 800 };

// The e2e tsconfig has no DOM lib, so read window.scrollY through globalThis.
const scrollY = (page: Page): Promise<number> =>
  page.evaluate(() => (globalThis as unknown as { scrollY: number }).scrollY);

async function expectInViewport(page: Page, dialog: Locator): Promise<void> {
  await expect(dialog).toBeVisible();
  const box = (await dialog.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(VIEWPORT.width);
  expect(box.y + box.height).toBeLessThanOrEqual(VIEWPORT.height);
  // The dialog is a child of the fixed backdrop, not of the page flow.
  await expect(page.locator(".modal-backdrop").getByRole("dialog").first()).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize(VIEWPORT);
  await fixClock(page);
  await mockUpstream(page);
  await startBoard(page);
});

test("+ Add category (top) opens over the page, and the page does not scroll", async ({ page }) => {
  const before = await scrollY(page);
  await page.getByTestId("add-category-top").click();
  await expectInViewport(page, page.getByRole("dialog", { name: "Add category" }));
  expect(await scrollY(page)).toBe(before);
});

test("Remove Spanish categories opens over the page, and the page does not scroll", async ({ page }) => {
  const before = await scrollY(page);
  await page.getByTestId("remove-spanish").click();
  await expectInViewport(page, page.getByTestId("remove-spanish-dialog"));
  expect(await scrollY(page)).toBe(before);
});
