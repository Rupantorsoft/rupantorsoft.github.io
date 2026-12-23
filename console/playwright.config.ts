import { defineConfig } from "@playwright/test";

const AUTH_PORT = 4599;
const APP_PORT = 3199;

// Runs the built app against e2e/mock-auth.mts, a small stand-in for Supabase Auth. Run `npm run build` first.
export default defineConfig({
  testDir: "e2e",
  workers: 1,
  use: {
    baseURL: `http://localhost:${APP_PORT}`,
    // Set CHROMIUM_PATH to use an installed browser instead of Playwright's own download.
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
  },
  webServer: [
    { command: `node e2e/mock-auth.mts ${AUTH_PORT}`, port: AUTH_PORT },
    {
      command: `npx next start -p ${APP_PORT}`,
      port: APP_PORT,
      env: { SITE_URL: `http://localhost:${APP_PORT}`, SUPABASE_URL: `http://localhost:${AUTH_PORT}`, SUPABASE_ANON_KEY: "test-anon-key" },
    },
  ],
});
