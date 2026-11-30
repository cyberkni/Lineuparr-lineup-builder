import { expect, test } from "@playwright/test";
import { addRegion, fixClock, mockUpstream, startBoard } from "./support/routes.ts";

// Regenerates docs/screenshot.png for the README. Skipped unless SCREENSHOT=1, so CI never runs it:
//   SCREENSHOT=1 PW_CHROMIUM_PATH=... npm run test:e2e -- e2e/screenshot.spec.ts --trace off
// The raw capture is about 580 KB; it was reduced to a 96-colour palette (under 500 KB) before commit:
//   python3 -I -c "from PIL import Image; Image.open('docs/screenshot.png').convert('RGB').quantize(colors=96, dither=Image.Dither.NONE).save('docs/screenshot.png', optimize=True)"
test.skip(process.env.SCREENSHOT !== "1", "set SCREENSHOT=1 to regenerate docs/screenshot.png");
test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

test("screenshot: board with the regions drawer open", async ({ page }) => {
  await fixClock(page);
  await mockUpstream(page);
  await startBoard(page);
  await addRegion(page, "07036");
  const card = page.getByTestId("RegionsDrawer").getByTestId("RegionCard").first();
  await card.getByRole("button", { name: "No Spanish" }).click();
  await expect(page.getByTestId("RegionsDrawer")).toBeVisible();
  await page.screenshot({ path: "docs/screenshot.png" });
});
