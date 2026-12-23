import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { login, MOCK } from "./login";

// ReachFlow's own pages from this repository, on the shared login. Vercel serves them beside this app.
const SITE = join(__dirname, "../..");
const DASHBOARD = "/saas/reachflow/dashboard/";
const supabaseJs = readFileSync(join(__dirname, "../node_modules/@supabase/supabase-js/dist/umd/supabase.js"), "utf8");
const TYPES: Record<string, string> = { html: "text/html", js: "text/javascript", css: "text/css", svg: "image/svg+xml", webp: "image/webp", png: "image/png" };

async function serveSite(context: BrowserContext) {
  await context.route(/^http:\/\/localhost:3199\/(saas|assets)\//, (route) => {
    let file = join(SITE, new URL(route.request().url()).pathname);
    if (statSync(file).isDirectory()) file = join(file, "index.html");
    return route.fulfill({ body: readFileSync(file), contentType: TYPES[file.split(".").pop()!] });
  });
  await context.route("https://esm.sh/**", (route) =>
    route.fulfill({ body: `${supabaseJs}\nexport const createClient = supabase.createClient;`, contentType: "text/javascript", headers: { "access-control-allow-origin": "*" } }));
  await context.route("https://*.supabase.co/**", async (route) => {
    const { pathname, search } = new URL(route.request().url());
    const response = await route.fetch({ url: MOCK + pathname + search });
    await route.fulfill({ response, headers: { ...response.headers(), "access-control-allow-origin": "*" } });
  });
  await context.route("https://fonts.googleapis.com/**", (route) => route.abort());
}

const balance = (page: Page) => page.locator("[data-rf-balance]").first();

test.beforeEach(async ({ request, context }) => {
  await request.get(`${MOCK}/test/reset`);
  await serveSite(context);
});
test.afterEach(({ request }) => request.get(`${MOCK}/test/life?seconds=3600`));

test("a visitor logs in on the shared page and comes back to the page they wanted", async ({ page }) => {
  await login(page, "boss@example.com", undefined, `${DASHBOARD}?platform=facebook`);
  await expect(page).toHaveURL(`${DASHBOARD}?platform=facebook`);
  await expect(balance(page)).toHaveText("৳২৫০.৫০");
  await expect(page.locator("[data-rf-view]")).toBeVisible();
  await page.locator("[data-rf-profile-toggle]").click();
  await expect(page.locator("#rf-account-menu")).toContainText("boss@example.com");
});

test("one login opens ReachFlow from the console, and its old session is removed", async ({ page }) => {
  await login(page, "boss@example.com");
  await page.evaluate(() => localStorage.setItem("reachflow-auth", "old"));
  await page.getByRole("button", { name: "ReachFlow ওপেন করুন" }).click();
  await expect(page).toHaveURL(DASHBOARD);
  await expect(balance(page)).toHaveText("৳২৫০.৫০");
  expect(await page.evaluate(() => localStorage.getItem("reachflow-auth"))).toBeNull();
});

test("the old login page leads to the shared one", async ({ page }) => {
  await page.goto("/saas/reachflow/login/?next=/saas/reachflow/wallet/");
  await expect(page).toHaveURL("/auth/login?next=%2Fsaas%2Freachflow%2Fwallet%2F");
  await page.goto("/saas/reachflow/login/?mode=signup&next=https://evil.example/");
  await expect(page).toHaveURL("/auth/signup?next=%2Fsaas%2Freachflow%2Fdashboard%2F");
});

test("logging out in one tab closes the others when they are looked at", async ({ page, context }) => {
  await login(page, "boss@example.com", undefined, DASHBOARD);
  await expect(balance(page)).toHaveText("৳২৫০.৫০");
  const other = await context.newPage();
  await other.goto(DASHBOARD);
  await other.locator("[data-rf-profile-toggle]").click();
  await other.locator("[data-rf-signout]").click();
  await expect(other).toHaveURL("/auth/login");
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page).toHaveURL(`/auth/login?next=${encodeURIComponent(DASHBOARD)}`);
});

test("ReachFlow and the console can renew the session at the same moment", async ({ page, context, request }) => {
  const count = () => request.get(`${MOCK}/test/renewals`).then((r) => r.json());
  await request.get(`${MOCK}/test/life?seconds=30`);
  await login(page, "boss@example.com");
  await expect(page).toHaveURL("/app");
  const before = await count();
  // Every one of these finds a token that is about to end.
  const shop = await context.newPage();
  const wallet = await context.newPage();
  const consoleTab = await context.newPage();
  await Promise.all([shop.goto(DASHBOARD), wallet.goto("/saas/reachflow/wallet/"), consoleTab.goto("/app"), page.reload()]);
  await expect(balance(shop)).toHaveText("৳২৫০.৫০");
  await expect(balance(wallet)).toHaveText("৳২৫০.৫০");
  const after = await count();
  expect(after.renewals - before.renewals).toBeGreaterThan(3);
  expect(after.reuses, "the renewals really met").toBeGreaterThan(before.reuses);

  await request.get(`${MOCK}/test/life?seconds=3600`);
  for (const tab of [shop, wallet, consoleTab, page]) {
    await tab.reload();
    await expect(tab).not.toHaveURL(/\/auth\//);
  }
  await expect(balance(shop)).toHaveText("৳২৫০.৫০");
});

test("ReachFlow is closed for a customer it was turned off for", async ({ page }) => {
  await login(page, "closed@example.com", undefined, DASHBOARD);
  await expect(page.getByText("ReachFlow এখন আপনার জন্য বন্ধ আছে")).toBeVisible();
  await expect(page.locator("[data-rf-view]")).toBeHidden();
});

test("the switch gives ReachFlow its own login back", async ({ page, context }) => {
  await context.route("**/assets/js/reachflow/core.js", (route) =>
    route.fulfill({ body: readFileSync(join(SITE, "assets/js/reachflow/core.js"), "utf8").replace("SHARED_SESSION = true", "SHARED_SESSION = false"), contentType: "text/javascript" }));
  await page.goto(DASHBOARD);
  await expect(page).toHaveURL(`/saas/reachflow/login/?next=${encodeURIComponent(DASHBOARD)}`);
  await page.locator("[name=email]").fill("boss@example.com");
  await page.locator("[name=password]").fill("correct-horse");
  await page.locator("[data-submit]").click();
  await expect(page).toHaveURL(DASHBOARD);
  await expect(balance(page)).toHaveText("৳২৫০.৫০");
});
