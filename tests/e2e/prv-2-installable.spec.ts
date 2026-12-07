import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { chromium } from "@playwright/test";
import { APP_URL } from "../../playwright.config.ts";
import { openEditor } from "./canvas.ts";
import { expect, test, watchEgress } from "./fixtures.ts";

/**
 * PRV-2: the production build is installable. Lighthouse dropped its PWA audits in version 12;
 * what they checked is what Chrome itself reports through the DevTools protocol, which is what
 * this asks. It needs Chromium.
 */
test.describe("PRV-2: the app can be installed", () => {
  test("Chrome finds nothing in the way of installing it", async ({ browserName }) => {
    test.skip(browserName !== "chromium", "Chrome's own installability check");
    // Chrome never installs from a private window, and every test context is one; so this test
    // runs in a profile of its own on disk, with the egress guard on it as everywhere else.
    const profile = await mkdtemp(join(tmpdir(), "triya-install-"));
    const context = await chromium.launchPersistentContext(profile, {
      baseURL: APP_URL,
      viewport: { width: 1280, height: 800 },
      ...(process.env.PW_CHROMIUM_EXECUTABLE
        ? { executablePath: process.env.PW_CHROMIUM_EXECUTABLE }
        : {}),
    });
    const egress = await watchEgress(context, APP_URL);
    const page = context.pages()[0] ?? (await context.newPage());
    try {
      await checkInstallable(page);
      expect(egress.violations).toEqual([]);
    } finally {
      await context.close();
      await rm(profile, { recursive: true, force: true });
    }
  });
});

/** Opens the app in the page and asks Chrome whether it could be installed. */
async function checkInstallable(page: Page): Promise<void> {
  await openEditor(page);
  // Installing needs a service worker in control of the page; it is registered once start-up
  // is over.
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
    .toBe(true);

  const devtools = await page.context().newCDPSession(page);
  const manifest = await devtools.send("Page.getAppManifest");
  expect(manifest.url).toMatch(/\/manifest\.webmanifest$/);
  expect(manifest.errors).toEqual([]);

  await expect
    .poll(async () => (await devtools.send("Page.getInstallabilityErrors")).installabilityErrors)
    .toEqual([]);

  // The manifest as served: installable as an app of its own, with the quick sketch shortcut.
  const served = JSON.parse(manifest.data ?? "{}") as {
    display: string;
    icons: { sizes: string; purpose?: string }[];
    shortcuts: { url: string }[];
  };
  expect(served.display).toBe("standalone");
  expect(served.icons.some((icon) => icon.purpose === "maskable")).toBe(true);
  expect(served.shortcuts.map((shortcut) => shortcut.url)).toEqual(["/?action=quick-sketch"]);
}
