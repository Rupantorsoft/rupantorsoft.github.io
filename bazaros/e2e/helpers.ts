import { expect, type APIRequestContext, type BrowserContext, type Page } from "@playwright/test";

export const APP = "/saas/bazaros";
export const DEMO_PASSWORD = "BazarOS-demo-2026";

/** BazarOS is Bangla by default; flows asserted in English set the saved choice first. */
export async function chooseEnglish(context: BrowserContext, baseURL: string | undefined) {
  // Same name and path the app uses, so the in-app toggle overwrites it rather than adding a second cookie.
  const { hostname } = new URL(baseURL ?? "http://localhost:3000");
  await context.addCookies([{ name: "bazaros-lang", value: "en", domain: hostname, path: APP, sameSite: "Lax" }]);
}

export async function login(page: Page, email: string, password = DEMO_PASSWORD, next?: string) {
  await page.goto(`${APP}/login${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}

/** Server-side truth via the service role (local stack only). Undefined when the env isn't set. */
export function admin(request: APIRequestContext) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return undefined;
  const headers = { apikey: key, Authorization: `Bearer ${key}` };
  return {
    url,
    headers,
    async get<T>(path: string): Promise<T> {
      const res = await request.get(`${url}/rest/v1/${path}`, { headers });
      expect(res.ok(), await res.text()).toBeTruthy();
      return (await res.json()) as T;
    },
  };
}

/** Opens the avatar account menu in the app bar (Settings, Plan & billing, Audit log, Log out live there). */
export async function openAccountMenu(page: Page) {
  await page.getByTestId("account-menu-toggle").click();
  await expect(page.getByRole("menu")).toBeVisible();
}

/** Signs up a new owner with a new retail shop on its free trial, so the demo shops stay as they are. (English UI.) */
export async function newShop(page: Page, name: string): Promise<{ email: string; shop: string }> {
  const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const email = `e2e-${stamp}@bazaros.test`;
  const shop = `${name} ${stamp}`;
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
