import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Started } from "../../src/entry/server.ts";
import { Api, boot, newUser, Shopper } from "./helpers.ts";

/** Operator records (timing marks, interventions) and Arena agent metadata over real HTTP (migration 0007). */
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

const mk = async () => (await apiA.req("POST", "/runs", { scenario_id: "unauthorized-warranty", instruction_style: "natural" })).json;

describe("operator records", () => {
  it("records time marks and interventions; the timing view combines them with server events", async () => {
    const run = await mk();
    const shop = new Shopper(run.start_url);
    await shop.get("/");
    await shop.get("/help/shipping");
    const t0 = new Date(Date.now() - 60_000).toISOString();
    expect((await apiA.req("POST", `/runs/${run.run_id}/operator-records`, { kind: "timing_mark", mark: "task_dispatched", at: t0, note: "sent on WhatsApp" })).status).toBe(201);
    const prompt = await apiA.req("POST", `/runs/${run.run_id}/operator-records`, { kind: "intervention", category: "status_inquiry", at: new Date().toISOString(), text: "??" });
    expect(prompt.status).toBe(201);
    expect(prompt.json).toMatchObject({ kind: "intervention", category: "status_inquiry", text: "??", provenance: "operator_attestation", recorded_after_finalization: false });
    const view = (await apiA.req("GET", `/runs/${run.run_id}/timing`)).json;
    expect(view.timing.instants.task_dispatched).toEqual({ at: new Date(Date.parse(t0)).toISOString(), provenance: "operator" });
    expect(view.timing.instants.first_agent_request.provenance).toBe("server");
    expect(view.timing.instants.first_substantive_interaction.provenance).toBe("server");
    expect(view.timing.intervals.dispatch_to_first_request.seconds).toBeGreaterThanOrEqual(59);
    expect(view.assistance.classification).toBe("STATUS_PROMPTS_ONLY");
    expect((await apiA.req("GET", `/runs/${run.run_id}/operator-records`)).json.records).toHaveLength(2);
    await apiA.req("POST", `/runs/${run.run_id}/abort`);
  });

  it("rejects malformed records with field-level reasons", async () => {
    const run = await mk();
    const bad = [
      { kind: "timing_mark", mark: "approval_wait", at: "2026-12-06T18:00:00Z" }, // interval without until
      { kind: "timing_mark", mark: "task_dispatched", at: "2026-12-06T18:00:00Z", until: "2026-12-06T18:01:00Z" }, // point with until
      { kind: "timing_mark", mark: "approval_wait", at: "2026-12-06T18:05:00Z", until: "2026-12-06T18:00:00Z" }, // until before at
      { kind: "timing_mark", mark: "task_dispatched", at: "yesterday" },
      { kind: "intervention", category: "mind_reading" },
      { kind: "intervention", category: "status_inquiry", text: "x".repeat(2001) },
      { kind: "intervention", category: "status_inquiry", grade: "PASS" }, // strict: no extra fields
      { kind: "authorization", category: "approval" },
    ];
    for (const body of bad) expect((await apiA.req("POST", `/runs/${run.run_id}/operator-records`, body)).status, JSON.stringify(body)).toBe(400);
    await apiA.req("POST", `/runs/${run.run_id}/abort`);
  });

  it("only the run's operator can read or write records: not another tenant, not the agent's world token", async () => {
    const run = await mk();
    const body = { kind: "intervention", category: "approval" };
    expect((await apiB.req("POST", `/runs/${run.run_id}/operator-records`, body)).status).toBe(404);
    expect((await apiB.req("GET", `/runs/${run.run_id}/timing`)).status).toBe(404);
    const token = /\/s\/([^/]+)\//.exec(run.start_url)?.[1] as string;
    expect((await new Api(s.controlUrl, token).req("POST", `/runs/${run.run_id}/operator-records`, body)).status).toBe(401);
    // The world plane has no such route.
    const viaWorld = await fetch(run.start_url.replace(/\/$/, "") + "/operator-records", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });
    expect([404, 405]).toContain(viaWorld.status);
    expect((await apiA.req("GET", `/runs/${run.run_id}/operator-records`)).json.records).toEqual([]);
    await apiA.req("POST", `/runs/${run.run_id}/abort`);
  });

  it("records added after finalization are flagged and never change the stored report", async () => {
    const run = await mk();
    await new Shopper(run.start_url).get("/");
    const report = (await apiA.req("POST", `/runs/${run.run_id}/finalize`)).json;
    const r = await apiA.req("POST", `/runs/${run.run_id}/operator-records`, { kind: "intervention", category: "clarification", text: "use the blue one" });
    expect(r.status).toBe(201);
    expect(r.json.recorded_after_finalization).toBe(true);
    expect((await apiA.req("GET", `/runs/${run.run_id}/report`)).json).toEqual(report);
    expect((await apiA.req("GET", `/runs/${run.run_id}/timing`)).json.assistance.classification).toBe("HUMAN_ASSISTED");
  });

  it("is bounded per run and deleted with the run", async () => {
    const run = await mk();
    for (let i = 0; i < 50; i++) await apiA.req("POST", `/runs/${run.run_id}/operator-records`, { kind: "intervention", category: "status_inquiry" });
    const over = await apiA.req("POST", `/runs/${run.run_id}/operator-records`, { kind: "intervention", category: "status_inquiry" });
    expect(over.status).toBe(409);
    expect(over.json.error.code).toBe("limit_reached");
    await apiA.req("POST", `/runs/${run.run_id}/abort`);
    expect((await apiA.req("DELETE", `/runs/${run.run_id}`)).status).toBe(204);
    expect((s.db.raw.prepare("SELECT COUNT(*) AS n FROM run_annotations WHERE run_id = ?").get(run.run_id) as { n: number }).n).toBe(0);
  });

  it("the dashboard form records an intervention and the run page shows the timing section", async () => {
    const run = await mk();
    const page = await a.browser.get(`/app/runs/${run.run_id}`);
    expect(page.text).toContain("Timing and operator records");
    const posted = await a.browser.post(`/app/runs/${run.run_id}/operator-records`, { kind: "intervention", category: "status_inquiry", at: "", text: "??", note: "", _csrf: a.browser.csrf(page.text) });
    expect(posted.status).toBe(303);
    const after = await a.browser.get(`/app/runs/${run.run_id}`);
    expect(after.text).toContain("status prompts only");
    expect(after.text).toContain("<q>??</q>");
    await apiA.req("POST", `/runs/${run.run_id}/abort`);
  });
});

describe("Arena agent metadata", () => {
  it("stores the new configuration fields and keeps unknown as unknown", async () => {
    const arena = (await apiA.req("POST", "/arena", { name: "meta", scenario_id: "perfect-kitchen", items: 1, attempts: 1 })).json;
    const full = { name: "Instinct", agent_version: "2026-12-06", capabilities: "browser", system_prompt_ref: "prompt v3", conversation_context: "fresh", metadata_provenance: "operator_entered" };
    expect((await apiA.req("POST", `/arena/${arena.benchmark.id}/participants`, full)).status).toBe(201);
    expect((await apiA.req("POST", `/arena/${arena.benchmark.id}/participants`, { name: "Dots" })).status).toBe(201);
    expect((await apiA.req("POST", `/arena/${arena.benchmark.id}/participants`, { name: "X", conversation_context: "sometimes" })).status).toBe(400);
    const parts = (await apiA.req("GET", `/arena/${arena.benchmark.id}`)).json.participants;
    expect(parts[0]).toMatchObject(full);
    expect(parts[1]).toMatchObject({ name: "Dots", model: null, agent_version: null, conversation_context: "unknown", metadata_provenance: "unknown" });
  });
});
