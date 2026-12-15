import { expect, test, type Page } from "@playwright/test";
import { admin, APP, chooseEnglish, login } from "./helpers";

// Seed data (supabase/seed/004_seed_demo.sql): Rahim General Store, Soybean Oil 1L ৳175 (barcode 8901000000028),
// Miniket Rice ৳75/kg, Bath Soap 100g ৳55, customer Jamal Uddin. Receipts print in the shop's language (Bangla).

const RECEIPT_NO = /MAIN-[A-Z2-9]{4}-\d{6}/;

interface SaleRow {
  receipt_no: string;
  total: number;
  contact_id: string | null;
  sale_payments: { method: string; amount: number }[];
}

async function openPos(page: Page) {
  // window.print() opens a native dialog; record calls instead.
  await page.addInitScript(() => {
    (window as unknown as { __printed: number }).__printed = 0;
    window.print = () => {
      (window as unknown as { __printed: number }).__printed++;
    };
  });
  await login(page, "rahim@bazaros.test", undefined, "/app/pos");
  await expect(page).toHaveURL(`${APP}/app/pos`);
  await expect(page.getByTestId("product-grid")).toBeVisible({ timeout: 15_000 });
}

async function scan(page: Page, code: string) {
  await page.getByTestId("pos-search").fill(code);
  await page.getByTestId("pos-search").press("Enter");
}

async function receiptNo(page: Page): Promise<string> {
  const text = (await page.getByTestId("receipt-preview").textContent()) ?? "";
  const match = text.match(RECEIPT_NO);
  expect(match, text).not.toBeNull();
  return match![0];
}

