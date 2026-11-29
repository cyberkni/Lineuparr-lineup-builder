import { expect, test } from "@playwright/test";

// Smoke test for the served image (docker.yml sets BASE_URL to the container).
// Self-contained on purpose: it does not use the journey helpers.
const BASE_URL = process.env.BASE_URL;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const ALLOWED_HOSTS = new Set([
  "api.github.com",
  "raw.githubusercontent.com",
  "iptv-org.github.io",
]);

test.describe("docker image smoke", () => {
  test.skip(!BASE_URL, "BASE_URL is not set; point it at the running container (see docker.yml)");

  test("serves the app and only reaches the allowed hosts", async ({ page }) => {
    const reachable = await fetch(new URL("/", BASE_URL)).then(
      () => true,
      () => false,
    );
    test.skip(!reachable, `nothing answers at ${BASE_URL}; the container is not running`);

    // Every non-local request is recorded and aborted, so nothing leaves the test.
    const hosts = new Set<string>();
    await page.route("**/*", (route) => {
      const { hostname } = new URL(route.request().url());
      if (LOCAL_HOSTS.has(hostname)) return route.continue();
      hosts.add(hostname);
      return route.abort();
    });

    await page.goto("/");
    await expect(page.getByTestId("StartScreen")).toBeVisible();
    // The base picker on the start screen: the base lineup list is loaded from GitHub.
    await expect(page.getByRole("heading", { name: "Start from a base lineup" })).toBeVisible();
    await page.waitForLoadState("networkidle");

    expect([...hosts].filter((h) => !ALLOWED_HOSTS.has(h))).toEqual([]);
  });
});
