import { defineConfig, devices } from "@playwright/test";

/** Runs capture.spec.ts against the Phase 2 build on a port of its own. See capture.spec.ts. */
export default defineConfig({
  testDir: ".",
  testMatch: /capture\.spec\.ts/,
  use: {
    baseURL: "http://localhost:4190",
    ...devices["Desktop Chrome"],
    launchOptions: process.env.PW_CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.PW_CHROMIUM_EXECUTABLE }
      : {},
  },
  webServer: {
    command: "npx vite preview --port 4190 --strictPort",
    url: "http://localhost:4190",
    cwd: "../..",
    reuseExistingServer: false,
  },
});
