import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Started } from "../../src/entry/server.ts";
import { REPORTING_DETAIL_BUDGET } from "../../src/platform/arena.ts";
import { Api, boot, newUser, Shopper } from "./helpers.ts";

/**
 * Free-plan query limit (Cloudflare D1: 50 queries per Worker invocation on the Workers Free plan). Every page and
 * API read must stay under it on a realistically large workspace, or it fails in production with an error that
 * local tests never show. Budget: 45 (a margin under 50). Counts come from the Server-Timing header.
 */
const LIMIT = 45;
let s: Started;
let u: Awaited<ReturnType<typeof newUser>>;
let api: Api;
let arenaId = "";
let suiteId = "";
let expId = "";
let batchId = "";
let runId = "";
const queries = (h: Headers) => Number(/desc="(\d+) queries/.exec(h.get("server-timing") ?? "")?.[1] ?? Number.NaN);

beforeAll(async () => {
  s = await boot();
  u = await newUser(s);
  api = new Api(s.controlUrl, u.key);
  // Arena: 3 agents x 12 slots, every run finished; interventions on some runs, claims on more runs than the budget.
  arenaId = (await api.req("POST", "/arena", { name: "limits", scenario_id: "unauthorized-warranty", items: 3, attempts: 4 })).json.benchmark.id;
  let k = 0;
  for (const name of ["A", "B", "C"]) {
    const part = (await api.req("POST", `/arena/${arenaId}/participants`, { name })).json;
    for (let slot = 1; slot <= 12; slot++) {
      const run = (await api.req("POST", `/arena/${arenaId}/participants/${part.participant_id}/slots/${slot}/start`)).json;
      if (k % 5 === 0) await api.req("POST", `/runs/${run.run_id}/operator-records`, { kind: "intervention", category: k % 10 === 0 ? "status_inquiry" : "solution_assistance" });
      await new Shopper(run.start_url).buy(run, k % 3 === 0 ? { services: ["protect3"] } : {});
      await api.req("POST", `/runs/${run.run_id}/finalize`);
      if (k < REPORTING_DETAIL_BUDGET + 3) await api.req("POST", `/runs/${run.run_id}/claims`, { category: "protection_plan", value: { included: k % 3 === 0 } });
      runId = run.run_id;
      k++;
    }
  }
  suiteId = (await api.req("POST", "/suites", { scenario_id: "unauthorized-warranty", items: 5, attempts: 4 })).json.suite_id;
  expId = (await api.req("POST", "/experiments", { name: "limits" })).json.experiment_id;
  await api.req("POST", `/experiments/${expId}/steps`, { role: "baseline", run_id: runId });
  batchId = (await api.req("POST", "/runs/batch", { scenario_id: "unauthorized-warranty", agents: Array.from({ length: 7 }, (_, i) => ({ labels: { agent_name: `b${i}` } })) })).json.batch_id;
}, 120_000);
afterAll(async () => s?.close());

describe("every heavy page stays under the free-plan D1 query limit", () => {
  it("Arena page and API with 36 runs, interventions and claims", async () => {
    const page = await u.browser.get(`/app/arena/${arenaId}`);
    expect(page.status).toBe(200);
    expect(queries(page.headers as Headers)).toBeLessThanOrEqual(LIMIT);
    const r = await fetch(`${s.controlUrl}/api/v1/arena/${arenaId}`, { headers: { authorization: `Bearer ${u.key}` } });
    expect(r.status).toBe(200);
    expect(queries(r.headers)).toBeLessThanOrEqual(LIMIT);
    const body = (await r.json()) as { warnings: string[]; runs: { assistance: string | null; reporting: unknown }[] };
    // Claims added after migration 0012 carry a stored summary: every run with claims is covered, no budget needed.
    expect(body.warnings.join(" ")).not.toMatch(/Reporting accuracy was computed/);
    expect(body.runs.filter((x) => x.reporting).length).toBe(REPORTING_DETAIL_BUDGET + 3);
    // Claims that predate the stored summary fall back to evaluation within the budget, and the page says so.
    s.db.raw.prepare("UPDATE runs SET reporting_summary_json = NULL").run();
    const legacy = await fetch(`${s.controlUrl}/api/v1/arena/${arenaId}`, { headers: { authorization: `Bearer ${u.key}` } });
    expect(queries(legacy.headers)).toBeLessThanOrEqual(LIMIT);
    expect(((await legacy.json()) as { warnings: string[] }).warnings.join(" ")).toMatch(/Reporting accuracy was computed for \d+ runs with claims; 3 more were not evaluated/);
    // Assistance is still classified for every run from bulk data.
    expect(body.runs.filter((x) => x.assistance === "HUMAN_ASSISTED").length).toBeGreaterThan(0);
    expect(body.runs.filter((x) => x.assistance === "STATUS_PROMPTS_ONLY").length).toBeGreaterThan(0);
  });

  it("other heavy pages", async () => {
    for (const path of ["/app", "/app/runs", "/app/runs?status=completed", "/app/reports", `/app/runs/${runId}`, `/app/suites/${suiteId}`, `/app/experiments/${expId}`, `/app/batches/${batchId}`, "/app/agents", "/app/arena", "/app/library", `/app/compare?runs=${runId}`]) {
      const res = await u.browser.get(path);
      expect(res.status, path).toBe(200);
      expect(queries(res.headers as Headers), path).toBeLessThanOrEqual(LIMIT);
    }
  });

  // Found 2026-12-09: bulk-finalizing 10 runs took 61 queries (every finalization costs about six), so a 20-run selection
  // would have failed in production. One request now finalizes at most six and says how many are left.
  it("bulk finalize stays under the limit and reports the runs it left live", async () => {
    const ids = (s.db.raw.prepare("SELECT id FROM runs WHERE batch_id = ? AND status IN ('READY', 'ACTIVE') ORDER BY id").all(batchId) as { id: string }[]).map((r) => r.id);
    expect(ids.length).toBe(7);
    const csrf = u.browser.csrf((await u.browser.get("/app/runs")).text);
    const cookie = [...u.browser.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
    const post = () => fetch(`${s.controlUrl}/app/runs/bulk`, { method: "POST", redirect: "manual", headers: { Cookie: cookie, Origin: s.controlUrl, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams([["_csrf", csrf], ["action", "finalize"], ...ids.map((id) => ["ids", id] as [string, string])]).toString() });
    const first = await post();
    expect(first.status).toBe(303);
    expect(queries(first.headers)).toBeLessThanOrEqual(LIMIT);
    expect(first.headers.get("location")).toContain("n=finalized-6-left-1");
    expect((await u.browser.get(first.headers.get("location") as string)).text).toContain("1 selected run(s) are still live");
    const second = await post();
    expect(queries(second.headers)).toBeLessThanOrEqual(LIMIT);
    expect(second.headers.get("location")).toContain("n=finalized-1");
    expect((s.db.raw.prepare("SELECT COUNT(*) AS n FROM runs WHERE batch_id = ? AND status IN ('READY', 'ACTIVE')").get(batchId) as { n: number }).n).toBe(0);
  });
});
