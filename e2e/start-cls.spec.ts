import { expect, test, type Route } from "@playwright/test";
import { mockUpstream } from "./support/routes.ts";

/** Sums layout-shift scores not caused by input into `window.__cls` (string: e2e has no DOM types). */
const OBSERVE_CLS = `
  window.__cls = 0;
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) if (!e.hadRecentInput) window.__cls += e.value;
  }).observe({ type: "layout-shift", buffered: true });
`;

for (const [width, height] of [
  [375, 812],
  [1280, 800],
] as const) {
  test(`start screen ${width}x${height}: no layout shift when the base list arrives`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(OBSERVE_CLS);
    await mockUpstream(page);

    // Hold the contents listing until the loading state is on screen; release it from the test.
    let held: Route | null = null;
    let release!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));
    await page.route(/api\.github\.com\/repos\/.+\/contents\/Lineuparr/, async (route) => {
      held = route;
      await released;
      await route.fallback();
    });

    await page.goto("/");
    await expect(page.getByText("Loading base lineups…")).toBeVisible();
    await expect.poll(() => held !== null).toBe(true);
    const importCard = page.getByRole("heading", { name: "Import recipe" });
    const before = (await importCard.boundingBox())!.y;

    release();
    await expect(page.getByRole("button", { name: "US Verizon FIOS All 11743", exact: true })).toBeVisible();
    // Let the browser deliver the layout-shift entries for the frame that showed the list.
    await page.evaluate("new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))");

    expect((await importCard.boundingBox())!.y).toBe(before);
    expect(await page.evaluate<number>("window.__cls")).toBeLessThan(0.01);
  });
}
