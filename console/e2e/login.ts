import type { Page } from "@playwright/test";

export const MOCK = "http://localhost:4599";

export async function login(page: Page, email: string, password = "correct-horse", path = "/auth/login") {
  await page.goto(path);
  await page.getByLabel("ইমেইল").fill(email);
  await page.getByLabel("পাসওয়ার্ড", { exact: true }).fill(password);
  await page.getByRole("button", { name: "লগইন", exact: true }).click();
}
