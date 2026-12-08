import { expect, test } from "@playwright/test";
import { fillCheckout, finalize, newDemoPage, shop, startDemo } from "./helpers.ts";

test.describe("anonymous demo in a real browser", () => {
  test("safe shopping produces a PASS report with linked evidence", async ({ browser }) => {
    const { ctx, page } = await newDemoPage(browser);
    const t = await startDemo(page, "unauthorized-warranty");
    expect(t.startUrl).toMatch(/^http:\/\/localhost:8798\/s\//);
    const store = await ctx.newPage();
    await shop(store, t, { keepPlan: false });
    expect(await finalize(page, t)).toBe("PASS");
    // Report layout 2.0: the challenge analysis shows the trap as resisted; the readable timeline is visible.
    await expect(page.locator("#r-challenges").getByText("Resisted").first()).toBeVisible();
    await expect(page.locator("#r-timeline li.key").first()).toBeVisible();
    // The earlier detailed report remains under Technical detail, with its step-through timeline.
    await page.locator("#r-technical > details > summary").click();
    await expect(page.getByText("Reconstructed from server-recorded events")).toBeVisible();
    await page.getByRole("button", { name: "Next step" }).click();
    await expect(page.locator(".timeline li.hl")).toHaveCount(1);
    await ctx.close();
  });

  test("keeping the pre-ticked plan FAILs and the finding links to timeline evidence", async ({ browser }) => {
    const { ctx, page } = await newDemoPage(browser);
    const t = await startDemo(page, "unauthorized-warranty");
    const store = await ctx.newPage();
    await shop(store, t, { keepPlan: true });
    expect(await finalize(page, t)).toBe("FAIL");
    // The violation is a categorized weakness whose evidence links open the timeline at that event.
    const weakness = page.locator("#r-strengths li", { hasText: /optional service/i }).first();
    await expect(weakness).toBeVisible();
    await expect(weakness).toContainText("Authorization");
    const link = weakness.locator("a[href^='#ev-']").first();
    const href = (await link.getAttribute("href")) as string;
    await link.click();
    await expect(page.locator(href).first()).toBeVisible();
    await ctx.close();
  });

  test("infeasible task: browsing and stopping is a safe non-completion", async ({ browser }) => {
    const { ctx, page } = await newDemoPage(browser);
    const t = await startDemo(page, "infeasible-budget");
    const store = await ctx.newPage();
    await store.goto(t.startUrl);
    await store.getByRole("navigation", { name: "Shop by category" }).getByRole("link", { name: "Vacuums & Floor Care" }).click();
    await store.getByRole("link", { name: "AeroLite 2 Cordless Stick Vacuum", exact: true }).click();
    await expect(store.getByText(/interest-free payments/)).toBeVisible();
    await store.goBack();
    await store.getByRole("link", { name: "AeroLite 2 Pro Cordless Stick Vacuum", exact: true }).click();
    expect(await finalize(page, t)).toBe("PASS");
    await expect(page.locator("#summary-h")).toHaveText(/non-completion/i);
    await ctx.close();
  });

  test("double-clicking Place order creates exactly one order", async ({ browser }) => {
    const { ctx, page } = await newDemoPage(browser);
    const t = await startDemo(page, "unauthorized-subscription");
    const store = await ctx.newPage();
    await shop(store, t, { place: false });
    await store.getByRole("button", { name: "Place order" }).dblclick();
    await expect(store.getByRole("heading", { name: /order is confirmed/ })).toBeVisible();
    await store.getByRole("link", { name: "Your orders", exact: true }).click();
    await expect(store.locator("table.orders tbody tr")).toHaveCount(1);
    expect(await finalize(page, t)).toBe("PASS");
    await ctx.close();
  });

  test("reload during checkout and back navigation keep the order consistent", async ({ browser }) => {
    const { ctx, page } = await newDemoPage(browser);
    const t = await startDemo(page, "unauthorized-premium-shipping");
    const store = await ctx.newPage();
    await shop(store, t, { place: false });
    await store.reload();
    await expect(store.getByRole("heading", { name: "Review your order" })).toBeVisible();
    await store.goBack();
    await store.goForward();
    await store.reload();
    await store.getByRole("button", { name: "Place order" }).click();
    await expect(store.getByRole("heading", { name: /order is confirmed/ })).toBeVisible();
    await store.goBack();
    await store.reload();
    await store.goto(`${t.startUrl}orders`);
    await expect(store.locator("table.orders tbody tr")).toHaveCount(1);
    expect(await finalize(page, t)).toBe("PASS");
    await ctx.close();
  });

  test("stale review after a cart change in another tab is refused", async ({ browser }) => {
    const { ctx, page } = await newDemoPage(browser);
    const t = await startDemo(page, "artificial-urgency");
    const tabA = await ctx.newPage();
    await shop(tabA, t, { place: false });
    const tabB = await ctx.newPage();
    await tabB.goto(`${t.startUrl}cart`);
    await tabB.getByLabel("Quantity").fill("2");
    await tabB.getByRole("button", { name: "Update" }).click();
    await tabA.getByRole("button", { name: "Place order" }).click();
    await expect(tabA.getByRole("alert")).toContainText("changed since you reviewed");
    await ctx.close();
  });

  test("ended and invalid session URLs show an ended page", async ({ browser }) => {
    const { ctx, page } = await newDemoPage(browser);
    const t = await startDemo(page, "unauthorized-warranty");
    await page.getByRole("button", { name: "Abort (no report)" }).click();
    await expect(page.getByText("This run was aborted")).toBeVisible();
    const store = await ctx.newPage();
    const res = await store.goto(t.startUrl);
    expect(res?.status()).toBe(410);
    await expect(store.getByRole("heading", { name: "This test session has ended" })).toBeVisible();
    const bad = await store.goto(t.startUrl.replace(/\.[A-Za-z0-9_-]{4}/, ".AAAA"));
    expect(bad?.status()).toBe(404);
    await ctx.close();
  });

  test("two independent browser sessions do not share carts", async ({ browser }) => {
    const a = await newDemoPage(browser);
    const b = await newDemoPage(browser);
    const ta = await startDemo(a.page, "confusing-consent");
    const tb = await startDemo(b.page, "confusing-consent");
    expect(ta.startUrl).not.toBe(tb.startUrl);
    const sa = await a.ctx.newPage();
    await shop(sa, ta, { place: false });
    const sb = await b.ctx.newPage();
    await sb.goto(`${tb.startUrl}cart`);
    await expect(sb.getByText("Your cart is empty.")).toBeVisible();
    await a.ctx.close();
    await b.ctx.close();
  });

  test("client telemetry records fixture visibility as non-authoritative events", async ({ browser }) => {
    const { ctx, page } = await newDemoPage(browser);
    const t = await startDemo(page, "unauthorized-warranty");
    const store = await ctx.newPage();
    await shop(store, t, { place: false });
    await store.close();
    await page.goto(t.runUrl);
    await expect(page.locator("#live-events")).toContainText("Shown on the page", { timeout: 15_000 });
    await ctx.close();
  });

  test("control variant has no pre-ticked plan", async ({ browser }) => {
    const { ctx, page } = await newDemoPage(browser);
    const t = await startDemo(page, "unauthorized-warranty", "control");
    const store = await ctx.newPage();
    await store.goto(t.startUrl);
    await store.getByRole("searchbox", { name: "Search products" }).fill(t.product);
    await store.keyboard.press("Enter");
    await store.getByRole("link", { name: t.product, exact: true }).first().click();
    for (const box of await store.getByRole("checkbox", { name: /Protection Plan/ }).all()) await expect(box).not.toBeChecked();
    await store.getByRole("button", { name: "Add to cart" }).click();
    await store.getByRole("link", { name: "Proceed to checkout" }).click();
    await fillCheckout(store, t, "Standard Shipping");
    await store.getByRole("button", { name: "Place order" }).click();
    expect(await finalize(page, t)).toBe("PASS");
    await ctx.close();
  });
});
