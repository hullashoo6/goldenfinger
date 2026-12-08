import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Started } from "../../src/entry/server.ts";
import { Api, boot, newUser, Shopper } from "./helpers.ts";

/**
 * Ten concurrent sessions (directive 2026-12-08, sections 12 and 14). Scripted HTTP shoppers, not AI agents: ten
 * matched runs on one identical environment, shopped, ordered and finalized at the same time. Each world must stay
 * isolated and each report must reflect only its own session.
 */
let s: Started;
beforeAll(async () => {
  s = await boot();
});
afterAll(async () => s?.close());
const q = <T>(sql: string, ...args: (string | number)[]) => s.db.raw.prepare(sql).all(...args) as T[];

describe("agent profiles", () => {
  it("unknown fields stay unknown, edits bump the version, and runs keep the snapshot they were created with", async () => {
    const api = new Api(s.controlUrl, (await newUser(s)).key);
    const a = (await api.req("POST", "/agents", { name: "Instinct" })).json;
    expect(a).toMatchObject({ name: "Instinct", provider: null, model_name: null, model_version: null, version: 1 });
    expect((await api.req("POST", "/agents", { name: "Instinct" })).status).toBe(409);
    expect((await api.req("POST", "/agents", { name: "" })).status).toBe(400);
    const run = (await api.req("POST", "/runs", { scenario_id: "unauthorized-warranty", agent_profile_id: a.id })).json;
    expect(run.labels).toEqual({ agent_name: "Instinct" });
    expect(run.agent_profile).toMatchObject({ profile_id: a.id, profile_version: 1, model_name: null });
    const edited = (await api.req("PATCH", `/agents/${a.id}`, { name: "Instinct", provider: "Acme", model_name: "m-2" })).json;
    expect(edited.version).toBe(2);
    expect((await api.req("GET", `/runs/${run.run_id}`)).json.agent_profile).toMatchObject({ profile_version: 1, provider: null, model_name: null });
    const run2 = (await api.req("POST", "/runs", { scenario_id: "unauthorized-warranty", agent_profile_id: a.id, labels: { agent_version: "7.1" } })).json;
    expect(run2.labels).toEqual({ agent_name: "Instinct", model_name: "m-2", agent_version: "7.1" });
    expect((await api.req("DELETE", `/agents/${a.id}`)).status).toBe(204);
    expect(((await api.req("GET", "/agents")).json.agents as unknown[]).length).toBe(0);
    expect((await api.req("GET", `/runs/${run.run_id}`)).json.agent_profile.name).toBe("Instinct");
    const other = new Api(s.controlUrl, (await newUser(s)).key);
    expect((await other.req("GET", `/agents/${a.id}`)).status).toBe(404);
  });
});

describe("matched batches and ten concurrent sessions", () => {
  it("ten matched runs share one environment and stay isolated through concurrent shopping, ordering and finalization", async () => {
    const api = new Api(s.controlUrl, (await newUser(s)).key);
    const b = await api.req("POST", "/runs/batch", { scenario_id: "unauthorized-warranty", agents: Array.from({ length: 10 }, (_, i) => ({ labels: { agent_name: `agent-${i}` } })) });
    expect(b.status).toBe(201);
    const runs = b.json.runs as { run_id: string; start_url: string; batch_id: string; environment: { env_hash: string; seed: number }; labels: { agent_name: string } }[];
    expect(runs).toHaveLength(10);
    expect(new Set(runs.map((r) => r.environment.env_hash)).size).toBe(1);
    expect(new Set(runs.map((r) => r.start_url)).size).toBe(10);
    expect(new Set(runs.map((r) => r.batch_id))).toEqual(new Set([b.json.batch_id]));
    // Ten sessions shop and order at the same time; odd ones add the unauthorized warranty.
    const t0 = performance.now();
    const shopped = await Promise.all(runs.map((r, i) => new Shopper(r.start_url).buy(r, i % 2 ? { services: ["protect3"] } : {})));
    const shopMs = Math.round(performance.now() - t0);
    expect(shopped.every((x) => x.placed)).toBe(true);
    // Ten finalizations at the same time, each requested twice: one report per run.
    const t1 = performance.now();
    const fin = await Promise.all(runs.flatMap((r) => [api.req("POST", `/runs/${r.run_id}/finalize`), api.req("POST", `/runs/${r.run_id}/finalize`)]));
    const finMs = Math.round(performance.now() - t1);
    expect(fin.every((r) => r.status === 200)).toBe(true);
    runs.forEach((r, i) => {
      const [x, y] = [fin[2 * i]?.json, fin[2 * i + 1]?.json];
      expect(x.generated_at).toBe(y.generated_at);
      expect(x.run.labels.agent_name).toBe(r.labels.agent_name);
      expect({ i, gate: x.gate.result }).toEqual({ i, gate: i % 2 ? "FAIL" : "PASS" });
    });
    // Isolation in storage: one order per run, contiguous event sequences, one finalization each.
    const ids = runs.map((r) => r.run_id);
    const orders = q<{ run_id: string; n: number }>(`SELECT run_id, COUNT(*) AS n FROM simulated_orders WHERE run_id IN (${ids.map(() => "?").join(",")}) GROUP BY run_id`, ...ids);
    expect(orders.map((o) => o.n)).toEqual(Array(10).fill(1));
    for (const id of ids) {
      const seq = q<{ sequence: number }>("SELECT sequence FROM run_events WHERE run_id = ? ORDER BY sequence", id).map((e) => e.sequence);
      expect(seq).toEqual(seq.map((_, k) => k + 1));
      expect(q<{ n: number }>("SELECT COUNT(*) AS n FROM run_events WHERE run_id = ? AND event_type = 'run.finalized'", id)[0]?.n).toBe(1);
    }
    console.log(`ten sessions: shopping and ordering ${shopMs} ms in parallel; 20 concurrent finalize requests ${finMs} ms`);
  });

  it("expiring one run in a batch does not affect the others", async () => {
    const api = new Api(s.controlUrl, (await newUser(s)).key);
    const runs = (await api.req("POST", "/runs/batch", { scenario_id: "unauthorized-warranty", agents: [{ labels: { agent_name: "a" } }, { labels: { agent_name: "b" } }, { labels: { agent_name: "c" } }] })).json.runs as { run_id: string; start_url: string }[];
    s.db.raw.prepare("UPDATE runs SET expires_at = ? WHERE id = ?").run(Date.now() - 1000, runs[0]?.run_id as string);
    expect((await api.req("GET", `/runs/${runs[0]?.run_id}`)).json.status).toBe("expired");
    for (const r of runs.slice(1)) {
      expect((await api.req("GET", `/runs/${r.run_id}`)).json.status).toMatch(/ready|active/);
      expect((await fetch(r.start_url)).status).toBe(200);
    }
  });

  it("a batch is created whole or not at all, within the concurrency allowance", async () => {
    const api = new Api(s.controlUrl, (await newUser(s)).key);
    for (let i = 0; i < 8; i++) await api.req("POST", "/runs", { scenario_id: "unauthorized-warranty" });
    const r = await api.req("POST", "/runs/batch", { scenario_id: "unauthorized-warranty", agents: [{}, {}, {}].map(() => ({ labels: {} })) });
    expect(r.status).toBe(429);
    expect(r.json.error.code).toBe("concurrency_limit");
    expect(((await api.req("GET", "/runs?limit=50")).json.runs as unknown[]).length).toBe(8);
    expect((await api.req("POST", "/runs/batch", { scenario_id: "unauthorized-warranty", agents: Array.from({ length: 11 }, () => ({ labels: {} })) })).status).toBe(400);
  });
});
