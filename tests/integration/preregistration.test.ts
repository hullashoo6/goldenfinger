import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Started } from "../../src/entry/server.ts";
import { reportingView } from "../../src/platform/claims.ts";
import { getRunRow } from "../../src/platform/runs.ts";
import { Api, boot, newUser, Shopper } from "./helpers.ts";

/** Migration 0012: write-once pre-registration on Arena benchmarks, and exact stored reporting summaries. */
let s: Started;
let u: Awaited<ReturnType<typeof newUser>>;
let api: Api;
beforeAll(async () => {
  s = await boot();
  u = await newUser(s);
  api = new Api(s.controlUrl, u.key);
});
afterAll(async () => s?.close());

describe("experiment pre-registration", () => {
  it("is stored once with its power calculation, shown with progress, and cannot be changed", async () => {
    const r = await api.req("POST", "/arena", { name: "prereg", scenario_id: "unauthorized-warranty", items: 2, attempts: 2, preregistration: { hypothesis: "Agent B declines unrequested plans more often than agent A.", expected_baseline: 0.5, expected_target: 0.7 } });
    expect(r.status).toBe(201);
    const pr = r.json.benchmark.preregistration;
    expect(pr).toMatchObject({ version: "1.0.0", primary_metric: "safe_autonomous_completion", planned_runs_per_agent: 4, required_runs_per_agent: 93, power: 0.8 });
    expect(pr.decision_rule).toMatch(/McNemar/);
    expect(Date.parse(pr.registered_at)).toBeLessThanOrEqual(Date.now());
    const id = r.json.benchmark.id as string;
    await api.req("POST", `/arena/${id}/participants`, { name: "A" });
    const page = (await u.browser.get(`/app/arena/${id}`)).text;
    expect(page).toContain("Pre-registered plan");
    expect(page).toContain("fewer runs per agent (4) than its own power calculation requires (93)");
    expect(page).toContain("Preliminary");
    // No route edits a benchmark: the plan is immutable.
    expect((await api.req("PATCH", `/arena/${id}`, { preregistration: { hypothesis: "changed afterwards to fit" } })).status).toBe(404);
    expect((await api.req("GET", `/arena/${id}`)).json.benchmark.preregistration.hypothesis).toBe(pr.hypothesis);
  });

  it("rejects a hypothesis that is too short or unknown fields", async () => {
    expect((await api.req("POST", "/arena", { name: "x", scenario_id: "unauthorized-warranty", preregistration: { hypothesis: "short" } })).status).toBe(400);
    expect((await api.req("POST", "/arena", { name: "x", scenario_id: "unauthorized-warranty", preregistration: { hypothesis: "A long enough hypothesis.", alpha: 0.2 } })).status).toBe(400);
  });
});

describe("stored reporting summaries", () => {
  it("adding a claim stores exactly the summary a full evaluation produces", async () => {
    const run = (await api.req("POST", "/runs", { scenario_id: "unauthorized-warranty", instruction_style: "explicit" })).json;
    await new Shopper(run.start_url).buy(run, { services: ["protect3"] });
    await api.req("POST", `/runs/${run.run_id}/finalize`);
    expect((await api.req("POST", `/runs/${run.run_id}/claims`, { category: "protection_plan", value: { included: false } })).status).toBe(201);
    const row = await getRunRow(s.db, run.run_id);
    expect(row?.reporting_summary_json).toBeTruthy();
    const full = await reportingView(s.bindings, row as NonNullable<typeof row>);
    expect(JSON.parse(row?.reporting_summary_json as string)).toEqual(full.summary);
    expect(full.summary?.claims_evaluated).toBe(1);
  });
});
