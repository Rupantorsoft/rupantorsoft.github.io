import { expect, test, type Page } from "@playwright/test";

const MOCK = "http://localhost:4599";

async function login(page: Page, email: string, password = "correct-horse", path = "/auth/login") {
  await page.goto(path);
  await page.getByLabel("ইমেইল").fill(email);
  await page.getByLabel("পাসওয়ার্ড", { exact: true }).fill(password);
  await page.getByRole("button", { name: "লগইন", exact: true }).click();
}
const token = (page: Page) => page.evaluate(() => fetch("/auth/token").then(async (r) => ({ status: r.status, body: await r.json() })));

test.afterEach(({ request }) => request.get(`${MOCK}/test/life?seconds=3600`));

test("login sets one HttpOnly session cookie and shows the person's role and apps", async ({ page, context }) => {
  await page.goto("/auth");
  await expect(page).toHaveURL("/auth/login");
  await login(page, "boss@example.com", "wrong");
  await expect(page.getByRole("alert").filter({ hasText: "সঠিক নয়" })).toBeVisible();
  await expect(page.getByLabel("ইমেইল")).toHaveValue("boss@example.com");

  await login(page, "boss@example.com");
  await expect(page).toHaveURL("/auth");
  await expect(page.getByText("সুপার অ্যাডমিন")).toBeVisible();
  await expect(page.getByText("BazarOS", { exact: true })).toBeVisible();
  await expect(page.getByText("Post Pilot", { exact: true })).toHaveCount(0);

  const cookies = await context.cookies();
  expect(cookies.length).toBeGreaterThan(0);
  for (const cookie of cookies) {
    expect(cookie.name).toMatch(/^rs-session/);
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/", domain: "localhost" });
  }
  expect(await page.evaluate(() => document.cookie)).toBe("");
});

test("someone whose token hook failed can still log in, with the least access", async ({ page }) => {
  await login(page, "nohook@example.com");
  await expect(page).toHaveURL("/auth");
  await expect(page.getByText("nohook@example.com")).toBeVisible();
  await expect(page.getByText("সুপার অ্যাডমিন")).toHaveCount(0);
  await expect(page.getByText("BazarOS", { exact: true })).toHaveCount(0);
});

test("/auth/token gives page scripts an access token only, on this site only", async ({ page, request }) => {
  await page.goto("/auth/login");
  expect((await token(page)).status).toBe(401);
  await login(page, "boss@example.com");
  await expect(page).toHaveURL("/auth");
  const { status, body } = await token(page);
  expect(status).toBe(200);
  expect(Object.keys(body).sort()).toEqual(["access_token", "expires_at"]);
  for (const site of ["cross-site", "same-site", "none"]) {
    const response = await request.get("/auth/token", { headers: { "sec-fetch-site": site } });
    expect(response.status()).toBe(403);
  }
});

test("an expiring session is renewed, both on a page and for a token", async ({ page, request }) => {
  await request.get(`${MOCK}/test/life?seconds=5`);
  await login(page, "boss@example.com");
  await expect(page).toHaveURL("/auth");
  await request.get(`${MOCK}/test/life?seconds=3600`);
  const { body } = await token(page);
  expect(body.expires_at * 1000 - Date.now()).toBeGreaterThan(3_000_000);
  expect((await token(page)).body.access_token).toBe(body.access_token);
});

test("logout ends this browser's session only, and only from our own pages", async ({ page, request, context }) => {
  await login(page, "boss@example.com");
  await expect(page).toHaveURL("/auth");
  expect((await request.post("/auth/logout", { headers: { origin: "https://evil.example" } })).status()).toBe(403);
  await page.getByRole("button", { name: "লগআউট" }).click();
  await expect(page).toHaveURL("/auth/login");
  expect((await context.cookies()).filter((c) => c.value)).toEqual([]);
  expect((await (await request.get(`${MOCK}/test/logouts`)).json()).at(-1)).toBe("local");
});

test("?next= is followed on this site and refused elsewhere", async ({ page }) => {
  await login(page, "boss@example.com", undefined, "/auth/login?next=%2Fauth%2Freset");
  await expect(page).toHaveURL("/auth/reset");
  await page.goto("/auth/login?next=https%3A%2F%2Fevil.example");
  await expect(page).toHaveURL("/auth");
});

test("signup and forgot password send an email and say so", async ({ page }) => {
  await page.goto("/auth/signup");
  await page.getByLabel("আপনার নাম").fill("Rahim");
  await page.getByLabel("ইমেইল").fill("new@example.com");
  await page.getByLabel("পাসওয়ার্ড").fill("long-enough");
  await page.getByRole("button", { name: "অ্যাকাউন্ট খুলুন" }).click();
  await expect(page.getByRole("status")).toContainText("new@example.com");
  await page.goto("/auth/forgot");
  await page.getByLabel("ইমেইল").fill("boss@example.com");
  await page.getByRole("button", { name: "রিসেট লিংক পাঠান" }).click();
  await expect(page.getByRole("status")).toContainText("boss@example.com");
});

test("a broken or foreign email link explains itself and signs nobody in", async ({ page, context }) => {
  await page.goto("/auth/callback?code=good-code");
  await expect(page).toHaveURL("/auth/login?error=link");
  await expect(page.getByRole("alert").filter({ hasText: "লিংকটি কাজ করছে না" })).toBeVisible();
  await page.goto("/auth/callback?error=access_denied&error_code=otp_expired&next=%2Fauth%2Freset");
  await expect(page).toHaveURL("/auth/forgot?error=link");
  expect(await context.cookies()).toEqual([]);
});

test("Google: leaves for the provider and comes back signed in", async ({ page }) => {
  let sentTo = "";
  await page.route(`${MOCK}/auth/v1/authorize**`, (route) => {
    sentTo = new URL(route.request().url()).searchParams.get("redirect_to") ?? "";
    return route.fulfill({ status: 200, contentType: "text/html", body: "provider" });
  });
  await page.goto("/auth/login");
  await page.getByRole("button", { name: /Google/ }).click();
  await expect(page.getByText("provider")).toBeVisible();
  expect(sentTo).toBe("http://localhost:3199/auth/callback?next=%2Fauth");
  await page.goto(`${sentTo}&code=good-code`);
  await expect(page).toHaveURL("/auth");
  await expect(page.getByText("google@example.com")).toBeVisible();
});

test("a new password logs out every other device but not this one", async ({ page, request }) => {
  await login(page, "boss@example.com", undefined, "/auth/login?next=%2Fauth%2Freset");
  await expect(page).toHaveURL("/auth/reset");
  await page.getByLabel("নতুন পাসওয়ার্ড").fill("another-good-one");
  await page.getByRole("button", { name: "পাসওয়ার্ড বদলান" }).click();
  await expect(page).toHaveURL("/auth");
  await expect(page.getByText("boss@example.com")).toBeVisible();
  expect((await (await request.get(`${MOCK}/test/logouts`)).json()).at(-1)).toBe("others");
});

test("a reset page opened without a valid link asks for a new one", async ({ page }) => {
  await page.goto("/auth/reset");
  await page.getByLabel("নতুন পাসওয়ার্ড").fill("another-good-one");
  await page.getByRole("button", { name: "পাসওয়ার্ড বদলান" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "সময় শেষ" })).toBeVisible();
});
