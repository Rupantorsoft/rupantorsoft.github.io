import { expect, test, type Page } from "@playwright/test";
import { admin, APP, chooseEnglish, login, openAccountMenu } from "./helpers";

// Phase 5: role guards, the audit log, subscription billing (against e2e/mock-gateway.mjs) and the
// offline-capable PWA. Billing tests need the app started with the E2E gateway settings in
// playwright.config.ts, plus SUPABASE_SERVICE_ROLE_KEY.

const MOCK = "http://127.0.0.1:4010";

test.beforeEach(async ({ context, baseURL }) => {
  await chooseEnglish(context, baseURL);
});

async function signIn(page: Page, email: string) {
  await login(page, email);
  await expect(page).toHaveURL(/\/app\//);
}

/** A brand-new owner with their own retail shop, so billing tests never touch the demo data. */
async function newShopOwner(page: Page): Promise<{ email: string; shop: string }> {
  const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const email = `e2e-bill-${stamp}@bazaros.test`;
  const shop = `E2E Billing Shop ${stamp}`;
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

async function choosePlan(page: Page, plan: "starter" | "growth" | "pro", period: "monthly" | "yearly", provider: "bkash" | "sslcommerz" | "rupantorpay") {
  await page.goto(`${APP}/app/settings/billing`);
  await page.getByTestId(`plan-${plan}`).check();
  if (period === "yearly") await page.getByTestId("period-yearly").check();
  await page.getByTestId(`provider-${provider}`).check();
  await page.getByTestId("pay-button").click();
}

interface SubRow {
  plan: string;
  status: string;
  provider: string | null;
}
interface PayRow {
  status: string;
  amount: number;
  plan: string;
  provider_trx_id: string | null;
  failure_reason: string | null;
}

async function billingState(request: Parameters<typeof admin>[0], shop: string) {
  const db = admin(request)!;
  const [biz] = await db.get<{ id: string }[]>(`businesses?name=eq.${encodeURIComponent(shop)}&select=id`);
  const subs = await db.get<SubRow[]>(`subscriptions?business_id=eq.${biz!.id}&select=plan,status,provider`);
  const pays = await db.get<PayRow[]>(`subscription_payments?business_id=eq.${biz!.id}&select=status,amount,plan,provider_trx_id,failure_reason&order=created_at.desc`);
  const audit = await db.get<{ action: string }[]>(`audit_logs?business_id=eq.${biz!.id}&action=like.subscription.*&select=action`);
  return { sub: subs[0]!, pays, audit: audit.map((a) => a.action) };
}

test.describe("role guards", () => {
  test("a cashier only sees the counter sections and is sent back from the rest", async ({ page }) => {
    await signIn(page, "karim@bazaros.test");
    const nav = page.getByRole("navigation", { name: "Workspace" });
    await expect(nav.getByRole("link")).toHaveText(["POS", "Customers", "Closing"]);
    await openAccountMenu(page);
    await expect(page.getByRole("menuitem", { name: "Settings" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Audit log" })).toHaveCount(0);
    await expect(page.getByRole("menuitem", { name: "Plan & billing" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    for (const section of ["expenses", "cashflow", "audit", "inventory", "invoices"]) {
      await page.goto(`${APP}/app/${section}`);
      await expect(page).toHaveURL(`${APP}/app/pos`);
    }
    await page.goto(`${APP}/app/settings/billing`);
    await expect(page).toHaveURL(`${APP}/app/settings`);
    await expect(page.getByTestId("billing-link")).toHaveCount(0);
  });

  test("the owner sees every section, including the audit log", async ({ page }) => {
    await signIn(page, "rahim@bazaros.test");
    const nav = page.getByRole("navigation", { name: "Workspace" });
    await expect(nav.getByRole("link")).toHaveText(["POS", "Stock", "Invoices", "Customers", "Expenses", "Cash flow", "Closing"]);
    await expect(page.getByRole("link", { name: "New sale" })).toHaveAttribute("href", `${APP}/app/pos`);
    await openAccountMenu(page);
    for (const item of ["Settings", "Plan & billing", "Audit log", "All our software", "Log out"]) {
      await expect(page.getByRole("menuitem", { name: item })).toBeVisible();
    }
    // Escape closes the menu and gives focus back to the avatar
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toBeHidden();
    await expect(page.getByTestId("account-menu-toggle")).toBeFocused();
  });
});

test.describe("audit log", () => {
  test("shows voids, overrides, backdated expenses and cash differences, with filters and export", async ({ page }) => {
    await signIn(page, "rahim@bazaros.test");
    await openAccountMenu(page);
    await page.getByRole("menuitem", { name: "Audit log" }).click();
    await expect(page).toHaveURL(`${APP}/app/audit`);
    const rows = page.getByTestId("audit-rows");
    // From the demo seed (004): a price override at the counter, a backdated expense, damaged soap, a ৳20 short closing.
    await expect(rows.locator('tr[data-action="sale.price_override"]').first()).toBeVisible();
    await expect(rows.locator('tr[data-action="expense.backdated"]').first()).toBeVisible();
    await expect(rows.locator('tr[data-action="register.variance"]').first()).toContainText("Cash over / short at closing");

    await page.getByTestId("audit-filter-register").click();
    await expect(page).toHaveURL(`${APP}/app/audit?group=register`);
    const actions = await rows.locator("tr[data-action]").evaluateAll((trs) => trs.map((tr) => tr.getAttribute("data-action")));
    expect(actions.length).toBeGreaterThan(0);
    expect(actions.every((a) => a!.startsWith("register."))).toBe(true);

    const [csv] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "CSV" }).click()]);
    const text = await (await csv.createReadStream()).toArray().then((c) => Buffer.concat(c).toString("utf8"));
    expect(text).toContain("What happened");
    expect(text).toContain("Cash over / short at closing");
  });
});

test.describe("subscription billing (mock bKash / SSLCommerz)", () => {
  test.beforeEach(async ({ request }) => {
    test.skip(!admin(request), "needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (local stack)");
    const up = await request.get(`${MOCK}/health`).catch(() => null);
    test.skip(!up?.ok(), "mock gateway not running");
  });

  test("bKash: pay Growth monthly → plan active, audited, and a replayed callback changes nothing", async ({ page, request }) => {
    const { shop } = await newShopOwner(page);
    await page.goto(`${APP}/app/settings`);
    await page.getByTestId("billing-link").click();
    await expect(page.getByTestId("current-plan")).toHaveText("Starter");
    await expect(page.getByTestId("plan-status")).toHaveText("Free trial");

    await choosePlan(page, "growth", "monthly", "bkash");
    await expect(page).toHaveURL(new RegExp(`^${MOCK}/bkash/pay`));
    await expect(page.getByText("Pay ৳999.00 to BazarOS")).toBeVisible();
    const callback = await page.locator("#pay").getAttribute("href");
    await page.locator("#pay").click();

    await expect(page).toHaveURL(`${APP}/app/settings/billing?billing=success`);
    await expect(page.getByTestId("billing-outcome")).toHaveAttribute("data-outcome", "success");
    await expect(page.getByTestId("current-plan")).toHaveText("Growth");
    await expect(page.getByTestId("plan-status")).toHaveText("Active");
    await expect(page.getByTestId("payment-rows").locator('tr[data-status="paid"]')).toHaveCount(1);

    let state = await billingState(request, shop);
    expect(state.sub).toEqual({ plan: "growth", status: "active", provider: "bkash" });
    expect(state.pays[0]).toMatchObject({ status: "paid", amount: 999, plan: "growth" });
    expect(state.pays[0]!.provider_trx_id).toMatch(/^MOCKTRX/);
    expect(state.audit).toContain("subscription.paid");

    // The browser hitting the bKash callback again (refresh / back button) is harmless.
    const paymentID = new URL(callback!).searchParams.get("paymentID")!;
    await page.goto(`${APP}/api/webhooks/bkash/callback?paymentID=${paymentID}&status=success`);
    await expect(page.getByTestId("billing-outcome")).toHaveAttribute("data-outcome", "success");
    state = await billingState(request, shop);
    expect(state.pays.filter((p) => p.status === "paid")).toHaveLength(1);
    expect(state.audit.filter((a) => a === "subscription.paid")).toHaveLength(1);
  });

  test("bKash: a cancelled payment, and a payment for the wrong amount, never change the plan", async ({ page, request }) => {
    const { shop } = await newShopOwner(page);
    await choosePlan(page, "pro", "monthly", "bkash");
    await page.locator("#cancel").click();
    await expect(page.getByTestId("billing-outcome")).toHaveAttribute("data-outcome", "canceled");

    await choosePlan(page, "pro", "monthly", "bkash");
    await page.locator("#pay-wrong-amount").click();
    await expect(page.getByTestId("billing-outcome")).toHaveAttribute("data-outcome", "failed");
    await expect(page.getByTestId("current-plan")).toHaveText("Starter");

    const state = await billingState(request, shop);
    expect(state.sub.plan).toBe("starter");
    expect(state.pays.map((p) => p.status)).toEqual(["failed", "canceled"]);
    expect(state.pays[0]!.failure_reason).toBe("amount_mismatch");
    expect(state.audit).toEqual(["subscription.amount_mismatch"]);
  });

  test("SSLCommerz: pay Pro yearly → IPN + browser return settle it exactly once", async ({ page, request }) => {
    const { shop } = await newShopOwner(page);
    await choosePlan(page, "pro", "yearly", "sslcommerz");
    await expect(page).toHaveURL(new RegExp(`^${MOCK}/sslc/pay`));
    await expect(page.getByText("Pay ৳19990.00")).toBeVisible();
    await page.locator("#pay").click();
    await page.getByRole("button", { name: "Return to merchant" }).click();

    await expect(page).toHaveURL(`${APP}/app/settings/billing?billing=success`);
    await expect(page.getByTestId("current-plan")).toHaveText("Pro");
    const state = await billingState(request, shop);
    expect(state.sub).toEqual({ plan: "pro", status: "active", provider: "sslcommerz" });
    expect(state.pays).toHaveLength(1);
    expect(state.pays[0]).toMatchObject({ status: "paid", amount: 19990 });
    expect(state.pays[0]!.provider_trx_id).toMatch(/^BANK/);
    expect(state.audit).toEqual(["subscription.paid"]);
  });

  test("SSLCommerz: paying on the first page after starting a second checkout still starts the plan", async ({ page, request, context }) => {
    const { shop } = await newShopOwner(page);
    await choosePlan(page, "pro", "yearly", "sslcommerz");
    await expect(page).toHaveURL(new RegExp(`^${MOCK}/sslc/pay`));
    const second = await context.newPage();
    await choosePlan(second, "starter", "monthly", "sslcommerz");
    await expect(second).toHaveURL(new RegExp(`^${MOCK}/sslc/pay`));
    expect((await billingState(request, shop)).pays.map((p) => p.status)).toEqual(["pending", "canceled"]);

    await page.locator("#pay").click();
    await page.getByRole("button", { name: "Return to merchant" }).click();
    await expect(page).toHaveURL(`${APP}/app/settings/billing?billing=success`);
    const state = await billingState(request, shop);
    expect(state.sub).toEqual({ plan: "pro", status: "active", provider: "sslcommerz" });
    expect(state.audit).toEqual(["subscription.paid"]);
  });

  test("RupantorPay: webhook + browser return settle a payment exactly once", async ({ page, request }) => {
    const { shop } = await newShopOwner(page);
    await choosePlan(page, "growth", "monthly", "rupantorpay");
    await expect(page).toHaveURL(new RegExp(`^${MOCK}/rupantorpay/pay`));
    await expect(page.getByText("Pay ৳999.00")).toBeVisible();
    await page.locator("#pay").click();

    await expect(page).toHaveURL(`${APP}/app/settings/billing?billing=success`);
    await expect(page.getByTestId("current-plan")).toHaveText("Growth");
    const state = await billingState(request, shop);
    expect(state.sub).toEqual({ plan: "growth", status: "active", provider: "rupantorpay" });
    expect(state.pays).toHaveLength(1);
    expect(state.pays[0]).toMatchObject({ status: "paid", amount: 999 });
    expect(state.pays[0]!.provider_trx_id).toMatch(/^RP/);
    expect(state.audit).toEqual(["subscription.paid"]);
  });

  test("RupantorPay: a payment confirmed later is picked up with Check again", async ({ page, request }) => {
    const { shop } = await newShopOwner(page);
    await choosePlan(page, "starter", "monthly", "rupantorpay");
    const id = new URL(page.url()).searchParams.get("id")!;
    await page.locator("#pay-later").click();
    await expect(page.getByTestId("billing-outcome")).toHaveAttribute("data-outcome", "error");
    await page.getByTestId("recheck-payment").click();
    await expect(page.getByTestId("billing-outcome")).toHaveAttribute("data-outcome", "error");
    expect((await billingState(request, shop)).pays[0]!.status).toBe("pending");

    await request.post(`${MOCK}/rupantorpay/confirm?id=${id}`);
    await page.getByTestId("recheck-payment").click();
    await expect(page.getByTestId("billing-outcome")).toHaveAttribute("data-outcome", "success");
    expect((await billingState(request, shop)).sub).toEqual({ plan: "starter", status: "active", provider: "rupantorpay" });
  });

  test("RupantorPay: a payment made while the gateway can't be asked is not lost", async ({ page, request }) => {
    const { shop } = await newShopOwner(page);
    await choosePlan(page, "starter", "monthly", "rupantorpay");
    const id = new URL(page.url()).searchParams.get("id")!;
    await page.locator("#pay-outage").click();
    await expect(page.getByTestId("billing-outcome")).toHaveAttribute("data-outcome", "error");

    await request.post(`${MOCK}/rupantorpay/confirm?id=${id}`);
    await page.getByTestId("recheck-payment").click();
    await expect(page.getByTestId("billing-outcome")).toHaveAttribute("data-outcome", "success");
    expect((await billingState(request, shop)).sub).toEqual({ plan: "starter", status: "active", provider: "rupantorpay" });
  });

  test("RupantorPay: cancel, a wrong amount and someone else's payment never change the plan", async ({ page, request }) => {
    const { shop } = await newShopOwner(page);
    await choosePlan(page, "pro", "monthly", "rupantorpay");
    await page.locator("#cancel").click();
    await expect(page.getByTestId("billing-outcome")).toHaveAttribute("data-outcome", "canceled");

    await choosePlan(page, "pro", "monthly", "rupantorpay");
    await page.locator("#pay-wrong-amount").click();
    await expect(page.getByTestId("billing-outcome")).toHaveAttribute("data-outcome", "review");

    // Pay for one checkout, then claim the same transaction for a newer one.
    await choosePlan(page, "pro", "monthly", "rupantorpay");
    const id = new URL(page.url()).searchParams.get("id")!;
    await request.post(`${MOCK}/rupantorpay/confirm?id=${id}`);
    await choosePlan(page, "pro", "monthly", "rupantorpay");
    const db = admin(request)!;
    const [biz] = await db.get<{ id: string }[]>(`businesses?name=eq.${encodeURIComponent(shop)}&select=id`);
    const [open] = await db.get<{ id: string }[]>(`subscription_payments?business_id=eq.${biz!.id}&status=eq.pending&select=id`);
    const hook = `${APP}/api/webhooks/rupantorpay/notify/${open!.id}`;
    expect((await request.post(hook, { data: { transactionId: id, status: "COMPLETED" } })).status()).toBe(500);
    expect((await request.post(hook, { data: { transactionId: "RPFAKE", status: "COMPLETED" } })).status()).toBe(500);
    expect((await request.post(hook, { data: { status: "COMPLETED" } })).status()).toBe(400);

    const state = await billingState(request, shop);
    expect(state.sub.plan).toBe("starter");
    expect(state.sub.status).toBe("trialing");
    expect(state.pays.map((p) => p.status)).toEqual(["pending", "canceled", "failed", "canceled"]);
  });

  test("forged or cross-site requests are refused", async ({ page, request }) => {
    const { shop } = await newShopOwner(page);
    // Start a real pending SSLCommerz checkout, then leave the gateway without paying.
    await choosePlan(page, "starter", "monthly", "sslcommerz");
    await expect(page).toHaveURL(new RegExp(`^${MOCK}/sslc/pay`));
    let state = await billingState(request, shop);
    expect(state.pays[0]!.status).toBe("pending");
    const db = admin(request)!;
    const [biz] = await db.get<{ id: string }[]>(`businesses?name=eq.${encodeURIComponent(shop)}&select=id`);
    const [pending] = await db.get<{ id: string }[]>(`subscription_payments?business_id=eq.${biz!.id}&status=eq.pending&select=id`);

    // 1. An unsigned "FAILED" IPN for that checkout: acknowledged, but the payment stays pending.
    const ipn = await request.post(`${APP}/api/webhooks/sslcommerz/ipn`, { form: { tran_id: pending!.id, status: "FAILED" } });
    expect(ipn.status()).toBe(200);
    // 2. A "VALID" IPN with a made-up val_id: the validation API says no, nothing is paid.
    const fake = await request.post(`${APP}/api/webhooks/sslcommerz/ipn`, { form: { tran_id: pending!.id, status: "VALID", val_id: "FAKE", amount: "499.00" } });
    expect(fake.status()).toBe(500);
    // 3. A bKash callback for a payment we never created.
    const cb = await request.get(`${APP}/api/webhooks/bkash/callback?paymentID=NOPE123&status=success`, { maxRedirects: 0 });
    expect(cb.status()).toBe(303);
    expect(cb.headers().location).toContain("billing=error");
    // 4. Checkout posted from another site (no same-origin Origin header).
    const csrf = await request.post(`${APP}/api/billing/checkout`, {
      form: { plan: "pro", period: "monthly", provider: "bkash" },
      headers: { Origin: "https://evil.example" },
      maxRedirects: 0,
    });
    expect(csrf.status()).toBe(403);

    state = await billingState(request, shop);
    expect(state.pays.map((p) => p.status)).toEqual(["pending"]);
    expect(state.sub.plan).toBe("starter");
  });
});

test.describe("installable app (PWA)", () => {
  test("manifest: scoped to /saas/bazaros/, starts at the POS, has icons", async ({ request }) => {
    const res = await request.get(`${APP}/manifest.webmanifest`);
    const m = (await res.json()) as { scope: string; start_url: string; icons: { src: string; purpose?: string }[] };
    expect(m.scope).toBe(`${APP}/`);
    expect(m.start_url).toBe(`${APP}/app/pos`);
    expect(m.icons.some((i) => i.purpose === "maskable")).toBe(true);
    for (const icon of m.icons) expect((await request.get(icon.src)).ok()).toBe(true);
    const sw = await request.get(`${APP}/sw.js`);
    expect(sw.ok()).toBe(true);
    expect(sw.headers()["cache-control"]).toContain("no-cache");
  });

  test("the POS starts with no internet, and signing out forgets the cached page", async ({ page, context }) => {
    await signIn(page, "karim@bazaros.test");
    await page.goto(`${APP}/app/pos`);
    await expect(page.getByTestId("product-grid")).toBeVisible({ timeout: 15_000 });
    const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
    expect(new URL(scope).pathname).toBe(`${APP}/`);
    // Wait until the worker has kept the POS page.
    await expect
      .poll(() => page.evaluate(async (url) => !!(await caches.match(url)), `${new URL(page.url()).origin}${APP}/app/pos`), { timeout: 15_000 })
      .toBe(true);

    // Cold start offline: a brand-new tab, no network at all.
    await context.setOffline(true);
    const tab = await context.newPage();
    await tab.goto(`${APP}/app/pos`);
    await expect(tab.getByTestId("product-grid")).toBeVisible({ timeout: 15_000 });
    await tab.getByTestId("pos-search").fill("SOAP-100");
    await tab.getByTestId("pos-search").press("Enter");
    await expect(tab.getByTestId("cart-total")).toHaveText("৳55.00");
    // A page that isn't kept offline shows the offline screen instead of the browser's error page.
    await tab.goto(`${APP}/app/contacts`);
    await expect(tab.getByRole("heading", { name: "You're offline" })).toBeVisible();
    await tab.close();
    await context.setOffline(false);

    // Sign out → the login page tells the worker to drop the cached POS.
    await page.goto(`${APP}/app/settings`);
    await openAccountMenu(page);
    await page.getByRole("menuitem", { name: "Log out" }).click();
    await expect(page).toHaveURL(/\/login/);
    await expect
      .poll(() => page.evaluate(async (url) => !!(await caches.match(url)), `${new URL(page.url()).origin}${APP}/app/pos`), { timeout: 10_000 })
      .toBe(false);
  });
});

test.describe("bills: void a POS bill", () => {
  test("the owner voids a bill: stock comes back, money is reversed, the audit log records it", async ({ page, request }) => {
    const db = admin(request);
    test.skip(!db, "needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (local stack)");
    const stock = async () => (await db!.get<{ on_hand: number }[]>("v_product_stock?sku=eq.SOAP-100&select=on_hand"))[0]!.on_hand;
    await page.addInitScript(() => { window.print = () => {}; });
    await signIn(page, "rahim@bazaros.test");
    await page.goto(`${APP}/app/pos`);
    await expect(page.getByTestId("product-grid")).toBeVisible({ timeout: 15_000 });
    const before = await stock();
    await page.getByTestId("pos-search").fill("SOAP-100");
    await page.getByTestId("pos-search").press("Enter");
    await page.keyboard.press("F9");
    await page.getByRole("button", { name: "Complete sale" }).click();
    await expect(page.getByTestId("sale-status")).toHaveAttribute("data-status", "synced", { timeout: 15_000 });
    const receipt = ((await page.getByTestId("receipt-preview").textContent()) ?? "").match(/MAIN-[A-Z2-9]{4}-\d{6}/)![0];
    await page.getByRole("button", { name: "New sale" }).click();
    expect(await stock()).toBe(before - 1);

    await page.getByTestId("bills-link").click();
    await expect(page).toHaveURL(`${APP}/app/pos/bills`);
    const row = page.locator(`tr[data-receipt="${receipt}"]`);
    await expect(row).toHaveAttribute("data-status", "completed");
    // The same bill is on the invoices page's counter tab.
    await page.goto(`${APP}/app/invoices`);
    await page.getByTestId("counter-bills-tab").click();
    await expect(page).toHaveURL(`${APP}/app/invoices?view=counter`);
    await expect(row).toHaveAttribute("data-status", "completed");
    await row.getByRole("button", { name: `Void bill: ${receipt}` }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Reason").fill("E2E wrong item");
    await dialog.getByRole("button", { name: "Void bill" }).click();
    await expect(row).toHaveAttribute("data-status", "voided");

    expect(await stock()).toBe(before);
    const [sale] = await db!.get<{ id: string; status: string }[]>(`sales?receipt_no=eq.${receipt}&select=id,status`);
    expect(sale!.status).toBe("voided");
    const ledger = await db!.get<{ amount: number }[]>(`cash_ledger?sale_id=eq.${sale!.id}&select=amount`);
    expect(ledger.reduce((s, l) => s + l.amount, 0)).toBe(0);
    const audit = await db!.get<{ reason: string }[]>(`audit_logs?entity_id=eq.${sale!.id}&action=eq.sale.voided&select=reason`);
    expect(audit).toEqual([{ reason: "E2E wrong item" }]);
  });

  test("a cashier can see the day's bills but not void them", async ({ page }) => {
    await signIn(page, "karim@bazaros.test");
    await page.goto(`${APP}/app/pos/bills`);
    await expect(page.getByTestId("bill-rows")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Void bill/ })).toHaveCount(0);
  });
});
