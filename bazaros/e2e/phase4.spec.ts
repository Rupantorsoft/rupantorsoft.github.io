import { expect, test, type Page } from "@playwright/test";
import { admin, APP, chooseEnglish, login } from "./helpers";

// Runs against the demo seed (Rahim General Store). Every check compares before/after, so the order of
// tests and earlier runs don't matter.

const taka = (text: string | null) => Number((text ?? "").replace(/[^0-9.-]/g, ""));

async function signIn(page: Page, email = "rahim@bazaros.test") {
  await login(page, email);
  await expect(page).toHaveURL(/\/app\//);
}

async function balance(page: Page, type: "cash_drawer" | "bkash" | "nagad") {
  await page.goto(`${APP}/app/cashflow`);
  return taka(await page.getByTestId(`balance-${type}`).textContent());
}

test.describe("phase 4", () => {
  test.beforeEach(async ({ context, baseURL }) => chooseEnglish(context, baseURL));

  test("inventory: new product with variants and opening stock, then a purchase", async ({ page }) => {
    await signIn(page);
    await page.goto(`${APP}/app/inventory`);
    const sku = `E2E-${Date.now().toString(36).toUpperCase()}`;
    await page.getByRole("button", { name: "New product" }).click();
    const dlg = page.getByTestId("add-product-dialog");
    const product = `E2E Lungi ${sku.slice(4)}`;
    await dlg.getByLabel("Product name (English)").fill(product);
    await dlg.getByLabel("Name in Bangla").fill("ই২ই লুঙ্গি");
    await dlg.getByLabel("Variant (size / colour)").fill("Small");
    await dlg.getByLabel("SKU").fill(`${sku}-A`);
    await dlg.getByLabel("Sale price").fill("550");
    await dlg.getByLabel("Cost price").fill("380");
    await dlg.getByLabel("Opening stock").fill("12");
    await dlg.getByRole("button", { name: "Add a variant" }).click();
    await dlg.getByLabel("Variant (size / colour)").nth(1).fill("Large");
    await dlg.getByLabel("SKU").nth(1).fill(`${sku}-B`);
    await dlg.getByLabel("Sale price").nth(1).fill("600");
    await dlg.getByLabel("Opening stock").nth(1).fill("4");
    await dlg.getByRole("button", { name: "Save" }).click();
    await expect(dlg).toBeHidden();
    await expect(page.getByTestId(`stock-${sku}-A`)).toHaveText(/12 pc/);
    await expect(page.getByTestId(`stock-${sku}-B`)).toHaveText(/4 pc/);

    // Purchase 5 more of A
    await page.getByRole("button", { name: `Stock entry: ${product} · Small` }).click();
    await page.getByLabel(/^Quantity/).fill("5");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByTestId(`stock-${sku}-A`)).toHaveText(/17 pc/);

    // Damage needs a reason (the database enforces it too)
    await page.getByRole("button", { name: `Stock entry: ${product} · Small` }).click();
    await page.getByLabel("Type").selectOption("damage");
    await page.getByLabel(/^Quantity/).fill("2");
    await page.getByLabel("Reason").fill("Torn");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByTestId(`stock-${sku}-A`)).toHaveText(/15 pc/);

    // Removing A keeps B, takes A off the counter list and new invoices; restoring brings its stock back
    await page.getByRole("button", { name: `Remove: ${product} · Small` }).click();
    const remove = page.getByTestId("remove-item-dialog");
    await expect(remove).toContainText("15 pc");
    await remove.getByRole("button", { name: "Remove" }).click();
    await expect(remove).toBeHidden();
    await expect(page.getByTestId(`stock-${sku}-A`)).toBeHidden();
    await expect(page.getByTestId(`stock-${sku}-B`)).toBeVisible();
    await page.goto(`${APP}/app/invoices/new`);
    await expect(page.getByText(`${product} - Large`)).toHaveCount(1);
    await expect(page.getByText(`${product} - Small`)).toHaveCount(0);
    await page.goto(`${APP}/app/inventory`);
    await page.getByLabel(/^Removed items/).check();
    await expect(page.getByTestId(`stock-${sku}-B`)).toBeHidden();
    await page.getByRole("button", { name: `Restore: ${product} · Small` }).click();
    await expect(page.getByTestId(`stock-${sku}-A`)).toHaveText(/15 pc/);
    await expect(page.getByRole("button", { name: `Remove: ${product} · Small` })).toBeVisible();
  });

  test("inventory: product photo on a new product, at the counter, changed and removed", async ({ page, request }) => {
    await signIn(page);
    await page.goto(`${APP}/app/inventory`);
    // A phone-sized picture, made in the browser
    const picture = async (color: string) => ({
      name: "photo.png",
      mimeType: "image/png",
      buffer: Buffer.from(
        await page.evaluate((fill) => {
          const c = document.createElement("canvas");
          c.width = 2400;
          c.height = 1800;
          const ctx = c.getContext("2d")!;
          ctx.fillStyle = fill;
          ctx.fillRect(0, 0, c.width, c.height);
          return c.toDataURL("image/png").split(",")[1]!;
        }, color),
        "base64",
      ),
    });
    const sku = `PH-${Date.now().toString(36).toUpperCase()}`;
    const product = `E2E Photo Saree ${sku.slice(3)}`;
    const row = page.getByRole("row", { name: new RegExp(sku) });
    const photo = row.getByTestId("product-photo");
    const loaded = () => photo.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight]);

    await page.getByRole("button", { name: "New product" }).click();
    const dlg = page.getByTestId("add-product-dialog");
    await dlg.getByLabel("Product name (English)").fill(product);
    await dlg.getByLabel("SKU").fill(sku);
    await dlg.getByLabel("Sale price").fill("900");
    await dlg.getByLabel("Opening stock").fill("3");
    await dlg.getByLabel("Product photo").setInputFiles({ name: "notes.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not a picture") });
    await expect(dlg.getByRole("alert")).toContainText("can't be opened");
    await dlg.getByLabel("Product photo").setInputFiles(await picture("#b91c1c"));
    await expect(dlg.getByTestId("photo-preview")).toBeVisible();
    await expect(dlg.getByRole("alert")).toBeHidden();
    await dlg.getByRole("button", { name: "Save" }).click();
    await expect(dlg).toBeHidden();
    await expect.poll(loaded).toEqual([800, 600]);
    const first = (await photo.getAttribute("src"))!;

    // At the counter
    await page.goto(`${APP}/app/pos`);
    await page.getByTestId("pos-search").fill(sku);
    await expect(page.getByTestId("product-grid").getByTestId("product-photo")).toHaveAttribute("src", first);

    // Changed: a new address, and the old file is gone
    await page.goto(`${APP}/app/inventory`);
    await row.getByRole("button", { name: /^Edit price and photo/ }).click();
    const edit = page.getByTestId("edit-item-dialog");
    await edit.getByLabel("Product photo").setInputFiles(await picture("#1d4ed8"));
    await expect(edit.getByTestId("photo-preview")).toBeVisible();
    await edit.getByRole("button", { name: "Save" }).click();
    await expect(edit).toBeHidden();
    await expect(photo).not.toHaveAttribute("src", first);
    await expect.poll(loaded).toEqual([800, 600]);
    expect((await request.get(first, { headers: { "Cache-Control": "no-cache" } })).ok()).toBe(false);

    // Saving other fields keeps the photo; removing takes it off
    await row.getByRole("button", { name: /^Edit price and photo/ }).click();
    await edit.getByLabel("Sale price").fill("950");
    await edit.getByRole("button", { name: "Save" }).click();
    await expect(edit).toBeHidden();
    await expect(row).toContainText("950");
    await expect(photo).toBeVisible();
    await row.getByRole("button", { name: /^Edit price and photo/ }).click();
    await edit.getByRole("button", { name: "Remove photo" }).click();
    await edit.getByRole("button", { name: "Save" }).click();
    await expect(edit).toBeHidden();
    await expect(photo).toBeHidden();
  });

  test("contacts: edit, remove, restore, and bring a removed customer back at the counter", async ({ page, request }) => {
    await signIn(page);
    await page.goto(`${APP}/app/contacts`);
    const digits = String(Date.now()).slice(-8);
    const phone = `017${digits}`;
    const name = `E2E Customer ${digits}`;
    const rows = page.getByTestId("contact-rows");
    const row = rows.locator("tr", { hasText: name });

    await page.getByRole("button", { name: "New contact" }).click();
    const add = page.getByRole("dialog");
    await add.getByLabel("Name", { exact: true }).fill(name);
    await add.getByLabel("Phone").fill(phone);
    await add.getByLabel("Address").fill("Mirpur 10");
    await add.getByRole("button", { name: "Save" }).click();
    await expect(add).toBeHidden();

    // Edit: the form starts from what is saved, and another customer's number is refused by name
    await row.getByRole("button", { name: /^Edit/ }).click();
    const edit = page.getByTestId("edit-contact-dialog");
    await expect(edit.getByLabel("Phone")).toHaveValue(phone);
    await expect(edit.getByLabel("Address")).toHaveValue("Mirpur 10");
    await edit.getByLabel("Phone").fill("01711000001");
    await edit.getByRole("button", { name: "Save" }).click();
    await expect(edit.getByRole("alert")).toContainText("Jamal Uddin already has this phone number");
    await edit.getByLabel("Phone").fill(phone);
    await edit.getByLabel("Name", { exact: true }).fill(`${name} Edited`);
    await edit.getByLabel(/^Credit limit/).fill("2500");
    await edit.getByRole("button", { name: "Save" }).click();
    await expect(edit).toBeHidden();
    await expect(row).toContainText(`${name} Edited`);
    const db = admin(request);
    if (db) {
      const saved = await db.get<unknown[]>(`contacts?phone=eq.${phone}&select=name,address,credit_limit,is_active`);
      expect(saved).toEqual([{ name: `${name} Edited`, address: "Mirpur 10", credit_limit: 2500, is_active: true }]);
    }

    // Remove one who owes money: warned, and the total drops by exactly that due
    const total = async () => taka(await page.getByTestId("total-receivable").textContent());
    const before = await total();
    const jamal = rows.locator("tr", { hasText: "Jamal Uddin" });
    const due = taka(await jamal.locator("td").nth(2).textContent());
    expect(due).toBeGreaterThan(0);
    const remove = page.getByTestId("remove-contact-dialog");
    await jamal.getByRole("button", { name: /^Remove/ }).click();
    await expect(remove).toContainText("still owes");
    await remove.getByRole("button", { name: "Remove" }).click();
    await expect(jamal).toBeHidden();
    await expect.poll(total).toBeCloseTo(before - due, 2);
    await page.getByLabel(/^Removed contacts/).check();
    await jamal.getByRole("button", { name: /^Restore/ }).click();
    await expect.poll(total).toBeCloseTo(before, 2);

    // Remove the new one: the same number can't be added again here, and says why
    await page.reload();
    await row.getByRole("button", { name: /^Remove/ }).click();
    await expect(remove).not.toContainText("still owes");
    await remove.getByRole("button", { name: "Remove" }).click();
    await expect(row).toBeHidden();
    await page.getByRole("button", { name: "New contact" }).click();
    await add.getByLabel("Name", { exact: true }).fill("Someone else");
    await add.getByLabel("Phone").fill(phone);
    await add.getByRole("button", { name: "Save" }).click();
    await expect(add.getByRole("alert")).toContainText("Restore them");

    // At the counter they aren't offered, but adding the number brings the same customer back
    await page.goto(`${APP}/app/pos`);
    await expect(page.getByTestId("product-grid").getByRole("button").first()).toBeVisible();
    await page.getByTestId("pos-customer").click();
    const picker = page.getByRole("dialog");
    await picker.getByRole("textbox").fill(phone);
    await expect(picker.getByText(name)).toBeHidden();
    await picker.getByRole("button", { name: "New customer" }).click();
    await picker.getByLabel("Name", { exact: true }).fill("Back again");
    await picker.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByTestId("pos-customer")).toHaveText(`${name} Edited`);
    await page.getByTestId("pos-search").fill("8901000000028");
    await page.getByTestId("pos-search").press("Enter");
    await page.keyboard.press("F9");
    await page.getByRole("radiogroup").first().getByRole("radio", { name: "Due (baki)" }).click();
    await page.getByRole("button", { name: "Complete sale" }).click();
    await expect(page.getByTestId("sale-status")).toHaveAttribute("data-status", "synced", { timeout: 15_000 });
    await page.goto(`${APP}/app/contacts`);
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("175.00");
  });

  test("expenses: record, see it leave the drawer, void it", async ({ page }) => {
    await signIn(page);
    const before = await balance(page, "cash_drawer");
    await page.goto(`${APP}/app/expenses`);
    const totalBefore = taka(await page.getByTestId("expense-total").textContent());
    await page.getByRole("button", { name: "New expense" }).click();
    const dlg = page.getByTestId("add-expense-dialog");
    await dlg.getByLabel("Category").selectOption({ label: "Transport" });
    await dlg.getByLabel(/^Amount/).fill("250");
    await dlg.getByLabel("Description").fill("E2E rickshaw fare");
    await dlg.getByRole("button", { name: "Save" }).click();
    await expect(dlg).toBeHidden();
    await expect(page.getByTestId("expense-total")).toHaveText(new RegExp((totalBefore + 250).toLocaleString("en-IN")));
    expect(await balance(page, "cash_drawer")).toBeCloseTo(before - 250, 2);

    await page.goto(`${APP}/app/expenses`);
    const row = page.getByTestId("expense-rows").locator("tr", { hasText: "E2E rickshaw fare" }).first();
    await row.getByRole("button", { name: /Void/ }).click();
    await page.getByLabel("Reason").fill("Entered by mistake");
    await page.getByRole("dialog").getByRole("button", { name: "Void" }).click();
    await expect(row).toContainText("Voided");
    expect(await balance(page, "cash_drawer")).toBeCloseTo(before, 2);
  });

  test("invoice: create, part-pay, print A4", async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as { __printed: number }).__printed = 0;
      window.print = () => void ((window as unknown as { __printed: number }).__printed++);
    });
    await signIn(page);
    await page.goto(`${APP}/app/invoices/new`);
    await page.getByLabel("Customer").selectOption({ label: "Jamal Uddin" });
    await page.getByLabel("Description 1").fill("Wholesale rice (50 kg sack)");
    await page.getByLabel("Qty 1").fill("2");
    await page.getByLabel("Unit price 1").fill("3500");
    await page.getByRole("button", { name: "Add a line" }).click();
    await page.getByLabel("Description 2").fill("Delivery");
    await page.getByLabel("Unit price 2").fill("150");
    await page.getByLabel("Discount").fill("50");
    await expect(page.getByTestId("invoice-form-total")).toHaveText("৳7,100.00");
    await page.getByRole("button", { name: "Create invoice" }).click();

    await expect(page).toHaveURL(/\/app\/invoices\/[0-9a-f-]{36}$/);
    await expect(page.getByTestId("invoice-status")).toHaveText("Unpaid");
    await expect(page.getByTestId("invoice-balance")).toHaveText("৳৭,১০০.০০"); // the invoice is in the shop's language

    await page.getByRole("button", { name: "Record payment" }).click();
    const pay = page.getByTestId("invoice-payment-dialog");
    await pay.getByLabel(/^Amount/).fill("3000");
    await pay.getByRole("button", { name: "Record payment" }).click();
    await expect(page.getByTestId("invoice-status")).toHaveText("Partly paid");
    await expect(page.getByTestId("invoice-balance")).toHaveText("৳৪,১০০.০০");

    await page.getByRole("button", { name: "A4" }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __printed: number }).__printed)).toBe(1);
    await expect(page.locator("#bazaros-print")).toContainText("ইনভয়েস / Invoice");
  });

  test("baki khata: collect a due, and overpaying is refused", async ({ page }) => {
    await signIn(page);
    await page.goto(`${APP}/app/contacts`);
    await page.getByRole("link", { name: "Jamal Uddin" }).click();
    const before = taka(await page.getByTestId("contact-outstanding").textContent());
    expect(before).toBeGreaterThan(100);

    await page.getByRole("button", { name: "Collect due" }).click();
    const dlg = page.getByTestId("collect-due-dialog");
    await dlg.getByLabel(/^Amount/).fill(String(before + 1));
    await dlg.getByRole("button", { name: "Collect due" }).click();
    await expect(dlg.getByRole("alert")).toContainText("more than is owed");

    await dlg.getByLabel(/^Amount/).fill("100");
    await dlg.getByRole("button", { name: "Collect due" }).click();
    await expect(dlg).toBeHidden();
    await expect(page.getByTestId("contact-outstanding")).toHaveText(`৳${(before - 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`);
    await expect(page.getByTestId("statement-rows").locator("tr").first()).toContainText("Payment received");
  });

  test("cash flow updates live when money moves elsewhere (Supabase Realtime)", async ({ browser, baseURL }) => {
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    await chooseEnglish(ctxA, baseURL);
    await chooseEnglish(ctxB, baseURL);
    const watcher = await ctxA.newPage();
    const actor = await ctxB.newPage();
    await signIn(watcher);
    await signIn(actor);

    await watcher.goto(`${APP}/app/cashflow`);
    await expect(watcher.getByTestId("live-indicator")).toHaveAttribute("data-live", "true", { timeout: 15_000 });
    const nagadBefore = taka(await watcher.getByTestId("balance-nagad").textContent());

    // Someone else moves ৳75 from the drawer to Nagad.
    await actor.goto(`${APP}/app/cashflow`);
    await actor.getByRole("button", { name: "Transfer" }).click();
    await actor.getByRole("dialog").getByLabel("To", { exact: true }).selectOption({ label: "Nagad" });
    await actor.getByLabel(/^Amount/).fill("75");
    await actor.getByRole("dialog").getByRole("button", { name: "Transfer" }).click();
    await expect(actor.getByRole("dialog")).toBeHidden();

    // No reload on the watcher's page.
    await expect(watcher.getByTestId("balance-nagad")).toHaveText(`৳${(nagadBefore + 75).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`, { timeout: 15_000 });
    await ctxA.close();
    await ctxB.close();
  });

  test("COD at the counter → courier receivable → settled into bKash", async ({ page }) => {
    await signIn(page);
    const bkashBefore = await balance(page, "bkash");
    await page.goto(`${APP}/app/pos`);
    await expect(page.getByTestId("product-grid")).toBeVisible({ timeout: 15_000 });
    await page.getByTestId("pos-search").fill("TEE-COT-M");
    await page.getByTestId("pos-search").press("Enter");
    await page.keyboard.press("F9");
    await page.getByTestId("cod-toggle").check();
    await page.getByRole("radio", { name: /Outside Dhaka/ }).click();
    // No assumed charge: the sale waits for an amount or free delivery.
    await expect(page.getByTestId("cod-charge")).toHaveValue("");
    await expect(page.getByRole("button", { name: "Complete sale" })).toBeDisabled();
    await page.getByRole("button", { name: "Free delivery" }).click();
    await expect(page.getByTestId("pay-total")).toHaveText("৳450.00");
    await expect(page.getByRole("button", { name: "Complete sale" })).toBeEnabled();
    await page.getByTestId("cod-charge").fill("120");
    await page.getByLabel("Courier").fill("Pathao");
    await page.getByLabel("Recipient").fill("E2E Buyer");
    await page.getByLabel("Phone").fill("01999000111");
    await expect(page.getByTestId("pay-total")).toHaveText("৳570.00"); // 450 + 120 delivery
    await expect(page.getByTestId("pay-amount-due")).toHaveValue("570");
    await expect(page.getByTestId("pay-status")).toHaveText("Due, courier collects৳570.00"); // not "Fully paid"
    await page.getByRole("button", { name: "Complete sale" }).click();
    await expect(page.getByTestId("sale-status")).toHaveAttribute("data-status", "synced", { timeout: 15_000 });
    const receipt = ((await page.getByTestId("receipt-preview").textContent()) ?? "").match(/MAIN-[A-Z2-9]{4}-\d{6}/)![0];

    await page.goto(`${APP}/app/cashflow`);
    const row = page.getByTestId("cod-rows").locator("tr", { hasText: receipt });
    await expect(row).toContainText("৳570.00");
    await row.getByRole("button", { name: `Dispatched: ${receipt}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
    await row.getByRole("button", { name: `Delivered: ${receipt}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
    await row.getByRole("button", { name: `Settle: ${receipt}` }).click();
    await page.getByRole("dialog").getByLabel(/^Amount received/).fill("510");
    await page.getByRole("dialog").getByLabel(/^Courier fee/).fill("60");
    await page.getByRole("dialog").getByRole("button", { name: "Settle" }).click();
    await expect(page.getByTestId("cod-rows").locator("tr", { hasText: receipt })).toHaveCount(0);
    expect(await balance(page, "bkash")).toBeCloseTo(bkashBefore + 510, 2);
  });

  test("closing: open a shift, count the notes, close with a shortfall", async ({ page }) => {
    await signIn(page);
    await page.goto(`${APP}/app/closing`);
    // A shift may still be open from an earlier run: close it first at the expected amount.
    if (await page.getByTestId("close-shift").isVisible()) {
      const exp = taka(await page.getByTestId("expected-cash").textContent());
      await page.getByLabel("Amount ৳ (optional)").fill(String(exp));
      await page.getByRole("button", { name: "Close shift" }).click();
      await expect(page.getByTestId("close-result")).toBeVisible();
    }
    await page.getByRole("button", { name: "Open shift" }).click();
    await expect(page.getByTestId("close-shift")).toBeVisible();
    const expected = taka(await page.getByTestId("expected-cash").textContent());

    // Count: everything in ৳1,000 notes + the rest loose, then take away ৳10 (a missing note)
    const thousands = Math.floor(expected / 1000);
    await page.getByLabel("৳1000").fill(String(thousands));
    await page.getByLabel("Amount ৳ (optional)").fill(String(Math.round((expected - thousands * 1000 - 10) * 100) / 100));
    await expect(page.getByTestId("live-variance")).toHaveText("Short ৳10.00");
    await page.getByLabel(/^Note/).fill("E2E count");
    await page.getByRole("button", { name: "Close shift" }).click();
    await expect(page.getByTestId("close-variance")).toHaveText("Short ৳10.00");
  });

  test("a cashier is kept to the counter: no stock or expense screens (Phase 5 guards)", async ({ page }) => {
    await signIn(page, "karim@bazaros.test");
    await page.goto(`${APP}/app/inventory`);
    await expect(page).toHaveURL(`${APP}/app/pos`);
    await page.goto(`${APP}/app/expenses`);
    await expect(page).toHaveURL(`${APP}/app/pos`);
  });

  test("exports: CSV with a BOM and Excel", async ({ page }) => {
    await signIn(page);
    await page.goto(`${APP}/app/inventory`);
    const [csv] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "CSV" }).click()]);
    expect(csv.suggestedFilename()).toMatch(/^stock-\d{4}-\d{2}-\d{2}\.csv$/);
    const text = await (await csv.createReadStream()).toArray().then((chunks) => Buffer.concat(chunks).toString("utf8"));
    expect(text.charCodeAt(0)).toBe(0xfeff);
    expect(text).toContain("RICE-MINI");
    const [xlsx] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Excel" }).click()]);
    expect(xlsx.suggestedFilename()).toMatch(/\.xlsx$/);
    const bytes = await (await xlsx.createReadStream()).toArray().then((chunks) => Buffer.concat(chunks));
    expect(bytes.subarray(0, 2).toString()).toBe("PK");
  });
});
