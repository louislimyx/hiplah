import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);
const BASE_URL = `http://127.0.0.1:${PORT}`;

// Runs against a production build (`npm run build` first) for deterministic output.
// Set E2E_DEV=1 to boot `next dev` instead. An already-running server is reused.
const command = process.env.E2E_DEV
  ? `npx next dev -p ${PORT} -H 127.0.0.1`
  : `npx next start -p ${PORT} -H 127.0.0.1`;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: process.env.CI ? 2 : 4,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  outputDir: "test-results",
  use: {
    baseURL: BASE_URL,
    trace: "off",
    contextOptions: { reducedMotion: "reduce" },
    serviceWorkers: "block",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
  webServer: {
    command,
    url: BASE_URL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
