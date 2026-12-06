import { defineConfig, devices } from "@playwright/test";
import { APP_URL } from "./playwright.config.ts";

const CI = Boolean(process.env.CI);

const chromiumLaunch = process.env.PW_CHROMIUM_EXECUTABLE
  ? { executablePath: process.env.PW_CHROMIUM_EXECUTABLE }
  : {};

/**
 * The PDF fidelity suite (docs/TESTING.md, "PDF fidelity"): `npm run golden`. It runs against
 * the production build, in Chromium only: what is compared is the PDF against the canvas of
 * the same browser, and one browser is enough to draw both.
 */
export default defineConfig({
  testDir: "tests/golden",
  testMatch: /(golden|defects)\.spec\.ts/,
  outputDir: "test-results/golden",
  fullyParallel: true,
  forbidOnly: CI,
  retries: 0,
  reporter: CI ? [["github"], ["list"]] : [["list"]],
  timeout: 120_000,
  expect: { timeout: 15_000 },
  globalSetup: "./tests/golden/report.ts",
  globalTeardown: "./tests/golden/reportIndex.ts",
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
      name: "golden",
      use: { ...devices["Desktop Chrome"], launchOptions: chromiumLaunch },
    },
  ],
});
