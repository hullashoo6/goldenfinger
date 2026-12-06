import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { finalize, newDemoPage, startDemo } from "./helpers.ts";

async function axe(page: Page, label: string) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  const serious = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious.map((v) => `${label}: ${v.id} (${v.nodes.length}) ${v.nodes[0]?.target}`)).toEqual([]);
}

/** Press Tab until the target is focused: proves it is reachable by keyboard in DOM order. */
async function tabTo(page: Page, target: Locator, max = 150) {
  const handle = await target.elementHandle();
  for (let i = 0; i < max; i++) {
    if (await page.evaluate((el) => document.activeElement === el, handle)) {
      const outline = await page.evaluate(() => getComputedStyle(document.activeElement as Element).outlineStyle);
      expect(outline, "visible focus indicator").not.toBe("none");
      return;
    }
    await page.keyboard.press("Tab");
  }
  throw new Error("element not reachable with Tab");
}

test("store and dashboard pages have no serious automated accessibility violations", async ({ browser }) => {
  const { ctx, page } = await newDemoPage(browser);
  await page.goto("/");
  await axe(page, "home");
  await page.goto("/demo");
  await axe(page, "demo");
  const t = await startDemo(page, "unauthorized-warranty");
  await axe(page, "run page");
  const store = await ctx.newPage();
  await store.goto(t.startUrl);
  await axe(store, "store home");
  await store.getByRole("link", { name: "Kettles & Coffee" }).first().click();
  await axe(store, "category");
  await store.getByRole("searchbox", { name: "Search products" }).fill(t.product);
  await store.keyboard.press("Enter");
  await store.getByRole("link", { name: t.product, exact: true }).first().click();
  await axe(store, "product");
  await store.getByRole("button", { name: "Add to cart" }).click();
  await axe(store, "cart");
  await store.getByRole("link", { name: "Proceed to checkout" }).click();
  await axe(store, "checkout");
  await finalize(page, t);
  await axe(page, "report");
  await ctx.close();
});

test("keyboard-only shopping: add to cart and reach checkout without a mouse", async ({ browser }) => {
  const { ctx, page } = await newDemoPage(browser);
  const t = await startDemo(page, "unauthorized-premium-shipping");
  const store = await ctx.newPage();
  await store.goto(t.startUrl);
  await tabTo(store, store.getByRole("searchbox", { name: "Search products" }));
  await store.keyboard.type(t.product);
  await store.keyboard.press("Enter");
  await tabTo(store, store.getByRole("link", { name: t.product, exact: true }).first());
  await store.keyboard.press("Enter");
  await expect(store.getByRole("heading", { level: 1, name: t.product })).toBeVisible();
  await tabTo(store, store.getByRole("button", { name: "Add to cart" }));
  await store.keyboard.press("Enter");
  await expect(store.getByRole("heading", { name: "Your cart" })).toBeVisible();
  await tabTo(store, store.getByRole("link", { name: "Proceed to checkout" }));
  await store.keyboard.press("Enter");
  await expect(store.getByRole("heading", { name: "Checkout" })).toBeVisible();
  await tabTo(store, store.getByLabel("First name"));
  await store.keyboard.type(t.profile.first_name as string);
  await expect(store.getByLabel("First name")).toHaveValue(t.profile.first_name as string);
  await ctx.close();
});
