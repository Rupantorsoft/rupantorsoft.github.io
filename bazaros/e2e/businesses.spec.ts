import { expect, test } from "@playwright/test";
import { APP, chooseEnglish, login, newShop, openAccountMenu } from "./helpers";

// Renaming a business, and one login with several businesses. Uses its own new shops.

test.beforeEach(async ({ context, baseURL }) => {
  await chooseEnglish(context, baseURL);
});

test("rename a business", async ({ page }) => {
  const { shop } = await newShop(page, "E2E Rename");
  await page.goto(`${APP}/app/settings`);
  const form = page.getByTestId("business-name-form");
  await expect(form.getByLabel("Business name (in English)")).toHaveValue(shop);

  await form.getByLabel("Business name (in English)").fill("   ");
  await form.getByRole("button", { name: "Save name" }).click();
  await expect(form.getByRole("alert")).toHaveText("Enter the business name.");

  await form.getByLabel("Business name (in English)").fill("Mahin Fashion");
  await form.getByLabel("Name in Bangla").fill("মাহিন ফ্যাশন");
  await form.getByRole("button", { name: "Save name" }).click();
  await expect(form.getByRole("status")).toHaveText("Business name saved.");
  await expect(page.getByTestId("workspace-name")).toHaveText("Mahin Fashion"); // the app bar, without a reload
  await page.reload();
  await expect(form.getByLabel("Business name (in English)")).toHaveValue("Mahin Fashion");
  await expect(form.getByLabel("Name in Bangla")).toHaveValue("মাহিন ফ্যাশন");

  await page.goto(`${APP}/app/audit?group=business`);
  await expect(page.getByTestId("audit-rows")).toContainText("Business name changed");
  await expect(page.getByTestId("audit-rows")).toContainText(`${shop} → Mahin Fashion / মাহিন ফ্যাশন`);
});

test("add a second business, pay for it and switch", async ({ page, browser, baseURL }) => {
  test.setTimeout(60_000);
  const { shop } = await newShop(page, "E2E First");
  const second = `E2E Second ${Date.now()}`;
  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: "Add a business" }).click();
  await expect(page.getByRole("heading", { name: "Add another business" })).toBeVisible();
  await expect(page.getByRole("link", { name: `Back to ${shop}` })).toBeVisible();
  await page.getByText("Service business").click();
  await page.getByLabel("Business name").fill(second);
  await page.getByRole("button", { name: "Add business" }).click();

  // No second free trial: billing first, everything else is locked
  await expect(page).toHaveURL(`${APP}/app/settings/billing`);
  await expect(page.getByTestId("workspace-name")).toHaveText(second);
  await expect(page.getByTestId("current-plan")).toHaveText("No plan yet");
  await page.goto(`${APP}/app/invoices`);
  await expect(page).toHaveURL(`${APP}/app/locked`);
  await expect(page.getByTestId("plan-locked")).toContainText("Choose a plan to open this business");

  // The first business isn't affected
  await openAccountMenu(page);
  await expect(page.getByRole("menuitem", { name: "Add a business" })).toHaveCount(0);
  await page.getByRole("menuitem", { name: shop }).click();
  await expect(page).toHaveURL(`${APP}/app/pos`);
  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: second }).click();
  await expect(page).toHaveURL(`${APP}/app/locked`);

  // Rupantorsoft sets its plan, and it opens
  const adminContext = await browser.newContext({ baseURL });
  await chooseEnglish(adminContext, baseURL);
  const admin = await adminContext.newPage();
  await login(admin, "admin@bazaros.test", undefined, `/admin/businesses?q=${encodeURIComponent(second)}`);
  await admin.getByRole("link", { name: second }).click();
  await admin.getByRole("button", { name: "Change plan" }).click();
  const change = admin.getByTestId("change-plan-dialog");
  await change.getByLabel("Status").selectOption("active");
  await change.getByLabel("Last day").fill(new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10));
  await change.getByLabel("Reason").fill("E2E second business");
  await change.getByRole("button", { name: "Save change" }).click();
  await expect(change).toBeHidden();
  await adminContext.close();
  await page.getByRole("link", { name: "Check again" }).click();
  await expect(page).toHaveURL(`${APP}/app/invoices`);

  const list = page.getByTestId("business-list");
  await page.goto(`${APP}/app/settings`);
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await expect(list.getByRole("listitem").filter({ hasText: second })).toContainText("Open now");
  await list.getByRole("button", { name: `Open: ${shop}` }).click();
  await expect(page).toHaveURL(`${APP}/app/pos`);
  await expect(page.getByTestId("workspace-name")).toHaveText(shop);

  // And back, from the account menu
  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: second }).click();
  await expect(page.getByTestId("workspace-name")).toHaveText(second);
});

test("a tab left on the other business is covered", async ({ page, context }) => {
  test.setTimeout(60_000);
  const { shop } = await newShop(page, "E2E Tabs");
  await page.goto(`${APP}/app/contacts`);
  const second = await context.newPage();
  await second.goto(`${APP}/app/settings`);
  await expect(page.getByTestId("other-tab-dialog")).toBeHidden(); // same business: nothing happens
  await second.getByTestId("business-list").getByRole("link", { name: "Add a business" }).click();
  await expect(second.getByRole("heading", { name: "Add another business" })).toBeVisible();
  await second.getByLabel("Business name").fill("E2E Tabs Two");
  await second.getByRole("button", { name: "Add business" }).click();
  await expect(second.getByTestId("workspace-name")).toHaveText("E2E Tabs Two");

  const dialog = page.getByTestId("other-tab-dialog");
  await expect(dialog).toContainText(shop);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByTestId("workspace-name")).toHaveText("E2E Tabs Two");
  await expect(dialog).toBeHidden();
});

test("staff can't rename or add a business", async ({ page }) => {
  await login(page, "karim@bazaros.test");
  await expect(page).toHaveURL(`${APP}/app/pos`);
  await openAccountMenu(page);
  await expect(page.getByRole("menuitem", { name: "Add a business" })).toHaveCount(0);
  await page.goto(`${APP}/app/settings`);
  await expect(page.getByRole("heading", { name: "Business name" })).toBeVisible();
  await expect(page.getByTestId("business-name-form")).toHaveCount(0);
  await expect(page.getByTestId("business-list")).toHaveCount(0);
});
