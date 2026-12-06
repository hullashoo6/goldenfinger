import { defineConfig, devices } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Shared with tests/e2e/serve.ts so QA tests can read private reference data straight from the database file.
process.env.GF_E2E_DB ??= join(tmpdir(), "goldenfinger-e2e.db");

/**
 * Real-browser end-to-end tests against the real control and world apps (tests/e2e/serve.ts
 * starts both on fixed ports with a fresh temporary database).
 */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  fullyParallel: false,
  workers: 2,
  retries: 0,
  reporter: [["list"], ["json", { outputFile: "test-results/e2e-results.json" }]],
  use: { baseURL: "http://127.0.0.1:8797", trace: "retain-on-failure" },
  webServer: {
    command: "node --disable-warning=ExperimentalWarning tests/e2e/serve.ts",
    url: "http://127.0.0.1:8797/healthz",
    reuseExistingServer: false,
    timeout: 60_000,
    env: { NODE_ENV: "test" },
  },
  projects: [
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile-chromium", use: { ...devices["Pixel 7"] }, testMatch: /mobile\.spec\.ts/ },
  ],
});
