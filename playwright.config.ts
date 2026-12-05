import { defineConfig, devices } from "@playwright/test";

const CI = Boolean(process.env.CI);

export const APP_URL = "http://localhost:4173";
export const BENCH_URL = "http://localhost:4174";

/**
 * Lets a machine with its own Chromium point Playwright at it. Not used in CI, where
 * `playwright install` provides the matching browser.
 */
const chromiumLaunch = process.env.PW_CHROMIUM_EXECUTABLE
  ? { executablePath: process.env.PW_CHROMIUM_EXECUTABLE }
  : {};

/**
 * End-to-end tests run against the production build (docs/TESTING.md). `npm run e2e` builds the
 * app and the bench page first; the two preview servers below then serve them.
 */
export default defineConfig({
  testDir: "tests/e2e",
  outputDir: "test-results",
  fullyParallel: true,
  forbidOnly: CI,
  retries: 0,
  reporter: CI ? [["github"], ["list"], ["html", { open: "never" }]] : [["list"]],
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: APP_URL,
    serviceWorkers: "allow",
    trace: "off",
    screenshot: "only-on-failure",
  },
  webServer: [
    {
      command: "npm run preview",
      url: APP_URL,
      reuseExistingServer: !CI,
      stdout: "ignore",
    },
    {
      command: "npm run preview:bench",
      url: BENCH_URL,
      reuseExistingServer: !CI,
      stdout: "ignore",
    },
  ],
  projects: [
    {
      name: "chromium",
      testIgnore: /perf\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], launchOptions: chromiumLaunch },
    },
    {
      name: "webkit-ipad",
      testIgnore: /perf\.spec\.ts/,
      use: { ...devices["iPad (gen 7)"] },
    },
    {
      // The start-up comparison (PERF-1). It runs after the other projects have finished, on its
      // own, so that parallel tests do not disturb the timings.
      name: "perf",
      testMatch: /perf\.spec\.ts/,
      dependencies: ["chromium", "webkit-ipad"],
      use: { ...devices["Desktop Chrome"], launchOptions: chromiumLaunch },
    },
  ],
});
