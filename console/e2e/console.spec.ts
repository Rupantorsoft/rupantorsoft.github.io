import { expect, test, type Page } from "@playwright/test";
import { login, MOCK } from "./login";

test.beforeEach(({ request }) => request.get(`${MOCK}/test/reset`));

const switcher = (page: Page) => page.locator("details");
const row = (page: Page, email: string) => page.getByRole("list", { name: "টিমের সদস্য" }).getByRole("listitem").filter({ hasText: email });

/** Products aren't part of this app, so stop at the address the browser is sent to. */
async function catchProducts(page: Page) {
  const visited: string[] = [];
  await page.route(/localhost:3199\/(saas|postpilot)\//, (route) => {
    visited.push(route.request().url());
    return route.fulfill({ contentType: "text/html", body: "product" });
  });
  return visited;
}

test("a signed-out visitor logs in first and comes back to the page they wanted", async ({ page, request }) => {
  await login(page, "boss@example.com", undefined, "/app/settings/billing");
  await expect(page).toHaveURL("/app/settings/billing");
  const response = await request.post("/app/open/bazaros", { headers: { origin: "http://localhost:3199" } });
  expect(response.status()).toBe(401);
});

test("the App Switcher lists only the organization's apps", async ({ page }) => {
  await login(page, "boss@example.com");
  await switcher(page).locator("summary").click();
  await expect(switcher(page).getByRole("button")).toHaveText(["BazarOS", "ReachFlow"]);
  await page.keyboard.press("Escape");
  await expect(switcher(page).getByRole("button", { name: "BazarOS" })).toBeHidden();
  await expect(page.getByRole("button", { name: "BazarOS ওপেন করুন" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Post Pilot শুরু করুন" })).toBeVisible();
});

test("each product opens with a session of its own", async ({ page }) => {
  const visited = await catchProducts(page);
  await login(page, "boss@example.com");
  await page.getByRole("button", { name: "BazarOS ওপেন করুন" }).click();
  await expect(page).toHaveURL(/\/saas\/bazaros\/auth\/callback\?token_hash=.+&type=email&next=%2Fapp$/);

  await page.goto("/app");
  await page.getByRole("button", { name: "ReachFlow ওপেন করুন" }).click();
  await expect(page).toHaveURL("/saas/reachflow/dashboard/");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("reachflow-auth") ?? "{}"));
  expect(saved.user.email).toBe("boss@example.com");

  await page.goto("/app");
  await page.getByRole("button", { name: "Post Pilot শুরু করুন" }).click();
  await expect(page).toHaveURL(/\/postpilot\/auth\/callback#access_token=.+&refresh_token=.+&expires_in=3600&token_type=bearer$/);
  // Post Pilot's session never reaches a server in an address.
  expect(visited.filter((url) => new URL(url).search.includes("access_token"))).toEqual([]);

  await page.goto("/app");
  await expect(page.getByText("boss@example.com")).toBeVisible();
});

test("a product that can't be opened offers its own login", async ({ page }) => {
  await login(page, "nohook@example.com");
  await page.getByRole("button", { name: "BazarOS শুরু করুন" }).click();
  await expect(page.getByRole("link", { name: "সরাসরি লগইন করুন" })).toHaveAttribute("href", "/saas/bazaros/login");
});

test("only our own pages can open a product, and only a known one", async ({ page }) => {
  await login(page, "boss@example.com");
  await expect(page).toHaveURL("/app");
  const open = (app: string, origin: string) => page.request.post(`/app/open/${app}`, { headers: { origin } }).then((r) => r.status());
  expect(await open("bazaros", "https://evil.example")).toBe(403);
  expect(await open("other", "http://localhost:3199")).toBe(404);
});

test("a shop owner adds a person, changes a role and removes someone", async ({ page }) => {
  await login(page, "boss@example.com", undefined, "/app/settings/team");
  await expect(row(page, "boss@example.com")).toContainText("মালিক");
  await expect(row(page, "boss@example.com").getByRole("button")).toHaveCount(0);

  await page.getByLabel("ইমেইল").fill("new@example.com");
  await page.getByLabel("রোল", { exact: true }).selectOption("manager");
  await page.getByRole("button", { name: "সদস্য যোগ করুন" }).click();
  await expect(row(page, "new@example.com")).toContainText("ম্যানেজার");
  await expect(row(page, "new@example.com")).toContainText("এখনো যোগ দেননি");
  await page.getByLabel("ইমেইল").fill("new@example.com");
  await page.getByRole("button", { name: "সদস্য যোগ করুন" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "আগেই টিমে আছে" })).toBeVisible();

  const cashier = row(page, "cashier@example.com");
  await cashier.getByRole("combobox").selectOption("accountant");
  await cashier.getByRole("button", { name: "রোল বদলান" }).click();
  await expect(cashier.getByRole("paragraph").filter({ hasText: "Test Shop" })).toContainText("হিসাবরক্ষক");
  await cashier.getByRole("button", { name: /বাদ দিন/ }).click();
  await cashier.getByRole("button", { name: "হ্যাঁ, বাদ দিন" }).click();
  await expect(cashier).toHaveCount(0);
});

test("someone without a shop sees no team controls and no bills", async ({ page }) => {
  await login(page, "nohook@example.com", undefined, "/app/settings/team");
  await expect(page.getByRole("button", { name: "সদস্য যোগ করুন" })).toHaveCount(0);
  await page.getByRole("link", { name: "বিলিং" }).click();
  await expect(page.getByText("আপনার নামে কোনো বিল নেই।")).toBeVisible();
});

test("billing shows the shop's plan and the person's wallet", async ({ page }) => {
  await catchProducts(page);
  await login(page, "boss@example.com", undefined, "/app/settings/billing");
  await expect(page.getByText("Growth")).toBeVisible();
  await expect(page.getByText("৳২৫০.৫০")).toBeVisible();
  await page.getByRole("button", { name: "প্ল্যান বদলান বা বিল দিন" }).click();
  await expect(page).toHaveURL(/next=%2Fapp%2Fsettings%2Fbilling$/);
});
