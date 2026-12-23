import { expect, test } from "@playwright/test";
import { login, MOCK } from "./login";

test.beforeEach(({ request }) => request.get(`${MOCK}/test/reset`));

test("BazarOS: a payment is recorded once, and a refused one keeps what was typed", async ({ page }) => {
  await login(page, "boss@example.com", undefined, "/admin/bazaros");
  await page.getByRole("list", { name: "দোকান" }).getByRole("link", { name: "Test Shop" }).click();
  const form = page.getByRole("region", { name: "পেমেন্ট লিখুন" });
  await expect(form.getByLabel("কত টাকা পেয়েছেন")).toHaveValue("999");
  await form.getByLabel("মেয়াদ").selectOption("yearly");
  await expect(form.getByLabel("কত টাকা পেয়েছেন")).toHaveValue("9990");
  await form.getByLabel("কত টাকা পেয়েছেন").fill("9000.50");
  await form.getByLabel("TrxID বা রসিদ নম্বর").fill("TRX1");
  await form.getByRole("button", { name: "পেমেন্ট সেভ করুন" }).click();
  await expect(form.getByRole("status")).toContainText("৯,০০০.৫০");
  await expect(form.getByLabel("কত টাকা পেয়েছেন")).toHaveValue("999");
  await expect(form.getByLabel("মেয়াদ")).toHaveValue("monthly");

  await form.getByLabel("TrxID বা রসিদ নম্বর").fill("TRX1");
  await form.getByRole("button", { name: "পেমেন্ট সেভ করুন" }).click();
  await expect(form.getByRole("alert")).toContainText("আগেই একটি পেমেন্টে");
  await expect(form.getByLabel("TrxID বা রসিদ নম্বর")).toHaveValue("TRX1");

  await page.goto("/admin/bazaros/payments");
  await expect(page.getByRole("list", { name: "পেমেন্ট" }).getByRole("listitem")).toHaveCount(1);
});

test("BazarOS: a trial is extended, and cancelling asks first", async ({ page }) => {
  await login(page, "boss@example.com", undefined, "/admin/bazaros?state=trialing");
  await page.getByRole("link", { name: "Test Shop" }).click();
  const form = page.getByRole("region", { name: "প্ল্যান বদলান" });
  const history = page.getByRole("list", { name: "প্ল্যানের ইতিহাস" });
  await expect(form.getByLabel("শেষ দিন")).toHaveValue("2099-01-01");
  await form.getByLabel("শেষ দিন").fill("2099-03-04");
  await form.getByLabel("কারণ").fill("ঈদের ছাড়");
  await form.getByRole("button", { name: "বদল সেভ করুন" }).click();
  await expect(history).toContainText("Growth · ফ্রি ট্রায়াল · ৪ মার্চ, ২০৯৯ পর্যন্ত");
  await expect(history).toContainText("ঈদের ছাড়");

  await form.getByLabel("অবস্থা").selectOption("canceled");
  await expect(form.getByLabel("শেষ দিন")).toBeDisabled();
  await form.getByLabel("কারণ").fill("বন্ধ করতে বলেছেন");
  await form.getByRole("button", { name: "বদল সেভ করুন" }).click();
  await expect(history.getByRole("listitem")).toHaveCount(1);
  await form.getByRole("button", { name: "হ্যাঁ, করুন" }).click();
  await expect(history).toContainText("Growth · বাতিল");
});

test("ReachFlow: top-up, pricing and a service are changed", async ({ page, request }) => {
  await login(page, "rfadmin@example.com", undefined, "/admin/reachflow");
  await expect(page.getByRole("alert").filter({ hasText: "ডেলিভারি ব্যালেন্স মাত্র $12.50" })).toBeVisible();

  const credit = page.getByRole("region", { name: "ওয়ালেটে টাকা যোগ করুন" });
  const topUp = async (email: string) => {
    await credit.getByLabel("কাস্টমারের ইমেইল").fill(email);
    await credit.getByLabel("পরিমাণ").fill("250");
    await credit.getByRole("button", { name: "টাকা যোগ করুন" }).click();
    await credit.getByRole("button", { name: "হ্যাঁ, করুন" }).click();
  };
  await topUp("nobody@example.com");
  await expect(credit.getByRole("alert")).toHaveText("এই ইমেইলে কোনো অ্যাকাউন্ট নেই।");
  await expect(credit.getByLabel("পরিমাণ")).toHaveValue("250");
  await topUp("cashier@example.com");
  await expect(credit.getByRole("status")).toContainText("৳২৫০.০০ যোগ হয়েছে");
  await expect(credit.getByLabel("পরিমাণ")).toHaveValue("");
  await expect(page.getByRole("list", { name: "কাস্টমার" })).toContainText("ব্যালেন্স ৳২৫০.০০");

  const pricing = page.getByRole("region", { name: "দামের নিয়ম" });
  await pricing.getByLabel("কত ডলারের নিচে সতর্কতা").fill("5");
  await pricing.getByRole("button", { name: "নিয়ম সেভ করুন" }).click();
  await expect(pricing.getByRole("status")).toContainText("নিয়ম সেভ হয়েছে");
  await expect(page.getByText("ডেলিভারি ব্যালেন্স মাত্র")).toHaveCount(0);

  await page.getByRole("link", { name: "সার্ভিস", exact: true }).click();
  await page.getByRole("link", { name: "Facebook", exact: true }).click();
  const services = page.getByRole("list", { name: "সার্ভিস" });
  await expect(services.getByRole("listitem")).toHaveCount(1);
  await services.getByText("বদলান").click();
  await services.getByRole("button", { name: "সেভ করুন" }).click();
  await expect(services.getByRole("alert")).toHaveText("কিছু বদলানো হয়নি।");
  await services.getByLabel("প্রতি ১,০০০-এর দাম").fill("90.5");
  await services.getByLabel("রিফিল").check();
  await services.getByRole("button", { name: "সেভ করুন" }).click();
  await expect(services.getByRole("status")).toHaveText("সেভ হয়েছে।");
  await expect(services).toContainText("৳৯০.৫০");
  // Untouched fields stay out, above all is_active, which would lift an automatic pause.
  expect(await (await request.get(`${MOCK}/test/patches`)).json()).toEqual([{ sell_rate_bdt: "90.5", supports_refill: true }]);
});

test("Post Pilot: a token limit is set and cleared, and suspending asks first", async ({ page }) => {
  await login(page, "boss@example.com", undefined, "/admin/postpilot");
  const accounts = page.getByRole("list", { name: "অ্যাকাউন্ট" });
  await expect(accounts).toContainText("ডিফল্ট সীমা");
  await accounts.getByText("বদলান").click();
  for (const [value, shown] of [["0", "AI বন্ধ"], ["50000", "সীমা ৫০,০০০"], ["", "ডিফল্ট সীমা"]] as const) {
    await accounts.getByLabel("মাসে কত AI টোকেন").fill(value);
    await accounts.getByRole("button", { name: "সীমা সেভ করুন" }).click();
    await expect(accounts).toContainText(shown);
  }
  await accounts.getByRole("button", { name: "স্থগিত করুন" }).click();
  await accounts.getByRole("button", { name: "না", exact: true }).click();
  await accounts.getByRole("button", { name: "স্থগিত করুন" }).click();
  await accounts.getByRole("button", { name: "হ্যাঁ, করুন" }).click();
  await expect(accounts.getByRole("button", { name: "আবার চালু করুন" })).toBeVisible();
  await page.getByRole("link", { name: "স্থগিত", exact: true }).click();
  await expect(accounts.getByRole("listitem")).toHaveCount(1);
});
