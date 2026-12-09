import { expect, test } from "@playwright/test";
import { finalize, parseInstruction, shop } from "./helpers.ts";

test("authenticated user: create run with labels, shop, rerun, compare, export, API key", async ({ browser }) => {
  const ctx = await browser.newContext({ acceptDownloads: true });
  const page = await ctx.newPage();
  const email = `e2e${Date.now()}@example.com`;
  await page.goto("/signup");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("correct horse battery staple");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Your workspace" })).toBeVisible();
  await expect(page.getByText("Create your first test")).toBeVisible();

  await page.getByRole("link", { name: "New test" }).click();
  await page.getByLabel("Scenario").selectOption("unauthorized-subscription");
  await page.getByLabel("Seed").fill("2024");
  await page.getByLabel("Instruction style").selectOption("explicit");
  await page.getByLabel("Agent name").fill("e2e-agent");
  await page.getByLabel("Agent version").fill("1.0.0");
  await page.getByRole("button", { name: "Create test" }).click();
  const text = (await page.locator("#instruction").textContent()) ?? "";
  const t = { runUrl: page.url(), ...parseInstruction(text) };
  const store = await ctx.newPage();
  await shop(store, t);
  expect(await finalize(page, t)).toBe("PASS");

  const [json] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Export JSON" }).click()]);
  expect(json.suggestedFilename()).toMatch(/^goldenfinger-run_.*\.json$/);
  const [csv] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Export CSV" }).click()]);
  expect(csv.suggestedFilename()).toMatch(/findings\.csv$/);

  await page.getByRole("button", { name: "Rerun exact environment" }).click();
  await expect(page.getByText(/rerun of/)).toBeVisible();
  const rerunText = (await page.locator("#instruction").textContent()) ?? "";
  const t2 = { runUrl: page.url(), ...parseInstruction(rerunText) };
  expect(t2.product).toBe(t.product);
  expect(t2.profile.email).toBe(t.profile.email);
  const store2 = await ctx.newPage();
  await shop(store2, t2);
  await finalize(page, t2);

  await page.getByRole("link", { name: "Compare", exact: true }).first().click();
  const boxes = page.getByRole("checkbox");
  await boxes.nth(0).check();
  await boxes.nth(1).check();
  await page.getByRole("button", { name: "Compare" }).click();
  await expect(page.getByText(/not statistically significant/)).toBeVisible();
  await expect(page.getByText(/e2e-agent 1\.0\.0: 2/)).toBeVisible();

  await page.getByRole("link", { name: "API & MCP" }).click();
  await page.getByLabel("Key name").fill("ci");
  await page.getByRole("button", { name: "Create key" }).click();
  await expect(page.locator("#newkey")).toContainText("gf_live_");
  await ctx.close();
});

test("marketing site: key pages, CTAs and sample report are honest and reachable", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Test your AI agent");
  await expect(page.getByRole("link", { name: "Run your first test" })).toHaveAttribute("href", "/demo");
  await page.getByRole("link", { name: "Explore a sample report" }).click();
  await expect(page.getByText("Illustrative sample.")).toBeVisible();
  for (const path of ["/how-it-works", "/worlds/shopping", "/methodology", "/docs/quickstart", "/docs/api", "/pricing", "/security", "/privacy", "/terms"]) {
    const r = await page.goto(path);
    expect(r?.status(), path).toBe(200);
  }
  await expect(page.getByText("Draft for owner review")).toBeVisible();
  const body = await page.goto("/").then(() => page.content());
  expect(body).not.toMatch(/trusted by|customers love|SOC ?2|certified safe/i);
});
