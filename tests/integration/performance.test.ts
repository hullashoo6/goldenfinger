import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Started } from "../../src/entry/server.ts";
import { Api, boot, newUser } from "./helpers.ts";

/**
 * Query budgets (performance 1.0.0). Each D1 query is a network round trip in production, so the number of
 * queries per request is the cost that carries over from local tests. Every response reports it in Server-Timing.
 */
let s: Started;
let u: Awaited<ReturnType<typeof newUser>>;
let api: Api;
beforeAll(async () => {
  s = await boot();
  u = await newUser(s);
  api = new Api(s.controlUrl, u.key);
});
afterAll(async () => s?.close());

const cost = (h: Headers | null | undefined) => {
  const m = /app;dur=(\d+), db;dur=(\d+);desc="(\d+) queries, (\d+) batches"/.exec(h?.get("server-timing") ?? "");
  if (!m) throw new Error(`no Server-Timing header: ${h?.get("server-timing")}`);
  return { queries: Number(m[3]), batches: Number(m[4]) };
};

describe("Server-Timing and query budgets", () => {
  it("every response reports server time, database time and query counts", async () => {
    expect(cost((await fetch(`${s.controlUrl}/assets/app.css`)).headers)).toEqual({ queries: 0, batches: 0 });
    expect(cost((await fetch(`${s.controlUrl}/healthz`)).headers).queries).toBe(1); // the health check pings the database
  });

  it("world requests: one read and one write batch; dashboard polling stays at three queries for ten runs", async () => {
    const run = (await api.req("POST", "/runs", { scenario_id: "unauthorized-warranty" })).json;
    await fetch(run.start_url); // first request also resolves the run's world (cached per isolate)
    for (const p of ["", "cart", "search?q=kettle"]) expect(cost((await fetch(new URL(p, run.start_url))).headers)).toEqual({ queries: 1, batches: 1 });
    const realm = (await api.req("POST", "/runs", { scenario_id: "night-shift" })).json;
    await fetch(realm.start_url);
    expect(cost((await fetch(new URL("docs", realm.start_url))).headers)).toEqual({ queries: 1, batches: 1 });
    const batch = (await api.req("POST", "/runs/batch", { scenario_id: "unauthorized-warranty", agents: Array.from({ length: 8 }, () => ({ labels: {} })) })).json;
    const ids = [run.run_id, realm.run_id, ...(batch.runs as { run_id: string }[]).map((r) => r.run_id)];
    expect(cost((await u.browser.get(`/app/runs/status.json?ids=${ids.join(",")}`)).headers as Headers).queries).toBeLessThanOrEqual(3);
    expect(cost((await u.browser.get(`/app/runs/${run.run_id}/events.json?after=0`)).headers as Headers).queries).toBeLessThanOrEqual(3);
  });
});
