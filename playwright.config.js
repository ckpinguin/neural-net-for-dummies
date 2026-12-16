// Playwright Test configuration for the end-to-end tests in tests/e2e (research R16).
//
// The tests run against the development server (scripts/serve.mjs) in all three browser
// engines, which also covers the cross-browser goal SC-009.

import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  // No retries: the tests are deterministic, and a retry would hide a flaky test.
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:8080",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
  webServer: {
    command: "npm run serve",
    url: "http://localhost:8080",
    reuseExistingServer: !process.env.CI,
  },
});
