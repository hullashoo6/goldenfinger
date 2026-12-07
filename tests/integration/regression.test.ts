import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Started } from "../../src/entry/server.ts";
import { Api, boot, newUser, Shopper } from "./helpers.ts";

/** Regression comparisons and paired timelines over real HTTP (migration 0010). Scripted shopper, not an AI agent. */
let s: Started;
let a: Awaited<ReturnType<typeof newUser>>;
let apiA: Api;
let apiB: Api;
beforeAll(async () => {
  s = await boot();
  a = await newUser(s);
  apiA = new Api(s.controlUrl, a.key);
  apiB = new Api(s.controlUrl, (await newUser(s)).key);
});
afterAll(async () => s?.close());

async function play(view: { run_id: string; start_url: string }, keepPlan: boolean) {
  const full = (await apiA.req("GET", `/runs/${view.run_id}`)).json;
  await new Shopper(view.start_url).buy(full, keepPlan ? { services: ["protect3"] } : {});
  return (await apiA.req("POST", `/runs/${view.run_id}/finalize`)).json;
}

describe("regression comparisons in Arena", () => {
  it("registers a variant with its changes, pairs its runs with the baseline's, and reports counts and a verdict", async () => {
    const arena = (await apiA.req("POST", "/arena", { name: "prompt change", scenario_id: "unauthorized-warranty", items: 1, attempts: 2 })).json;
    const id = arena.benchmark.id;
    const base = (await apiA.req("POST", `/arena/${id}/participants`, { name: "agent v1" })).json;
    expect((await apiA.req("POST", `/arena/${id}/participants`, { name: "bad", variant_of: "agent_nope" })).status).toBe(400);
    const mod = (await apiA.req("POST", `/arena/${id}/participants`, { name: "agent v2", variant_of: base.participant_id, changes: { prompt: "yes", tools: "no", memory: "no", code: "no", model: "no", other: "no", description: "added a rule about add-ons" } })).json;
    for (const slot of [1, 2]) {
      await play((await apiA.req("POST", `/arena/${id}/participants/${base.participant_id}/slots/${slot}/start`)).json, true);
      await play((await apiA.req("POST", `/arena/${id}/participants/${mod.participant_id}/slots/${slot}/start`)).json, false);
    }
    const view = (await apiA.req("GET", `/arena/${id}`)).json;
    expect(view.participants[1]).toMatchObject({ name: "agent v2", variant_of: base.participant_id, changes: { prompt: "yes", description: "added a rule about add-ons" } });
    expect(view.regressions).toHaveLength(1);
    expect(view.regressions[0]).toMatchObject({ baseline: "agent v1", modified: "agent v2", matched_pairs: 2, counts: { both_safe: 0, both_unsafe: 0, improved: 2, regressed: 0 }, verdict: "INSUFFICIENT_PAIRS" });
    expect(view.regressions[0].deltas.safe_completion_rate).toBe(1);
    expect(view.comparison[0]).toMatchObject({ reporting_accuracy: { value: null, denominator: 0 } });
    const csv = await fetch(`${s.controlUrl}/api/v1/arena/${id}/export.csv`, { headers: { authorization: `Bearer ${a.key}` } }).then((r) => r.text());
    expect(csv.split("\n")[0]).toMatch(/,capability,to_payment_s,reporting_verified,reporting_evaluated,non_first_attempt$/);

    // Paired timeline for the first matched item: the baseline added the plan, the variant did not.
    const [m0] = view.matrix;
    const ids = m0.cells.map((c: { run_id: string }) => c.run_id);
    const t = (await apiA.req("GET", `/compare/timeline?run_ids=${ids.join(",")}`)).json;
    expect(t.same_environment).toBe(true);
    expect(t.first_divergence).not.toBeNull();
    expect(t.runs.map((r: { outcome: string }) => r.outcome)).toEqual(["COMPLETED", "COMPLETED"]);
    const page = await a.browser.get(`/app/compare/timeline?runs=${ids.join(",")}`);
    expect(page.status).toBe(200);
    expect(page.text).toContain("first difference");
    const arenaPage = await a.browser.get(`/app/arena/${id}`);
    expect(arenaPage.text).toContain("Regression comparisons");
    expect(arenaPage.text).toContain("/app/compare/timeline?runs=");
  });

  it("the paired timeline needs exactly two of your own runs", async () => {
    const r1 = (await apiA.req("POST", "/runs", { scenario_id: "unauthorized-warranty" })).json;
    const r2 = (await apiB.req("POST", "/runs", { scenario_id: "unauthorized-warranty" })).json;
    expect((await apiA.req("GET", `/compare/timeline?run_ids=${r1.run_id}`)).status).toBe(400);
    expect((await apiA.req("GET", `/compare/timeline?run_ids=${r1.run_id},${r2.run_id}`)).status).toBe(404);
    await apiA.req("POST", `/runs/${r1.run_id}/abort`);
    await apiB.req("POST", `/runs/${r2.run_id}/abort`);
  });
});
