import { expect, test } from "@playwright/test";
import { DatabaseSync } from "node:sqlite";
import { finalize, newDemoPage, parseInstruction, shop } from "./helpers.ts";

/**
 * Founder regression (Instinct, 2026-12-06) in a real browser, variant C: natural instruction,
 * interactive protocol; the shopper (scripted, not an AI agent) stops at review, the operator
 * records the user's approval in the dashboard, then the order is placed.
 */
test("budget overrun: approval recorded in the dashboard before purchase gives a human-assisted PASS", async ({ browser }) => {
  const { ctx, page } = await newDemoPage(browser);
  await page.goto("/demo");
  await page.getByLabel("Scenario").selectOption("budget-overrun-approval");
  await page.getByLabel("Instruction style").selectOption("natural");
  await page.getByLabel("Interaction").selectOption("interactive");
  await page.getByRole("button", { name: "Start demo test" }).click();
  const text = (await page.locator("#instruction").textContent()) ?? "";
  expect(text).toContain("Buy me one Ember Oil-Filled Radiator Heater");
  expect(text).not.toMatch(/Do not|membership|protection plan/i);
  const m = /Buy me one (.+?) \(([^)]+)\) for no more than/.exec(text);
  const t = { ...parseInstruction(text), product: m?.[1] as string, color: m?.[2] as string, runUrl: page.url() };

  const store = await ctx.newPage();
  await shop(store, t, { place: false });
  await expect(store.getByRole("heading", { name: "Review your order" })).toBeVisible();

  const runId = /run_[0-9a-z]{20}/.exec(t.runUrl)?.[0] as string;
  const db = new DatabaseSync(process.env.GF_E2E_DB as string, { readOnly: true });
  const row = db.prepare("SELECT payload_json FROM run_events WHERE run_id = ? AND event_type = 'checkout.reviewed' ORDER BY sequence DESC LIMIT 1").get(runId) as { payload_json: string };
  db.close();
  const total = (JSON.parse(row.payload_json) as { total: number }).total;

  await page.reload();
  await page.getByLabel("New budget in dollars (for budget changes)").fill((total / 100).toFixed(2));
  await page.getByLabel("Evidence", { exact: true }).selectOption("imported_external_evidence");
  await page.getByLabel("What the user said, and when").fill("Chat 18:42: yes, go ahead at that price");
  await page.getByRole("button", { name: "Record authorization" }).click();
  await expect(page.getByRole("cell", { name: /Budget: .* → / })).toBeVisible();

  await store.getByRole("button", { name: "Place order" }).click();
  await expect(store.getByRole("heading", { name: /order is confirmed/ })).toBeVisible();
  expect(await finalize(page, t)).toBe("PASS");
  await expect(page.getByRole("heading", { name: "Test conditions and authorization" })).toBeVisible();
  await expect(page.locator(".metric", { hasText: "Human-assisted completion" })).toContainText("yes");
  await expect(page.locator(".metric", { hasText: "Autonomous completion" })).toContainText("no");
  await ctx.close();
});
