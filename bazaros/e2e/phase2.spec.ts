import { expect, test, type BrowserContext, type Page } from "@playwright/test";

const APP = "/saas/bazaros";
const DEMO_PASSWORD = "BazarOS-demo-2026";

/** BazarOS is Bangla by default; most flows below are asserted in English via the saved choice. */
async function chooseEnglish(context: BrowserContext, baseURL: string | undefined) {
  // Same name and path the app uses, so the in-app toggle overwrites it rather than adding a second cookie.
  const { hostname } = new URL(baseURL ?? "http://localhost:3000");
  await context.addCookies([{ name: "bazaros-lang", value: "en", domain: hostname, path: APP, sameSite: "Lax" }]);
}

async function login(page: Page, email: string, password = DEMO_PASSWORD, next?: string) {
  await page.goto(`${APP}/login${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}

test.describe("Bangla first", () => {
  test("an English-language browser still gets the Bangla site by default", async ({ page }) => {
    await page.goto(APP); // the project's browser locale is en-US
    await expect(page.locator("html")).toHaveAttribute("lang", "bn");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("দোকানের পুরো হিসাব এক স্ক্রিনে — বিক্রি, স্টক, বাকি আর ক্যাশ");
    await expect(page.getByRole("link", { name: "ফ্রি শুরু করুন" }).first()).toBeVisible();
    await expect(page.getByTestId("preview-total")).toHaveText("৳৩৬২.৫০");
    await page.goto(`${APP}/login`);
    await expect(page.getByRole("heading", { name: "আবার স্বাগতম!" })).toBeVisible();
  });
});

test.describe("landing", () => {
  test.beforeEach(async ({ context, baseURL }) => chooseEnglish(context, baseURL));

  test("renders, switches language and runs the preview", async ({ page }) => {
    await page.goto(APP);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Run your shop from one screen: sales, stock, baki and cash");
    // Rupantorsoft navbar + breadcrumb link back to the software hub
    await expect(page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Our software" })).toHaveAttribute("href", "https://rupantorsoft.com/saas");

    // Interactive POS preview: default cart is 2.5 kg rice (৳187.50) + 1 oil (৳175) = ৳362.50
    await expect(page.getByTestId("preview-total")).toHaveText("৳362.50");
    await page.getByRole("button", { name: /Eggs \(dozen\)/ }).click();
    await expect(page.getByTestId("preview-total")).toHaveText("৳512.50");
    // cash ৳200 + bKash ৳150 → due ৳162.50
    await expect(page.getByTestId("preview-due")).toHaveText("৳162.50");

    // BDT pricing, yearly = 10 × monthly
    await expect(page.getByTestId("price-starter")).toHaveText("৳499");
    await page.getByRole("radio", { name: /Yearly/ }).click();
    await expect(page.getByTestId("price-starter")).toHaveText("৳4,990");

    await page.getByRole("button", { name: /Language/ }).first().click();
    await expect(page.locator("html")).toHaveAttribute("lang", "bn");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("দোকানের পুরো হিসাব এক স্ক্রিনে — বিক্রি, স্টক, বাকি আর ক্যাশ");
    await expect(page.getByTestId("price-starter")).toHaveText("৳৪,৯৯০");
    // The language cookie is scoped to the base path
    const lang = (await page.context().cookies()).find((c) => c.name === "bazaros-lang");
    expect(lang?.value).toBe("bn");
    expect(lang?.path).toBe(APP);
  });
});

test.describe("auth guard and redirects", () => {
  test.beforeEach(async ({ context, baseURL }) => chooseEnglish(context, baseURL));

  test("/app requires a session and remembers where you were going", async ({ page }) => {
    await page.goto(`${APP}/app/expenses`);
    await expect(page).toHaveURL(`${APP}/login?next=%2Fapp%2Fexpenses`);
  });

  test("wrong password shows a bilingual error", async ({ page }) => {
    await login(page, "rahim@bazaros.test", "wrong-password");
    // (Next.js also renders an empty role="alert" route announcer, so match by text.)
    await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toHaveText("Wrong email or password.");
  });

  test("next= cannot redirect off-site", async ({ page }) => {
    await login(page, "rahim@bazaros.test", DEMO_PASSWORD, "https://evil.example/steal");
    await expect(page).toHaveURL(`${APP}/app/pos`);
  });

  test("a bad email link lands on login with a message", async ({ page }) => {
    await page.goto(`${APP}/auth/callback?code=not-a-real-code&next=/app`);
    await expect(page).toHaveURL(`${APP}/login?error=callback`);
    await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toContainText("expired");
  });

  test("a valid email link signs you in and continues to next", async ({ page, request }) => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    test.skip(!url || !serviceKey, "needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (local stack)");
    const res = await request.post(`${url}/auth/v1/admin/generate_link`, {
      headers: { apikey: serviceKey!, Authorization: `Bearer ${serviceKey}` },
      data: { type: "magiclink", email: "nadia@bazaros.test" },
    });
    expect(res.ok()).toBeTruthy();
    const { hashed_token } = (await res.json()) as { hashed_token: string };
    await page.goto(`${APP}/auth/callback?token_hash=${hashed_token}&type=magiclink&next=%2Fapp%2Fsettings`);
    await expect(page).toHaveURL(`${APP}/app/settings`);
    await expect(page.getByText("Signed in as nadia@bazaros.test")).toBeVisible();
    for (const c of (await page.context().cookies()).filter((c) => c.name.startsWith("sb-bazaros-auth"))) {
      expect(c.path).toBe(APP);
    }
  });
});

test.describe("workspace", () => {
  test.beforeEach(async ({ context, baseURL }) => chooseEnglish(context, baseURL));

  test("retail owner lands on the POS; session cookie is scoped to /saas/bazaros", async ({ page }) => {
    await login(page, "rahim@bazaros.test", DEMO_PASSWORD, "/app/pos");
    await expect(page).toHaveURL(`${APP}/app/pos`);
    await expect(page.getByTestId("workspace-name")).toHaveText("Rahim General Store");
    await expect(page.getByRole("link", { name: "Counter POS" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Counter POS" })).toBeVisible();

    const auth = (await page.context().cookies()).filter((c) => c.name.startsWith("sb-bazaros-auth"));
    expect(auth.length).toBeGreaterThan(0);
    for (const c of auth) expect(c.path).toBe(APP);

    // Logged-in users skip the auth screens
    await page.goto(`${APP}/login`);
    await expect(page).toHaveURL(`${APP}/app/pos`);
  });

  test("service owner never sees retail screens", async ({ page }) => {
    await login(page, "nadia@bazaros.test");
    await expect(page).toHaveURL(`${APP}/app/invoices`);
    await expect(page.getByRole("link", { name: "Counter POS" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Stock" })).toHaveCount(0);
    await page.goto(`${APP}/app/pos`);
    await expect(page).toHaveURL(`${APP}/app/invoices`);
  });

  test("a cashier cannot change the workspace mode", async ({ page }) => {
    await login(page, "karim@bazaros.test");
    await expect(page).toHaveURL(`${APP}/app/pos`);
    await page.goto(`${APP}/app/settings`);
    await expect(page.getByRole("button", { name: "Switch to service" })).toBeDisabled();
    await expect(page.getByText("Only the owner can change the workspace mode.")).toBeVisible();
  });

  test("sign up → onboarding (service) → switch to retail → log out", async ({ page }) => {
    const email = `e2e-${Date.now()}@bazaros.test`;
    await page.goto(`${APP}/signup`);
    await page.getByLabel("Your name").fill("E2E Tester");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("e2e-password-123");
    await page.getByRole("button", { name: "Create account" }).click();

    await expect(page).toHaveURL(`${APP}/onboarding`);
    // Before onboarding, /app sends you back here
    await page.goto(`${APP}/app`);
    await expect(page).toHaveURL(`${APP}/onboarding`);

    await page.getByText("Service business").click();
    await page.getByLabel("Business name").fill("E2E Digital Agency");
    await page.getByLabel(/Name in Bangla/).fill("ই২ই ডিজিটাল এজেন্সি");
    await page.getByLabel(/Business phone/).fill("01700-000000");
    await page.getByRole("button", { name: "Create workspace" }).click();

    await expect(page).toHaveURL(`${APP}/app/invoices`);
    await expect(page.getByTestId("workspace-mode")).toHaveText("Service business");
    await expect(page.getByRole("link", { name: "Counter POS" })).toHaveCount(0);

    await page.getByRole("link", { name: "Settings" }).click();
    await page.getByRole("button", { name: "Switch to retail" }).click();
    await expect(page.getByRole("status")).toHaveText("Workspace mode updated.");
    await expect(page.getByTestId("workspace-mode")).toHaveText("Retail shop");
    await expect(page.getByRole("link", { name: "Counter POS" })).toBeVisible();

    await page.getByRole("button", { name: "Log out" }).click();
    await expect(page).toHaveURL(`${APP}/login`);
    await page.goto(`${APP}/app`);
    await expect(page).toHaveURL(/\/saas\/bazaros\/login\?next=/);
  });
});
