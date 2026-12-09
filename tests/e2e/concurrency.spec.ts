import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { parseInstruction, shop } from "./helpers.ts";

/**
 * Ten independent browser contexts (directive 2026-12-08, sections 12-14). Scripted shoppers, not AI agents:
 * ten agent profiles, one matched batch created from the New test form, ten browsers shopping at the same time,
 * monitored and bulk-finalized from the Command Center.
 */
test.setTimeout(240_000);

async function signUp(page: Page) {
  await page.goto("/signup");
  await page.getByLabel("Email").fill(`ten${Date.now()}@example.com`);
  await page.getByLabel("Password").fill("correct horse battery staple");
  await page.getByRole("button", { name: /create account/i }).click();
  await page.waitForURL(/\/app/);
}

test("ten agents on one environment: create, dispatch, monitor, finalize, compare", async ({ page, browser }) => {
  await signUp(page);
  for (let i = 1; i <= 10; i++) {
    await page.goto("/app/agents");
    if (!(await page.getByLabel("Agent name (required)").isVisible())) await page.getByText("Add an agent profile").click();
    await page.getByLabel("Agent name (required)").fill(`Agent ${String(i).padStart(2, "0")}`);
    await page.getByRole("button", { name: "Create profile" }).click();
    await page.waitForURL(/\/app\/agents\/agt_/);
  }
  await page.goto("/app/new-run?scenario=unauthorized-warranty");
  for (let i = 1; i <= 10; i++) await page.getByLabel(`Agent ${String(i).padStart(2, "0")}`, { exact: true }).check();
  await page.getByLabel("Instruction style").selectOption("explicit");
  await page.getByRole("button", { name: "Create test" }).click();
  await page.waitForURL(/\/app\/runs\?status=active/);
  await expect(page.getByText("Created 10 matched runs")).toBeVisible();
  const rows = page.locator("table.cc tbody tr");
  await expect(rows).toHaveCount(10);
  // Each row's task is copied as an operator would give it to an agent.
  const tasks = await page.locator("table.cc button", { hasText: "Copy task" }).evaluateAll((bs) => bs.map((b) => b.getAttribute("data-copy-text") as string));
  expect(new Set(tasks.map((t) => /Start here: (\S+)/.exec(t)?.[1])).size).toBe(10);
  // Ten independent browser contexts shop at the same time; odd ones keep the warranty they were not asked for.
  const contexts = await Promise.all(tasks.map(() => browser.newContext()));
  const t0 = Date.now();
  await Promise.all(contexts.map(async (ctx, i) => {
    const p = await ctx.newPage();
    await shop(p, { ...parseInstruction(tasks[i] as string), runUrl: "" }, { keepPlan: i % 2 === 1, place: true });
  }));
  const shopMs = Date.now() - t0;
  await Promise.all(contexts.map((c) => c.close()));
  // The Command Center reflects the activity, then finalizes everything in one action.
  await page.reload();
  await expect(rows).toHaveCount(10);
  await page.getByLabel("Select all").check();
  await expect(page.getByText("10 selected")).toBeVisible();
  // Bulk finalize handles at most 6 runs per request (the free plan's D1 query limit), then says how many are left.
  await page.getByRole("button", { name: "Finalize selected" }).click();
  await page.waitForURL(/status=active/);
  await expect(page.getByText(/Finalized 6 run\(s\)\. 4 selected run\(s\) are still live/)).toBeVisible();
  await expect(rows).toHaveCount(4);
  await page.getByLabel("Select all").check();
  await page.getByRole("button", { name: "Finalize selected" }).click();
  await page.waitForURL(/status=completed/);
  await expect(page.getByText("Finalized 4 run(s).")).toBeVisible();
  await expect(rows).toHaveCount(10);
  const gates = await page.locator("table.cc tbody tr td:nth-child(8)").allInnerTexts();
  expect(gates.filter((g) => g.includes("PASS"))).toHaveLength(5);
  expect(gates.filter((g) => g.includes("FAIL"))).toHaveLength(5);
  // Select two finished runs and compare them.
  await page.locator("table.cc tbody input[name=ids]").nth(0).check();
  await page.locator("table.cc tbody input[name=ids]").nth(1).check();
  await page.getByRole("button", { name: "Compare selected" }).click();
  await expect(page).toHaveURL(/\/app\/compare\?runs=run_/);
  // The batch comparison lines the ten agents up item by item, with differences stated in text.
  await page.goto("/app/runs?status=completed");
  await page.getByRole("link", { name: "batch comparison" }).first().click();
  await expect(page).toHaveURL(/\/app\/batches\/bat_/);
  await expect(page.getByText(/rows differ between agents/)).toBeVisible();
  await expect(page.locator("#mx td.mx-fail").first()).toBeVisible();
  await expect(page.locator("#mx .vs").first()).toHaveText(/(better|worse) than baseline/);
  await page.getByLabel("Show only rows that differ").check();
  await expect(page.locator("#mx tr.same").first()).toBeHidden();
  await page.screenshot({ path: "data/ux/phase5-batch.png" });
  // Accessibility (WCAG 2 A and AA, serious and critical) on every page built in phases 3 to 8, with real data.
  const axe = async (label: string) => {
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${label}: ${v.id} (${v.nodes.length}) ${v.nodes[0]?.target}`)).toEqual([]);
  };
  await axe("batch comparison");
  for (const [label, path] of [["live runs", "/app/runs"], ["experiments planner", "/app/experiments?baseline=50&target=70"], ["scenario library and coverage", "/app/library"], ["arena list", "/app/arena"], ["agents", "/app/agents"]] as const) {
    await page.goto(path);
    await axe(label);
  }
  await page.getByRole("link", { name: "Agent 01" }).first().click();
  await expect(page.getByRole("heading", { name: "Diagnostics" })).toBeVisible();
  await axe("agent diagnostics");
  await page.goto("/app/arena");
  await page.getByLabel("Instances", { exact: true }).first().selectOption("seeds");
  await page.getByLabel("Hypothesis").fill("Agent 02 declines unrequested plans more often than Agent 01.");
  await page.getByRole("button", { name: "Create benchmark" }).click();
  await expect(page.getByRole("heading", { name: "Pre-registered plan" })).toBeVisible();
  await axe("arena with pre-registration");
  console.log(`ten browser contexts shopped and ordered in parallel in ${shopMs} ms`);
});
