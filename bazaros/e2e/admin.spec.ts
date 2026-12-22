import { expect, test, type Page } from "@playwright/test";
import { APP, chooseEnglish, login, openAccountMenu } from "./helpers";

// The platform admin panel (/admin): who gets in, finding a business, recording a payment by hand and
// changing a plan. Uses its own new shop, so the demo shops keep their plan.

test.beforeEach(async ({ context, baseURL }) => {
  await chooseEnglish(context, baseURL);
});

async function newShop(page: Page): Promise<{ email: string; shop: string }> {
  const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const email = `e2e-admin-${stamp}@bazaros.test`;
  const shop = `E2E Admin Shop ${stamp}`;
  await page.goto(`${APP}/signup`);
  await page.getByLabel("Your name").fill("E2E Owner");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("e2e-password-123");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(`${APP}/onboarding`);
  await page.getByText("Retail shop").click();
  await page.getByLabel("Business name").fill(shop);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(`${APP}/app/pos`);
  return { email, shop };
}

test("signed out: /admin asks for a login and comes back", async ({ page }) => {
  await page.goto(`${APP}/admin`);
  await expect(page).toHaveURL(/\/login\?next=/);
  await login(page, "admin@bazaros.test", undefined, "/admin");
  await expect(page).toHaveURL(`${APP}/admin`);
  await expect(page.getByRole("heading", { name: "BazarOS admin" })).toBeVisible();
  await expect(page.getByTestId("stat-businesses")).not.toHaveText("0");
});

test("a shop owner gets a 404 and no menu link", async ({ page }) => {
  await login(page, "rahim@bazaros.test");
  await expect(page).toHaveURL(/\/app\//);
  await openAccountMenu(page);
  await expect(page.getByRole("menuitem", { name: "Admin panel" })).toHaveCount(0);
  for (const path of ["/admin", "/admin/businesses", "/admin/payments"]) {
    await page.goto(`${APP}${path}`);
    await expect(page.getByText("404")).toBeVisible();
    await expect(page.getByTestId("admin-business-rows")).toHaveCount(0);
  }
});

test("record a payment, change the plan, and the owner sees both", async ({ page, browser, baseURL }) => {
  const { email, shop } = await newShop(page);

  const adminContext = await browser.newContext({ baseURL });
  await chooseEnglish(adminContext, baseURL);
  const admin = await adminContext.newPage();
  await login(admin, "admin@bazaros.test", undefined, "/admin/businesses");
  await admin.getByRole("searchbox").fill(email);
  await admin.getByRole("button", { name: "Search" }).click();
  await expect(admin.getByTestId("admin-business-rows").getByRole("row")).toHaveCount(1);
  await admin.getByRole("link", { name: shop }).click();
  await expect(admin.getByTestId("admin-state")).toHaveAttribute("data-state", "trialing");

  // Record a payment: list price is filled in and follows the plan and period
  await admin.getByRole("button", { name: "Record a payment" }).click();
  const pay = admin.getByTestId("record-payment-dialog");
  await expect(pay.getByLabel("Amount received")).toHaveValue("499");
  await pay.getByLabel("Plan", { exact: true }).selectOption("growth");
  await pay.getByLabel("Billing period").selectOption("yearly");
  await expect(pay.getByLabel("Amount received")).toHaveValue("9990");
  await pay.getByLabel("Amount received").fill("9000");
  const trx = `E2E${Date.now()}`;
  await pay.getByLabel("TrxID or receipt number").fill(trx);
  await pay.getByRole("button", { name: "Record payment" }).click();
  await expect(pay).toBeHidden();
  await expect(admin.getByTestId("admin-plan")).toHaveText("Growth");
  await expect(admin.getByTestId("admin-state")).toHaveAttribute("data-state", "active");
  await expect(admin.getByTestId("admin-payment-rows")).toContainText("৳9,000.00");
  await expect(admin.getByTestId("admin-payment-rows")).toContainText(trx);

  // The same TrxID again is refused
  await admin.getByRole("button", { name: "Record a payment" }).click();
  await pay.getByLabel("TrxID or receipt number").fill(trx);
  await pay.getByRole("button", { name: "Record payment" }).click();
  await expect(pay.getByRole("alert")).toContainText("already used");
  await pay.getByRole("button", { name: "Cancel" }).click();

  // Change the plan
  await admin.getByRole("button", { name: "Change plan" }).click();
  const change = admin.getByTestId("change-plan-dialog");
  await change.getByLabel("Plan", { exact: true }).selectOption("pro");
  await change.getByLabel("Last day").fill("2030-01-31");
  await change.getByLabel("Reason").fill("Goodwill upgrade");
  await change.getByRole("button", { name: "Save change" }).click();
  await expect(change).toBeHidden();
  await expect(admin.getByTestId("admin-plan")).toHaveText("Pro");
  await expect(admin.getByTestId("admin-ends")).toContainText("31 Jan 2030");
  await expect(admin.getByTestId("admin-change-rows")).toContainText("Goodwill upgrade");
  await expect(admin.getByTestId("admin-change-rows")).toContainText("admin@bazaros.test");

  await admin.goto(`${APP}/admin/payments?status=paid`);
  await expect(admin.getByTestId("admin-payment-rows")).toContainText(trx);
  await adminContext.close();

  // The owner's side
  await page.goto(`${APP}/app/settings/billing`);
  await expect(page.getByTestId("current-plan")).toHaveText("Pro");
  await expect(page.getByTestId("payment-rows")).toContainText("Paid to Rupantorsoft directly");
  await page.goto(`${APP}/app/audit?group=subscription`);
  await expect(page.getByTestId("audit-rows")).toContainText("Growth Active → Pro Active");
  await expect(page.getByTestId("audit-rows")).not.toContainText("Former member");
});
