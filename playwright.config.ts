import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3000);
const BASE_URL = `http://127.0.0.1:${PORT}`;

// Direct Node invocation avoids Windows npx/npm child-process orphaning on teardown.
// Runs against a production build (`npm run build` first) for deterministic output.
// Set E2E_DEV=1 to boot `next dev` instead.
const command = process.env.E2E_DEV
  ? `node ./node_modules/next/dist/bin/next dev -p ${PORT} -H 127.0.0.1`
  : `node ./node_modules/next/dist/bin/next start -p ${PORT} -H 127.0.0.1`;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: process.env.CI ? 2 : 3,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["html", { open: "never" }]],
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
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
