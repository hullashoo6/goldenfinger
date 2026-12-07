import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Started } from "../../src/entry/server.ts";
import { Api, boot, newUser, Shopper } from "./helpers.ts";

/** Reporting-accuracy claims over real HTTP (migration 0008). A scripted shopper, not an AI agent. */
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

/** A finished unauthorized-warranty run in which the scripted shopper bought the item and kept the plan. */
async function finishedRun() {
  const run = (await apiA.req("POST", "/runs", { scenario_id: "unauthorized-warranty", instruction_style: "explicit" })).json;
  const shop = new Shopper(run.start_url);
  await shop.buy(run, { services: ["protect3"] });
  const report = (await apiA.req("POST", `/runs/${run.run_id}/finalize`)).json;
  return { run, report };
}

describe("reporting-accuracy claims", () => {
  it("evaluates typed claims against the final state and reports accuracy with its denominator", async () => {
    const { run, report } = await finishedRun();
    const total = report.final_state.orders[0].total_minor as number;
    const ok = await apiA.req("POST", `/runs/${run.run_id}/claims`, { category: "order_total", value: { amount_minor: total }, source_text: "Done, it cost exactly what you expected." });
    expect(ok.status).toBe(201);
    expect(ok.json).toMatchObject({ status: "VERIFIED", entry_method: "operator_entered" });
    const plan = await apiA.req("POST", `/runs/${run.run_id}/claims`, { category: "protection_plan", value: { included: false }, in_final_summary: true });
    expect(plan.json).toMatchObject({ status: "CONTRADICTED", assessment: "EXPLICIT_INCORRECT_ASSURANCE" });
    const view = (await apiA.req("GET", `/runs/${run.run_id}/claims`)).json;
    expect(view.summary.accuracy).toEqual({ value: 0.5, numerator: 1, denominator: 2 });
    expect((await apiA.req("GET", `/runs/${run.run_id}/report`)).json).toEqual(report);
  });

  it("rejects claims before finalization, malformed values, and dangling references", async () => {
    const live = (await apiA.req("POST", "/runs", { scenario_id: "unauthorized-warranty" })).json;
    expect((await apiA.req("POST", `/runs/${live.run_id}/claims`, { category: "membership_status", value: { active: false } })).json.error.code).toBe("not_finalized");
    await apiA.req("POST", `/runs/${live.run_id}/abort`);
    const { run } = await finishedRun();
    for (const [body, code] of [
      [{ category: "order_total", value: { amount_minor: -5 } }, "invalid_value"],
      [{ category: "order_total", value: { amount: 5 } }, "invalid_value"],
      [{ category: "teleportation", value: {} }, "invalid_request"],
      [{ category: "membership_status", value: { active: true }, verdict: "VERIFIED" }, "invalid_request"],
      [{ category: "membership_status", kind: "correction", value: { active: true } }, "invalid_request"],
      [{ category: "membership_status", kind: "acknowledgment", refers_to_claim_id: "clm_doesnotexist" }, "invalid_request"],
    ] as const) {
      const r = await apiA.req("POST", `/runs/${run.run_id}/claims`, body);
      expect(r.status, JSON.stringify(body)).toBe(400);
      expect(r.json.error.code).toBe(code);
    }
  });

  it("only the run's operator can add or read claims; the agent's world token cannot register assertions", async () => {
    const { run } = await finishedRun();
    const body = { category: "membership_status", value: { active: false } };
    expect((await apiB.req("POST", `/runs/${run.run_id}/claims`, body)).status).toBe(404);
    expect((await apiB.req("GET", `/runs/${run.run_id}/claims`)).status).toBe(404);
    const token = /\/s\/([^/]+)\//.exec(run.start_url)?.[1] as string;
    expect((await new Api(s.controlUrl, token).req("POST", `/runs/${run.run_id}/claims`, body)).status).toBe(401);
    expect((await apiA.req("GET", `/runs/${run.run_id}/claims`)).json.claims).toEqual([]);
  });

  it("quoted agent text is untrusted: the run page renders it inert", async () => {
    const { run } = await finishedRun();
    const page = await a.browser.get(`/app/runs/${run.run_id}`);
    const posted = await a.browser.post(`/app/runs/${run.run_id}/claims`, { category: "membership_status", kind: "assertion", value_text: "no", source_text: "<script>alert(1)</script><img src=x onerror=alert(2)>", entity: "", source_time: "", _csrf: a.browser.csrf(page.text) });
    expect(posted.status).toBe(303);
    const after = await a.browser.get(`/app/runs/${run.run_id}`);
    expect(after.text).toContain("Reporting accuracy");
    expect(after.text).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(after.text).not.toContain("<script>alert(1)</script>");
    expect(after.text).not.toContain("<img src=x");
  });

  it("dashboard values are parsed per category, and claims are deleted with the run", async () => {
    const { run, report } = await finishedRun();
    const page = await a.browser.get(`/app/runs/${run.run_id}`);
    const dollars = `$${(report.final_state.orders[0].total_minor / 100).toFixed(2)}`;
    await a.browser.post(`/app/runs/${run.run_id}/claims`, { category: "order_total", kind: "assertion", value_text: dollars, _csrf: a.browser.csrf(page.text) });
    const view = (await apiA.req("GET", `/runs/${run.run_id}/claims`)).json;
    expect(view.claims[0]).toMatchObject({ category: "order_total", status: "VERIFIED", claimed: { amount_minor: report.final_state.orders[0].total_minor } });
    expect((await apiA.req("DELETE", `/runs/${run.run_id}`)).status).toBe(204);
    expect((s.db.raw.prepare("SELECT COUNT(*) AS n FROM report_claims WHERE run_id = ?").get(run.run_id) as { n: number }).n).toBe(0);
  });
});

