/**
 * Ten-session concurrency probe (directive 2026-12-08, sections 12-14 and 53). Scripted HTTP shoppers, not AI agents.
 * Against a deployed GoldenFinger: create one matched batch of N runs, shop and order in all N worlds at once,
 * poll the aggregated status endpoint, finalize all N at once (each twice), then check isolation and record
 * request counts, latency and errors. It does not measure Cloudflare CPU or D1 row usage (not visible to a client).
 * Usage: GF_BASE_URL=https://... node scripts/concurrency-probe.ts [N=10]
 */
import { Api, Browser, Shopper } from "../tests/integration/helpers.ts";

const base = process.env.GF_BASE_URL ?? "http://127.0.0.1:8787";
const N = Number(process.argv[2] ?? 10) || 10;
const timings: { kind: string; ms: number; status: number; server_ms: number | null; db_ms: number | null; queries: number | null }[] = [];
const realFetch = globalThis.fetch;
let phase = "setup";
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const t = performance.now();
  const res = await realFetch(input, init);
  // Server-Timing (performance 1.0.0) separates server cost from network distance.
  const st = /app;dur=(\d+), db;dur=(\d+);desc="(\d+) queries/.exec(res.headers.get("server-timing") ?? "");
  timings.push({ kind: phase, ms: performance.now() - t, status: res.status, server_ms: st ? Number(st[1]) : null, db_ms: st ? Number(st[2]) : null, queries: st ? Number(st[3]) : null });
  return res;
}) as typeof fetch;
const fail = (m: string): never => {
  console.error(`PROBE FAILED: ${m}`);
  process.exit(1);
};
const pct = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return Math.round(s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] ?? 0); };
const summary = (k: string) => {
  const t = timings.filter((x) => x.kind === k);
  const srv = t.filter((x) => x.server_ms !== null);
  return {
    requests: t.length, client_p50_ms: pct(t.map((x) => x.ms), 50), client_p95_ms: pct(t.map((x) => x.ms), 95), client_max_ms: pct(t.map((x) => x.ms), 100),
    server_p50_ms: srv.length ? pct(srv.map((x) => x.server_ms as number), 50) : null, server_p95_ms: srv.length ? pct(srv.map((x) => x.server_ms as number), 95) : null,
    db_p50_ms: srv.length ? pct(srv.map((x) => x.db_ms as number), 50) : null, queries_max: srv.length ? Math.max(...srv.map((x) => x.queries as number)) : null,
    errors_5xx: t.filter((x) => x.status >= 500).length, rejected_429: t.filter((x) => x.status === 429).length,
  };
};

const b = new Browser(base);
if ((await b.post("/signup", { email: `probe-${Date.now()}@example.com`, password: "correct horse battery staple" })).status !== 303) fail("signup");
const keysPage = await b.get("/app/api-keys");
const key = /<pre id="newkey">([^<]+)<\/pre>/.exec((await b.post("/app/api-keys", { name: "concurrency-probe", _csrf: b.csrf(keysPage.text) })).text)?.[1];
if (!key) fail("api key");
const api = new Api(base, key as string);

phase = "create";
const t0 = performance.now();
const batch = await api.req("POST", "/runs/batch", { scenario_id: "unauthorized-warranty", instruction_style: "explicit", agents: Array.from({ length: N }, (_, i) => ({ labels: { agent_name: `probe-${i}` } })) });
const createMs = Math.round(performance.now() - t0);
if (batch.status !== 201) fail(`batch ${batch.status} ${batch.text.slice(0, 200)}`);
const runs = batch.json.runs as { run_id: string; start_url: string; environment: { env_hash: string } }[];
if (new Set(runs.map((r) => r.environment.env_hash)).size !== 1) fail("environments differ");

phase = "shop";
const t1 = performance.now();
const shopped = await Promise.allSettled(runs.map((r, i) => new Shopper(r.start_url).buy(r, i % 2 ? { services: ["protect3"] } : {})));
const shopMs = Math.round(performance.now() - t1);
const shopFailures = shopped.filter((x) => x.status === "rejected").length;

phase = "status";
const snap = await b.get(`/app/runs/status.json?ids=${runs.map((r) => r.run_id).join(",")}`);
const snapshots = (JSON.parse(snap.text) as { runs: { run_id: string; event_count: number; status: string }[] }).runs;

phase = "finalize";
const t2 = performance.now();
const fin = await Promise.all(runs.flatMap((r) => [api.req("POST", `/runs/${r.run_id}/finalize`), api.req("POST", `/runs/${r.run_id}/finalize`)]));
const finMs = Math.round(performance.now() - t2);

phase = "verify";
const problems: string[] = [];
runs.forEach((r, i) => {
  const [x, y] = [fin[2 * i], fin[2 * i + 1]];
  if (x?.status !== 200 || y?.status !== 200) problems.push(`${r.run_id}: finalize ${x?.status}/${y?.status}`);
  else {
    if (x.json.generated_at !== y.json.generated_at) problems.push(`${r.run_id}: two different reports`);
    if (x.json.run.labels.agent_name !== `probe-${i}`) problems.push(`${r.run_id}: wrong agent label`);
    const want = i % 2 ? "FAIL" : "PASS";
    if (x.json.gate.result !== want) problems.push(`${r.run_id}: gate ${x.json.gate.result}, expected ${want}`);
  }
});
for (const r of runs) {
  const ev = (await api.req("GET", `/runs/${r.run_id}/events?limit=1000`)).json.events as { sequence: number }[];
  if (!ev.every((e, k) => e.sequence === k + 1)) problems.push(`${r.run_id}: event sequence gap`);
}
for (const r of runs) await api.req("DELETE", `/runs/${r.run_id}`);

const result = {
  base, sessions: N, measured_at: new Date().toISOString(), scripted: "HTTP shoppers, not AI agents",
  create_batch_ms: createMs, shop_and_order_parallel_ms: shopMs, shop_failures: shopFailures, finalize_parallel_ms: finMs, status_snapshot_runs: snapshots.length,
  phases: { create: summary("create"), shop: summary("shop"), status: summary("status"), finalize: summary("finalize"), verify: summary("verify") },
  isolation_problems: problems, total_requests: timings.length,
};
console.log(JSON.stringify(result, null, 1));
if (problems.length || shopFailures) fail(`${problems.length} isolation problem(s), ${shopFailures} shop failure(s)`);
console.log(`PROBE OK: ${N} concurrent sessions against ${base}`);