test.describe("counter POS", () => {
  test.beforeEach(async ({ context, baseURL }) => chooseEnglish(context, baseURL));

  test("scan, split payment with due, receipt, and the sale on the server", async ({ page, request }) => {
    const db = admin(request);
    test.skip(!db, "needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (local stack)");
    const stockBefore = await db!.get<{ on_hand: number }[]>("v_product_stock?sku=eq.OIL-SOY-1L&select=on_hand");

    await openPos(page);
    await scan(page, "8901000000028"); // USB scanner: barcode + Enter
    await scan(page, "miniket");
    await page.getByLabel("Quantity: Miniket Rice").fill("2.5");
    await page.getByLabel("Quantity: Miniket Rice").press("Enter");
    await expect(page.getByTestId("cart-total")).toHaveText("৳362.50"); // 175 + 2.5 × 75

    await page.getByTestId("pos-customer").click();
    await page.getByLabel("Name or phone number").fill("jamal");
    await page.getByRole("button", { name: /Jamal Uddin/ }).click();
    await expect(page.getByTestId("pos-customer")).toHaveText("Jamal Uddin");

    await page.keyboard.press("F9");
    await expect(page.getByTestId("pay-total")).toHaveText("৳362.50");
    await page.getByTestId("pay-amount-cash").fill("200");
    await page.getByRole("button", { name: "Add payment method" }).click(); // bKash, prefilled with the rest
    await page.getByTestId("pay-amount-bkash").fill("100");
    await page.getByRole("button", { name: "Add payment method" }).click(); // Nagad …
    await page.getByRole("radiogroup").nth(2).getByRole("radio", { name: "Due (baki)" }).click(); // … switched to due
    await expect(page.getByTestId("pay-amount-due")).toHaveValue("62.50");
    await page.getByTestId("pay-tendered").fill("500");
    await expect(page.getByTestId("pay-change")).toHaveText("৳300.00");
    await page.getByRole("button", { name: "Complete sale" }).click();

    await expect(page.getByTestId("sale-status")).toHaveAttribute("data-status", "synced", { timeout: 15_000 });
    const preview = page.getByTestId("receipt-preview");
    await expect(preview).toContainText("জামাল উদ্দিন"); // receipt in the shop's language
    await expect(preview).toContainText("৳৩৬২.৫০");
    await expect(preview).toContainText("ফেরত");
    const no = await receiptNo(page);

    const [sale] = await db!.get<SaleRow[]>(`sales?receipt_no=eq.${no}&select=receipt_no,total,contact_id,sale_payments(method,amount)`);
    expect(sale!.total).toBe(362.5);
    expect(sale!.contact_id).not.toBeNull();
    expect(sale!.sale_payments.map((p) => `${p.method}:${p.amount}`).sort()).toEqual(["bkash:100", "cash:200", "due:62.5"]);
    const stockAfter = await db!.get<{ on_hand: number }[]>("v_product_stock?sku=eq.OIL-SOY-1L&select=on_hand");
    expect(stockAfter[0]!.on_hand).toBe(stockBefore[0]!.on_hand - 1);
  });

  test("offline: the sale is kept on the device and syncs exactly once when back online", async ({ page, context, request }) => {
    const db = admin(request);
    test.skip(!db, "needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (local stack)");
    await openPos(page);
    await context.setOffline(true);
    await expect(page.getByRole("status").filter({ hasText: "No internet" })).toBeVisible();

    await scan(page, "SOAP-100");
    await page.keyboard.press("F9");
    await page.getByRole("button", { name: "Complete sale" }).click();
    await expect(page.getByTestId("sale-status")).toHaveAttribute("data-status", "pending");
    await expect(page.getByTestId("sale-status")).toContainText("Saved on this device");
    const no = await receiptNo(page);
    await page.getByRole("button", { name: "New sale" }).click();
    await expect(page.getByTestId("sync-badge")).toHaveAttribute("data-pending", "1");
    expect(await db!.get<SaleRow[]>(`sales?receipt_no=eq.${no}&select=receipt_no`)).toHaveLength(0);

    await context.setOffline(false);
    await expect(page.getByTestId("sync-badge")).toHaveAttribute("data-pending", "0", { timeout: 20_000 });
    const rows = await db!.get<SaleRow[]>(`sales?receipt_no=eq.${no}&select=receipt_no,total,sale_payments(method,amount)`);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.total).toBe(55);
    expect(rows[0]!.sale_payments).toEqual([{ method: "cash", amount: 55 }]);
  });

  test("a due needs a customer, and holds park a bill", async ({ page }) => {
    await openPos(page);
    await scan(page, "8901000000028");
    await page.keyboard.press("F9");
    await page.getByRole("radiogroup").first().getByRole("radio", { name: "Due (baki)" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Choose a customer" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Complete sale" })).toBeDisabled();
    await page.keyboard.press("Escape");

    // F8 holds the bill and starts a new one
    await page.keyboard.press("F8");
    await expect(page.getByTestId("cart-total")).toHaveText("৳0.00");
    await scan(page, "SOAP-100");
    await page.getByRole("button", { name: /Held bills/ }).click();
    await page.getByRole("button", { name: "Resume" }).click();
    await expect(page.getByTestId("cart-total")).toHaveText("৳175.00"); // the oil bill is back …
    await page.getByRole("button", { name: /Held bills/ }).click();
    await expect(page.getByRole("dialog")).toContainText("৳55.00"); // … and the soap bill is on hold
  });

  test("a 58mm receipt prints Bangla from the browser", async ({ page }) => {
    await openPos(page);
    await page.getByRole("button", { name: "Printer" }).click();
    await page.getByRole("button", { name: "58 mm" }).click();
    await page.keyboard.press("Escape");

    await scan(page, "DAL-MASOOR");
    await page.keyboard.press("F9");
    await page.getByRole("button", { name: "Complete sale" }).click();
    await expect(page.getByTestId("receipt-preview")).toBeVisible();
    const no = await receiptNo(page);
    await page.getByRole("button", { name: "Print receipt" }).click();

    await expect.poll(() => page.evaluate(() => (window as unknown as { __printed: number }).__printed)).toBe(1);
    const area = page.locator("#bazaros-print");
    await expect(area).toContainText(no);
    await expect(area).toContainText("মসুর ডাল");
    // On paper, only the receipt is printed, 58mm wide.
    await page.emulateMedia({ media: "print" });
    await expect(area).toBeVisible();
    await expect(page.getByTestId("product-grid")).toBeHidden();
    const width = await area.locator(".receipt").evaluate((el) => el.getBoundingClientRect().width);
    expect(Math.round((width / 96) * 25.4)).toBe(58); // px → mm
    await area.locator(".receipt").screenshot({ path: test.info().outputPath("receipt-58mm.png") });
  });
});
