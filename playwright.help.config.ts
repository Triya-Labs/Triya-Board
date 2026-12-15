import { defineConfig, devices } from "@playwright/test";
import { APP_URL } from "./playwright.config.ts";

const CI = Boolean(process.env.CI);

/** Lets a machine with its own Chromium point Playwright at it, as in playwright.config.ts. */
const chromiumLaunch = process.env.PW_CHROMIUM_EXECUTABLE
  ? { executablePath: process.env.PW_CHROMIUM_EXECUTABLE }
  : {};

/**
 * The help page's pictures (HELP-4): `npm run help:shots` builds the app and takes them in
 * Chromium, at twice the pixels of a 1280 × 800 window, into help/images/. Not a test suite:
 * nothing here runs in CI. Run it again whenever a screen the help page shows has changed.
 */
export default defineConfig({
  testDir: "tests/help",
  testMatch: /shots\.spec\.ts/,
  outputDir: "test-results/help",
  fullyParallel: true,
  forbidOnly: CI,
  retries: 0,
  reporter: [["list"]],
  timeout: 420_000,
  expect: { timeout: 20_000 },
  use: {
    baseURL: APP_URL,
    serviceWorkers: "allow",
    trace: "off",
  },
  webServer: [
    {
      command: "npm run preview",
      url: APP_URL,
      reuseExistingServer: !CI,
      stdout: "ignore",
    },
  ],
  projects: [
    {
      name: "help",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1280, height: 800 },
        deviceScaleFactor: 2,
        launchOptions: chromiumLaunch,
      },
    },
  ],
});
