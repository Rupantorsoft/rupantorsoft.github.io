import { expect, test } from "@playwright/test";
import { APP, chooseEnglish, login, newShop } from "./helpers";

// Settings → Team: adding staff, joining by email, changing a role, removing someone, and who sees what.
// Uses its own new shop, so the demo shops keep their members.

test.beforeEach(async ({ context, baseURL }) => {
  await chooseEnglish(context, baseURL);
});

test("add, join, change role and remove", async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000);
  const { email: owner, shop } = await newShop(page, "E2E Team Shop");
  const staff = `staff-${Date.now()}@bazaros.test`;
  await page.goto(`${APP}/app/settings`);
  const rows = page.getByTestId("team-rows").getByRole("row");

  // Only the owner: protected, and a hint to add people
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText(owner);
  await expect(rows.first()).toContainText("Admin");
  await expect(rows.first()).toContainText("N/A");
  await expect(rows.first().getByRole("button")).toHaveCount(0);
  await expect(page.getByText("You're the only one here.")).toBeVisible();

  // The ? help opens on hover and on click
  const help = page.getByRole("button", { name: "What each role can do" });
  await help.hover();
  await expect(page.getByTestId("role-help")).toContainText("Counter POS");
  await help.click();
  await expect(page.getByTestId("role-help")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("role-help")).toBeHidden();

  // Errors keep what was typed
  await page.getByRole("button", { name: "Add team member" }).click();
  const add = page.getByTestId("team-add-dialog");
  await add.getByLabel("Email").fill("not-an-email");
  await add.getByText("Cashier", { exact: true }).click();
  await add.getByRole("button", { name: "Add team member" }).click();
  await expect(add.getByRole("alert")).toHaveText("Enter a valid email address.");
  await expect(add.getByLabel("Email")).toHaveValue("not-an-email");
  await expect(add.getByRole("radio", { name: "Cashier" })).toBeChecked();
  await add.getByLabel("Email").fill(owner);
  await add.getByRole("button", { name: "Add team member" }).click();
  await expect(add.getByRole("alert")).toHaveText("This email is already in the team.");
  await add.getByLabel("Email").fill(`  ${staff.toUpperCase()} `);
  await add.getByRole("button", { name: "Add team member" }).click();
  await expect(add).toBeHidden();
  await expect(page.getByTestId("toast")).toContainText(`${staff} added`);
  const row = page.getByTestId("team-rows").getByRole("row").filter({ hasText: staff });
  await expect(row).toContainText("Pending");
  await expect(row).toContainText("Cashier");

  // The person signs up with that email and lands in the shop, not in onboarding
  const staffContext = await browser.newContext({ baseURL });
  await chooseEnglish(staffContext, baseURL);
  const them = await staffContext.newPage();
  await them.goto(`${APP}/signup`);
  await them.getByLabel("Your name").fill("E2E Staff");
  await them.getByLabel("Email").fill(staff);
  await them.getByLabel("Password").fill("e2e-password-123");
  await them.getByRole("button", { name: "Create account" }).click();
  await expect(them).toHaveURL(`${APP}/app/pos`);
  await expect(them.getByTestId("workspace-name")).toHaveText(shop);
  await them.goto(`${APP}/app/settings`);
  await expect(them.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(them.getByTestId("team-section")).toHaveCount(0); // cashiers don't see it

  // Promote to manager: they can look, not touch
  await page.reload();
  await expect(row).not.toContainText("Pending");
  await row.getByRole("button", { name: `Change the role of ${staff}` }).click();
  const edit = page.getByTestId("team-edit-dialog");
  await expect(edit.getByLabel("Email")).toHaveValue(staff);
  await expect(edit.getByRole("radio", { name: "Cashier" })).toBeChecked();
  await edit.getByText("Manager", { exact: true }).click();
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit).toBeHidden();
  await expect(page.getByTestId("toast")).toHaveText(`${staff} is now Manager.`);
  await expect(row).toContainText("Manager");
  await them.reload();
  await expect(them.getByTestId("team-rows").getByRole("row")).toHaveCount(2);
  await expect(them.getByTestId("team-section").getByText("N/A")).toHaveCount(2);
  await expect(them.getByRole("button", { name: "Add team member" })).toHaveCount(0);

  // Remove: access ends on their next click
  await row.getByRole("button", { name: `Remove ${staff}` }).click();
  const remove = page.getByTestId("team-remove-dialog");
  await expect(remove).toContainText(`${staff} will immediately lose access`);
  await remove.getByRole("button", { name: "Remove member" }).click();
  await expect(row).toHaveCount(0);
  await expect(page.getByTestId("toast")).toHaveText(`${staff} removed.`);
  await them.goto(`${APP}/app/settings`);
  await expect(them).toHaveURL(`${APP}/onboarding`);
  await staffContext.close();

  // All of it is in the shop's audit log
  await page.goto(`${APP}/app/audit?group=team`);
  const log = page.getByTestId("audit-rows");
  for (const label of ["Team member added", "Joined the team", "Role changed", "Team member removed"]) await expect(log).toContainText(label);
  await expect(log).toContainText("Cashier → Manager");
});

test("a lost connection shows an error and keeps the dialog", async ({ page }) => {
  await newShop(page, "E2E Team Offline");
  await page.goto(`${APP}/app/settings`);
  await page.getByRole("button", { name: "Add team member" }).click();
  const add = page.getByTestId("team-add-dialog");
  await add.getByLabel("Email").fill("someone@bazaros.test");
  await page.route("**/app/settings", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  await add.getByRole("button", { name: "Add team member" }).click();
  await expect(add.getByRole("alert")).toHaveText("That didn't work. Check your connection and try again.");
  await expect(add.getByLabel("Email")).toHaveValue("someone@bazaros.test");
});

test("in Bangla, on a phone", async ({ page, context, baseURL }) => {
  await login(page, "rahim@bazaros.test");
  await expect(page).toHaveURL(/\/app\//);
  const { hostname } = new URL(baseURL ?? "http://localhost:3000");
  await context.addCookies([{ name: "bazaros-lang", value: "bn", domain: hostname, path: APP, sameSite: "Lax" }]);
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto(`${APP}/app/settings`);
  const team = page.getByTestId("team-section");
  await expect(team.getByRole("heading", { name: "টিম" })).toBeVisible();
  await expect(team).toContainText("অ্যাডমিন");
  await expect(team).toContainText("ক্যাশিয়ার");
  await expect(team.getByRole("button", { name: "সদস্য যোগ করুন" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
