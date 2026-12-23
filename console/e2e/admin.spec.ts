import { expect, test, type Page } from "@playwright/test";
import { login, MOCK } from "./login";

test.beforeEach(({ request }) => request.get(`${MOCK}/test/reset`));

const sidebar = (page: Page) => page.getByRole("navigation", { name: "অ্যাডমিন" });

/** The CMS is a page of the website, so stand in for it. */
const serveCms = (page: Page) => page.route(/localhost:3199\/admin\/cms/, (route) => route.fulfill({ contentType: "text/html", body: "<h1>CMS</h1>" }));

test("a super admin has every module in one sidebar", async ({ page }) => {
  await login(page, "boss@example.com", undefined, "/admin");
  await expect(page.getByRole("heading", { name: "ওভারভিউ" })).toBeVisible();
  await expect(page.getByText("১,২৩৪")).toBeVisible();
  await expect(sidebar(page).locator("a, button")).toHaveText(["ওভারভিউ", "অর্গানাইজেশন", "ইউজার ও রোল", "সফটওয়্যার অ্যাক্সেস", "অডিট লগ", "BazarOS", "Post Pilot", "ওয়েবসাইট CMS"]);
  await serveCms(page);
  await sidebar(page).getByRole("link", { name: "ওয়েবসাইট CMS" }).click();
  await expect(page.getByRole("heading", { name: "CMS" })).toBeVisible();
});

test("turning an app off and on again is applied and logged", async ({ page }) => {
  await login(page, "boss@example.com", undefined, "/admin/entitlements");
  await page.getByRole("button", { name: "Test Traders: ReachFlow বন্ধ করুন" }).click();
  await expect(page.getByRole("button", { name: "Test Traders: ReachFlow চালু করুন" })).toBeVisible();
  await page.getByRole("link", { name: "Test Traders" }).click();
  await expect(page.getByRole("heading", { name: "Test Traders" })).toBeVisible();
  await expect(page.getByText("Growth")).toBeVisible();
  await page.getByRole("button", { name: "Test Traders: ReachFlow চালু করুন" }).click();
  await expect(page.getByRole("button", { name: "Test Traders: ReachFlow বন্ধ করুন" })).toBeVisible();
  await sidebar(page).getByRole("link", { name: "অডিট লগ" }).click();
  await expect(page.getByRole("list", { name: "অডিট লগ" }).getByRole("listitem")).toContainText(["app.enable", "app.disable"]);
  await page.getByRole("navigation", { name: "কোন লগ" }).getByRole("link", { name: "Post Pilot" }).click();
  await expect(page.getByText("এখানে আর কিছু নেই।")).toBeVisible();
});

test("a super admin makes someone a product admin and takes it back", async ({ page }) => {
  await login(page, "boss@example.com", undefined, "/admin/users");
  await page.getByText("প্রোডাক্ট অ্যাডমিন: নেই").click();
  await page.getByRole("button", { name: "Cashier: ReachFlow অ্যাডমিন করুন" }).click();
  await expect(page.getByRole("button", { name: "Cashier: ReachFlow অ্যাডমিন থেকে সরান" })).toBeVisible();
  await page.getByRole("link", { name: "শুধু টিম" }).click();
  await expect(page).toHaveURL("/admin/users?staff=1");
  await page.getByRole("button", { name: "Cashier: ReachFlow অ্যাডমিন থেকে সরান" }).click();
  await expect(page.getByText("কিছু পাওয়া যায়নি।")).toBeVisible();
});

test("searching finds an organization by name", async ({ page }) => {
  await login(page, "boss@example.com", undefined, "/admin/organizations");
  await page.getByRole("searchbox").fill("nothing like it");
  await page.getByRole("button", { name: "খুঁজুন" }).click();
  await expect(page.getByText("কিছু পাওয়া যায়নি।")).toBeVisible();
  await page.getByRole("searchbox").fill("traders");
  await page.getByRole("button", { name: "খুঁজুন" }).click();
  await expect(page.getByRole("list", { name: "অর্গানাইজেশন" }).getByRole("link")).toHaveCount(1);
});

test("staff see only the panels they were given", async ({ page }) => {
  await page.route(/localhost:3199\/saas\//, (route) => route.fulfill({ contentType: "text/html", body: "product" }));
  await login(page, "rfadmin@example.com", undefined, "/admin/users");
  await expect(page).toHaveURL("/admin");
  await expect(sidebar(page).locator("a, button")).toHaveText(["ওভারভিউ", "ReachFlow"]);
  for (const path of ["/admin/bazaros", "/admin/postpilot", "/admin/organizations"]) {
    await page.goto(path);
    await expect(page).toHaveURL("/admin");
  }
  await sidebar(page).getByRole("link", { name: "ReachFlow" }).click();
  await page.getByRole("button", { name: "আগের অ্যাডমিন" }).click();
  await expect(page).toHaveURL("/saas/reachflow/admin/");
});

test("someone outside the team gets no further, and people with only the CMS go there", async ({ page, context }) => {
  // For the first person the database function is missing too, as before its migration.
  for (const email of ["noadmin@example.com", "cashier@example.com"]) {
    await login(page, email, undefined, "/admin/audit");
    await expect(page.getByRole("heading", { name: "এই পেজ শুধু Rupantorsoft টিমের জন্য" })).toBeVisible();
    await expect(sidebar(page)).toHaveCount(0);
    await context.clearCookies();
  }
  await serveCms(page);
  for (const email of ["client@example.com", "editor@example.com"]) {
    await login(page, email, undefined, "/admin");
    await expect(page).toHaveURL(/\/admin\/cms\/?$/);
    await expect(page.getByRole("heading", { name: "CMS" })).toBeVisible();
    await context.clearCookies();
  }
});

test("logging in returns to a page that this app doesn't serve", async ({ page }) => {
  await serveCms(page);
  await login(page, "boss@example.com", undefined, `/auth/login?next=${encodeURIComponent("/admin/cms/#/users")}`);
  await expect(page).toHaveURL("/admin/cms/#/users");
  await expect(page.getByRole("heading", { name: "CMS" })).toBeVisible();
});
