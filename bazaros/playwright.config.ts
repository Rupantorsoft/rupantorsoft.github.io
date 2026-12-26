import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests against a running app and the local Supabase stack (with the demo seed):
 *   npm run db:start && npm run build && npm run start   # then, in another terminal:
 *   npm run e2e
 * Build with NEXT_PUBLIC_SHARED_SESSION=off: the tests use BazarOS's own login pages, not the console's.
 * Set E2E_BASE_URL to test another server.
 *
 * Billing tests (e2e/phase5.spec.ts) run against e2e/mock-gateway.mjs, which Playwright starts on
 * 127.0.0.1:4010. Start the app with these TEST-ONLY gateway settings (not real keys) plus the local
 * SUPABASE_SERVICE_ROLE_KEY from `npx supabase status -o env`:
 *   BKASH_BASE_URL=http://127.0.0.1:4010/bkash BKASH_APP_KEY=e2e-app-key BKASH_APP_SECRET=e2e-app-secret \
 *   BKASH_USERNAME=e2e-user BKASH_PASSWORD=e2e-pass \
 *   RUPANTORPAY_BASE_URL=http://127.0.0.1:4010/rupantorpay RUPANTORPAY_API_KEY=e2e-rupantorpay-key \
 *   SSLCOMMERZ_BASE_URL=http://127.0.0.1:4010/sslc SSLCOMMERZ_STORE_ID=e2e-store SSLCOMMERZ_STORE_PASSWORD=e2e-store-pass \
 *   SUPABASE_SERVICE_ROLE_KEY=… npm run start
 * Without them the billing tests skip themselves.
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
  webServer: {
    command: "node e2e/mock-gateway.mjs",
    url: "http://127.0.0.1:4010/health",
    reuseExistingServer: true,
    stdout: "ignore",
  },
});
