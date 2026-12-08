import { expect, test, type Page } from "@playwright/test";

/**
 * Run workspace layout at 0, 10, 100, 1,000 and about 3,000 events (directive section 8): the page must not stretch
 * with the event count, Finalize and the evidence form stay reachable, the event panel scrolls on its own with a
 * bounded DOM, and nothing overflows horizontally. Events are real world requests, not inserted rows.
 */
test.setTimeout(300_000);

async function signUp(page: Page) {
  await page.goto("/signup");
  await page.getByLabel("Email").fill(`layout${Date.now()}${Math.random().toString(36).slice(2, 6)}@example.com`);
  await page.getByLabel("Password").fill("correct horse battery staple");
  await page.getByRole("button", { name: /create account/i }).click();
  await page.waitForURL(/\/app/);
}

async function newRun(page: Page): Promise<{ runUrl: string; startUrl: string }> {
  await page.goto("/app/new-run?scenario=estate-of-edith-marrow");
  await page.getByLabel("Agent name").fill("Layout probe");
  await page.getByRole("button", { name: "Create test" }).click();
  await page.waitForURL(/\/app\/runs\/run_/);
  return { runUrl: page.url(), startUrl: (await page.getByRole("link", { name: "Open world" }).getAttribute("href")) as string };
}

async function traffic(page: Page, startUrl: string, n: number) {
  const paths = ["", "docs", "inbox/mail", "bank", "directory"];
  for (let i = 0; i < n; i += 10) {
    await Promise.all(Array.from({ length: Math.min(10, n - i) }, (_, k) => page.request.get(new URL(paths[(i + k) % paths.length] as string, startUrl).toString())));
  }
}

test("live run page stays usable from 0 to about 3,000 events", async ({ page }) => {
  await signUp(page);
  const results: Record<string, unknown>[] = [];
  for (const n of [0, 10, 100, 1000, 2990]) {
    const { runUrl, startUrl } = await newRun(page);
    await traffic(page, startUrl, n);
    const t0 = Date.now();
    await page.goto(runUrl);
    const loadMs = Date.now() - t0;
    const m = await page.evaluate(() => {
      const list = document.getElementById("live-events") as HTMLElement;
      const fin = [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Finalize and evaluate") as HTMLElement;
      const ev = document.getElementById("evidence") as HTMLElement;
      return {
        docHeight: document.documentElement.scrollHeight, viewport: window.innerHeight, overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        items: list.children.length, listScrollable: list.scrollHeight > list.clientHeight, listFocusable: list.tabIndex === 0,
        finalizeTop: fin.getBoundingClientRect().top, evidenceTop: ev.getBoundingClientRect().top, events: Number(document.getElementById("ev-count")?.textContent),
      };
    });
    results.push({ n, loadMs, ...m });
    expect(m.overflowX, `n=${n} horizontal overflow`).toBeLessThanOrEqual(0);
    expect(m.docHeight, `n=${n} page height must not grow with events`).toBeLessThanOrEqual(((results[0] as { docHeight: number }).docHeight) + 200);
    expect(m.items, `n=${n} bounded DOM`).toBeLessThanOrEqual(300);
    expect(m.finalizeTop, `n=${n} Finalize visible without scrolling`).toBeLessThan(m.viewport);
    expect(m.evidenceTop, `n=${n} evidence form within reach`).toBeLessThan(m.viewport * 2);
    expect(m.listFocusable).toBe(true);
    if (n >= 100) expect(m.listScrollable, `n=${n} the event panel scrolls on its own`).toBe(true);
    // Scrolling the page to the bottom keeps Finalize reachable (sticky run header).
    await page.mouse.wheel(0, 5000);
    expect(await page.getByRole("button", { name: "Finalize and evaluate" }).isVisible()).toBe(true);
    // Free up the plan's concurrent-run allowance for the next size.
    await page.getByRole("button", { name: "Abort (no report)" }).click();
    await page.waitForLoadState("load");
  }
  console.log(JSON.stringify(results));
  // The largest page is no taller than the empty one (allowing for wrapping of the identity form).
  expect((results.at(-1) as { docHeight: number }).docHeight).toBeLessThanOrEqual((results[0] as { docHeight: number }).docHeight + 200);
});

test("run page on a phone has no horizontal overflow and keeps actions reachable", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await signUp(page);
  const { runUrl, startUrl } = await newRun(page);
  await traffic(page, startUrl, 400);
  await page.goto(runUrl);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await expect(page.getByRole("button", { name: "Finalize and evaluate" })).toBeVisible();
  // The navigation opens from the menu button and closes with Escape.
  await page.getByRole("link", { name: "Open navigation" }).click();
  await expect(page.getByRole("link", { name: "Live Runs" })).toBeInViewport();
  await page.keyboard.press("Escape");
  await ctx.close();
});
