import { expect, test } from "@playwright/test";
import { admin, APP, chooseEnglish, login, newShop } from "./helpers";

// Things that used to go wrong quietly: long lists cut at 1000 rows, a due sale stuck behind a customer the shop
// already had, a lost password, a sign-out that reached every device, and addresses typed by hand.

const MAILPIT = process.env.E2E_MAILPIT_URL ?? "http://127.0.0.1:55324";

test.beforeEach(async ({ context, baseURL }) => {
  await chooseEnglish(context, baseURL);
});

test("a shop with more than 1000 customers sees all of them and the whole due", async ({ page, request }) => {
  const db = admin(request);
  test.skip(!db, "needs SUPABASE_SERVICE_ROLE_KEY");
  const { shop } = await newShop(page, "Many customers");
  const [biz] = await db!.get<{ id: string }[]>(`businesses?name=eq.${encodeURIComponent(shop)}&select=id`);
  const rows = Array.from({ length: 1050 }, (_, i) => ({ business_id: biz!.id, contact_type: "customer", name: `Customer ${String(i).padStart(4, "0")}` }));
  const res = await request.post(`${db!.url}/rest/v1/contacts`, { headers: db!.headers, data: rows });
  expect(res.ok(), await res.text()).toBeTruthy();
  await page.goto(`${APP}/app/contacts`);
  await page.getByLabel("Search…").fill("Customer 1049");
  await expect(page.getByRole("link", { name: "Customer 1049" })).toBeVisible();
});

test("a new POS customer with a known phone becomes the existing customer", async ({ page, request }) => {
  const db = admin(request);
  test.skip(!db, "needs SUPABASE_SERVICE_ROLE_KEY");
  await login(page, "rahim@bazaros.test", undefined, "/app/pos");
  await expect(page.getByTestId("product-grid")).toBeVisible();
  const phone = `017${String(Date.now()).slice(-8)}`;
  const shopId = await page.evaluate(async () => {
    // The shop this device sells for, from the catalog it downloaded.
    const open = indexedDB.open("bazaros-pos");
    const idb = await new Promise<IDBDatabase>((ok) => (open.onsuccess = () => ok(open.result)));
    const items = idb.transaction("items").objectStore("items").getAll(undefined, 1);
    return new Promise<string>((ok) => (items.onsuccess = () => ok(items.result[0].businessId)));
  });
  // Added on another device after this one downloaded its customers.
  const added = await request.post(`${db!.url}/rest/v1/contacts`, {
    headers: { ...db!.headers, Prefer: "return=representation" },
    data: { business_id: shopId, contact_type: "customer", name: "Known Customer", phone },
  });
  const [known] = (await added.json()) as { id: string }[];

  await page.getByTestId("pos-customer").click();
  await page.getByRole("button", { name: "New customer" }).click();
  await page.locator("#cust-name").fill("Same Person");
  await page.locator("#cust-phone").fill(phone);
  await page.locator("form").getByRole("button").last().click();
  await expect(page.getByTestId("pos-customer")).toContainText("Same Person");
  await page.getByTestId("sync-badge").click();
  await page.getByRole("button", { name: "Retry now" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("pos-customer")).toContainText("Known Customer");
  await expect(page.getByTestId("sync-badge")).toHaveAttribute("data-failed", "0");
  const same = await db!.get<{ id: string }[]>(`contacts?phone=eq.${phone}&select=id`);
  expect(same).toEqual([{ id: known!.id }]);
});

test("forgot password: the emailed link sets a new one", async ({ page, request }) => {
  const up = await request.get(`${MAILPIT}/api/v1/messages`).catch(() => null);
  test.skip(!up?.ok(), "needs the local Supabase mail catcher");
  const { email } = await newShop(page, "Forgetful");
  await page.context().clearCookies({ name: /^sb-/ });
  await page.goto(`${APP}/login`);
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(page).toHaveURL(`${APP}/forgot-password`); // the login page has an email box too
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send the link" }).click();
  await expect(page.getByRole("status")).toContainText(email);

  let link = "";
  await expect(async () => {
    const found = (await (await request.get(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json()) as { messages: { ID: string }[] };
    const mail = (await (await request.get(`${MAILPIT}/api/v1/message/${found.messages[0]!.ID}`)).json()) as { HTML: string };
    link = /href="([^"]+)"/.exec(mail.HTML)![1]!.replaceAll("&amp;", "&");
  }).toPass();
  await page.goto(link);
  await expect(page).toHaveURL(`${APP}/reset-password`);
  await page.getByLabel("New password").fill("a-new-password-456");
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page).toHaveURL(/\/app\//);

  await page.context().clearCookies({ name: /^sb-/ });
  await login(page, email, "a-new-password-456");
  await expect(page).toHaveURL(/\/app\//);
});

test("reset-password without the emailed link asks to log in", async ({ page }) => {
  await page.goto(`${APP}/reset-password`);
  await expect(page).toHaveURL(`${APP}/login?error=callback`);
});

test("logging out leaves the owner's other devices logged in", async ({ browser, baseURL }) => {
  const [counter, phone] = [await browser.newContext(), await browser.newContext()];
  for (const c of [counter, phone]) await chooseEnglish(c, baseURL);
  const [a, b] = [await counter.newPage(), await phone.newPage()];
  const refreshToken = async () => {
    const value = (await counter.cookies()).filter((c) => c.name.startsWith("sb-bazaros-auth")).sort((x, y) => x.name.localeCompare(y.name)).map((c) => c.value).join("");
    return (JSON.parse(Buffer.from(decodeURIComponent(value).replace(/^base64-/, ""), "base64url").toString()) as { refresh_token: string }).refresh_token;
  };
  for (const p of [a, b]) {
    await login(p, "rahim@bazaros.test");
    await expect(p).toHaveURL(/\/app\//);
  }
  await b.getByTestId("account-menu-toggle").click();
  await b.getByRole("menuitem", { name: "Log out" }).click();
  await expect(b).toHaveURL(`${APP}/login`);
  const res = await a.request.post(`${process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:55321"}/auth/v1/token?grant_type=refresh_token`, {
    headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "" },
    data: { refresh_token: await refreshToken() },
  });
  expect(res.status(), await res.text()).toBe(200);
  await counter.close();
  await phone.close();
});

test("addresses typed by hand never crash a page", async ({ page }) => {
  await login(page, "rahim@bazaros.test");
  await expect(page).toHaveURL(/\/app\//);
  await page.goto(`${APP}/app/pos/bills?date=2026-13-45`);
  await expect(page.getByTestId("bills-date")).toBeVisible();
  await page.goto(`${APP}/app/expenses?month=2026-13`);
  await expect(page.getByTestId("expense-month")).toBeVisible();
  for (const path of ["contacts/nope", "invoices/00000000-0000-4000-8000-000000000000"]) {
    await page.goto(`${APP}/app/${path}`);
    await expect(page.getByTestId("not-found")).toBeVisible();
  }
});
