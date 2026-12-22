import { expect, test, type Page } from "@playwright/test";
import { APP, chooseEnglish, login, newShop, openAccountMenu } from "./helpers";

// The plan lock (migration 009; the demo seed turns it on): the notice before it, the locked page, what the
// counter does when the plan ends while it is open, and unlocking by recording a payment.

test.beforeEach(async ({ context, baseURL }) => {
  await chooseEnglish(context, baseURL);
});

async function changePlan(admin: Page, status: "trialing" | "canceled", until?: string) {
  await admin.getByRole("button", { name: "Change plan" }).click();
  const dialog = admin.getByTestId("change-plan-dialog");
  await dialog.getByLabel("Status").selectOption(status);
  if (until) await dialog.getByLabel("Last day").fill(until);
  await dialog.getByLabel("Reason").fill("E2E plan lock");
  await dialog.getByRole("button", { name: "Save change" }).click();
  await expect(dialog).toBeHidden();
}

test("notice, lock while the counter is open, unlock, and the waiting sale arrives", async ({ page, browser, baseURL }) => {
  const { email, shop } = await newShop(page, "E2E Lock Shop");
  await expect(page.getByTestId("plan-notice")).toHaveCount(0);

  await page.goto(`${APP}/app/inventory`);
  await page.getByRole("button", { name: "New product" }).click();
  const product = page.getByTestId("add-product-dialog");
  await product.getByLabel("Product name (English)").fill("Lock Tea");
  await product.getByLabel("SKU").fill("LOCK-TEA");
  await product.getByLabel("Sale price").fill("20");
  await product.getByLabel("Opening stock").fill("10");
  await product.getByRole("button", { name: "Save" }).click();
  await expect(product).toBeHidden();

  const adminContext = await browser.newContext({ baseURL });
  await chooseEnglish(adminContext, baseURL);
  const admin = await adminContext.newPage();
  await login(admin, "admin@bazaros.test", undefined, `/admin/businesses?q=${encodeURIComponent(email)}`);
  await admin.getByRole("link", { name: shop }).click();

  // Ends today: the shop works, with a notice
  await changePlan(admin, "trialing", new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date()));
  await page.goto(`${APP}/app/pos`);
  await expect(page.getByTestId("plan-notice")).toContainText("The free trial ends on");
  await expect(page.getByTestId("plan-notice").getByRole("link", { name: "Renew the plan" })).toBeVisible();
  await expect(page.getByTestId("product-grid")).toBeVisible({ timeout: 15_000 });

  // Canceled while the counter is open: the sale stays on the device, then the locked page
  await changePlan(admin, "canceled");
  await page.getByTestId("pos-search").fill("LOCK-TEA");
  await page.getByTestId("pos-search").press("Enter");
  await page.getByTestId("pos-pay").click();
  await page.getByRole("button", { name: "Complete sale" }).click();
  await expect(page.getByTestId("sale-status")).toContainText("it will be sent after the plan is renewed");
  await expect(page.getByTestId("receipt-preview")).toBeVisible();
  await page.getByRole("button", { name: "New sale" }).click();
  await expect(page).toHaveURL(`${APP}/app/locked`);
  await expect(page.getByTestId("plan-locked")).toHaveAttribute("data-reason", "canceled");

  // Every section leads back here; only billing stays open
  await expect(page.getByRole("navigation", { name: "Workspace" })).toHaveCount(0);
  for (const path of ["", "/pos", "/invoices", "/contacts", "/cashflow", "/closing", "/audit", "/settings"]) {
    await page.goto(`${APP}/app${path}`);
    await expect(page).toHaveURL(`${APP}/app/locked`);
  }
  await openAccountMenu(page);
  await expect(page.getByRole("menuitem", { name: "Settings" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Renew the plan" }).click();
  await expect(page).toHaveURL(`${APP}/app/settings/billing`);
  await expect(page.getByTestId("plan-status")).toHaveText("Canceled");

  // The payment unlocks the shop, and the sale that was waiting goes through
  await admin.getByRole("button", { name: "Record a payment" }).click();
  const pay = admin.getByTestId("record-payment-dialog");
  await pay.getByLabel("TrxID or receipt number").fill(`LOCK${Date.now()}`);
  await pay.getByRole("button", { name: "Record payment" }).click();
  await expect(pay).toBeHidden();
  await page.goto(`${APP}/app/locked`);
  await expect(page).toHaveURL(`${APP}/app/pos`);
  await expect(page.getByTestId("plan-notice")).toHaveCount(0);
  await expect(page.getByTestId("sync-badge")).toHaveText(/All synced/);
  await admin.reload();
  await expect(admin.getByText("Bills", { exact: true }).locator("..")).toContainText("1");
  await adminContext.close();
});

test("a shop with a running plan is not affected", async ({ page }) => {
  await login(page, "karim@bazaros.test");
  await expect(page).toHaveURL(`${APP}/app/pos`);
  await expect(page.getByTestId("plan-notice")).toHaveCount(0);
  await page.goto(`${APP}/app/locked`);
  await expect(page).toHaveURL(`${APP}/app/pos`);
});
