import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const FIXTURES = join(process.cwd(), "tests", "fixtures");
const json = (body: string) => ({ status: 200, contentType: "application/json", body });
const read = (...p: string[]) => readFileSync(join(FIXTURES, ...p), "utf8");

/** Serve tests/fixtures for every remote host, let localhost through, fail anything else. */
async function mockNetwork(page: Page): Promise<void> {
  const sha = (JSON.parse(read("SOURCE.json")) as { lineuparrSha: string }).lineuparrSha;
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === "localhost" || url.hostname === "127.0.0.1") return route.continue();
    if (url.hostname === "api.github.com") {
      if (url.pathname.endsWith("/contents/Lineuparr")) {
        return route.fulfill(json(read("lineuparr", "contents.json")));
      }
      if (url.pathname.endsWith("/commits")) return route.fulfill(json(JSON.stringify([{ sha }])));
    }
    if (url.hostname === "raw.githubusercontent.com") {
      const file = url.pathname.split("/").pop() ?? "";
      try {
        return await route.fulfill(json(read("lineuparr", file)));
      } catch {
        return route.fulfill({ status: 404, body: "Not Found" });
      }
    }
    if (url.hostname === "iptv-org.github.io") {
      if (url.pathname.endsWith("/channels.json")) return route.fulfill(json(read("iptv", "channels.json")));
      if (url.pathname.endsWith("/feeds.json")) return route.fulfill(json(read("iptv", "feeds.json")));
    }
    throw new Error(`Unmocked request: ${url.href}`);
  });
}

async function openEditor(page: Page): Promise<void> {
  await mockNetwork(page);
  await page.goto("/");
  await page.getByRole("button", { name: /US Verizon FIOS$/ }).click();
  await expect(page.getByTestId("LineupBoard")).toBeVisible();
  await page.getByRole("button", { name: "+ Add region" }).click();
  await page.getByLabel("Zip code").fill("07036");
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByTestId("RegionCard").first()).toBeVisible();
}

const noHorizontalScroll = (page: Page) =>
  page.evaluate<boolean>("document.documentElement.scrollWidth <= document.documentElement.clientWidth");

test.describe("layout", () => {
  test("desktop 1280x800: board left, drawer right, sticky top bar, no horizontal scroll", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openEditor(page);
    const board = (await page.getByTestId("LineupBoard").boundingBox())!;
    const drawer = (await page.getByTestId("RegionsDrawer").boundingBox())!;
    expect(drawer.x).toBeGreaterThanOrEqual(board.x + board.width - 1);
    await page.evaluate("window.scrollTo(0, document.documentElement.scrollHeight)");
    const top = (await page.getByTestId("TopBar").boundingBox())!;
    expect(top.y).toBeGreaterThanOrEqual(-1);
    expect(top.y + top.height).toBeLessThanOrEqual(800);
    expect(await noHorizontalScroll(page)).toBe(true);
  });

  test("mobile 375x812: drawer below board, no horizontal scroll", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await openEditor(page);
    const board = (await page.getByTestId("LineupBoard").boundingBox())!;
    const drawer = (await page.getByTestId("RegionsDrawer").boundingBox())!;
    expect(drawer.y).toBeGreaterThanOrEqual(board.y + board.height - 1);
    expect(await noHorizontalScroll(page)).toBe(true);
  });

  test("start screen at 375x812 has no horizontal scroll", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await mockNetwork(page);
    await page.goto("/");
    await expect(page.getByRole("button", { name: /US Verizon FIOS$/ })).toBeVisible();
    expect(await noHorizontalScroll(page)).toBe(true);
  });

  test("download dialog sits inside the viewport and the backdrop covers it", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openEditor(page);
    await page.getByRole("button", { name: "Download lineup" }).click();
    const dialog = (await page.getByRole("dialog").boundingBox())!;
    expect(dialog.x).toBeGreaterThanOrEqual(0);
    expect(dialog.y).toBeGreaterThanOrEqual(0);
    expect(dialog.x + dialog.width).toBeLessThanOrEqual(1280);
    expect(dialog.y + dialog.height).toBeLessThanOrEqual(800);
    const back = (await page.locator(".modal-backdrop").boundingBox())!;
    expect(back).toMatchObject({ x: 0, y: 0, width: 1280, height: 800 });
  });

  test("an element with the hidden attribute has a zero-size box", async ({ page }) => {
    await openEditor(page);
    const hidden = page.locator('[data-testid="NeedsAttention"][hidden]');
    await expect(hidden).toHaveCount(1);
    expect(await hidden.boundingBox()).toBeNull();
    await expect(hidden).toHaveCSS("display", "none");
  });

  test("a keyboard-focused top-bar button shows a focus ring", async ({ page }) => {
    await openEditor(page);
    const btn = page.getByTestId("TopBar").getByRole("button", { name: "Import recipe" });
    await btn.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(btn).toBeFocused();
    const ring = await page.evaluate<{ style: string; shadow: string }>(
      "(() => { const s = getComputedStyle(document.activeElement); return { style: s.outlineStyle, shadow: s.boxShadow }; })()",
    );
    expect(ring.style !== "none" || ring.shadow !== "none").toBe(true);
  });

  test("dark mode changes the body background", async ({ page }) => {
    await mockNetwork(page);
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/");
    const bg = () => page.evaluate<string>("getComputedStyle(document.body).backgroundColor");
    const light = await bg();
    await page.emulateMedia({ colorScheme: "dark" });
    expect(await bg()).not.toBe(light);
  });
});
