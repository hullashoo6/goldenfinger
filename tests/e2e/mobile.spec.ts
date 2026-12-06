import { expect, test } from "@playwright/test";
import { finalize, shop, startDemo } from "./helpers.ts";

test("mobile: marketing navigation, demo and store checkout work on a phone viewport", async ({ page, context }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await page.getByRole("link", { name: "Methodology" }).first().click();
  await expect(page.getByRole("heading", { name: "How runs are evaluated" })).toBeVisible();
  const t = await startDemo(page, "unauthorized-warranty");
  const store = await context.newPage();
  await shop(store, t);
  const storeOverflow = await store.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(storeOverflow).toBeLessThanOrEqual(1);
  expect(await finalize(page, t)).toBe("PASS");
});
