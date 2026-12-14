import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests against a running app and the local Supabase stack (with the demo seed):
 *   npm run db:start && npm run build && npm run start   # then, in another terminal:
 *   npm run e2e
 * Set E2E_BASE_URL to test another server.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "off",
    locale: "en-US",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
