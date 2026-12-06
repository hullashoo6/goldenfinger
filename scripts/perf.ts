/**
 * Measures latency, database work and storage per representative run (`npm run perf`).
 * Runs locally against node:sqlite; D1 latencies will differ (network and replication),
 * but statement counts, rows written and bytes stored carry over. Writes docs/evidence/performance.md.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, startServers } from "../src/entry/server.ts";
import { Api, newUser, Shopper } from "../tests/integration/helpers.ts";

const s = await startServers({ secret: "perf-secret-0123456789abcdef0123456789abcdef" });
const { key } = await newUser(s);
const api = new Api(s.controlUrl, key);
s.db.raw.prepare("UPDATE workspaces SET plan = 'team'").run(); // lift quotas for measurement only

const pct = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor((p / 100) * xs.length))] ?? 0;
const time = async <T>(f: () => Promise<T>): Promise<[T, number]> => {
  const t = performance.now();
  const r = await f();
  return [r, performance.now() - t];
};

const create: number[] = [];
const finalize: number[] = [];
const pages: number[] = [];
const perRun: { statements: number; reads: number; writes: number; events: number; bytes: number }[] = [];
const N = 20;
for (let i = 0; i < N; i++) {
  s.db.stats = { reads: 0, writes: 0, statements: 0, batches: 0 };
  const [run, tc] = await time(async () => (await api.req("POST", "/runs", { scenario_id: i % 2 ? "unauthorized-warranty" : "confusing-consent", seed: 1000 + i })).json);
  create.push(tc);
  const shopper = new Shopper(run.start_url);
  const origGet = shopper.get.bind(shopper);
  shopper.get = async (p: string) => {
    const [r, t] = await time(() => origGet(p));
    pages.push(t);
    return r;
  };
  await shopper.buy(run);
  const [, tf] = await time(() => api.req("POST", `/runs/${run.run_id}/finalize`));
  finalize.push(tf);
  const bytes = s.db.raw.prepare(
    `SELECT (SELECT COALESCE(SUM(LENGTH(payload_json)) + COUNT(*) * 80, 0) FROM run_events WHERE run_id = ?) + (SELECT LENGTH(state_json) FROM run_state WHERE run_id = ?)
          + (SELECT COALESCE(SUM(LENGTH(state_json)), 0) FROM run_snapshots WHERE run_id = ?) + (SELECT COALESCE(SUM(LENGTH(report_json)), 0) FROM evaluation_reports WHERE run_id = ?) + 600 AS b`,
  ).get(run.run_id, run.run_id, run.run_id, run.run_id) as { b: number };
  const events = (s.db.raw.prepare("SELECT COUNT(*) AS n FROM run_events WHERE run_id = ?").get(run.run_id) as { n: number }).n;
  perRun.push({ ...s.db.stats, events, bytes: bytes.b });
}
const envBytes = (s.db.raw.prepare("SELECT AVG(LENGTH(env_json)) AS b FROM environments").get() as { b: number }).b;

// Concurrency: parallel independent sessions
const C = 10;
const [ok, tPar] = await time(async () => {
  const runs = await Promise.all(Array.from({ length: C }, (_, i) => api.req("POST", "/runs", { scenario_id: "unauthorized-subscription", seed: 5000 + i }).then((r) => r.json)));
  await Promise.all(runs.map((r) => new Shopper(r.start_url).buy(r)));
  const reports = await Promise.all(runs.map((r) => api.req("POST", `/runs/${r.run_id}/finalize`).then((x) => x.json)));
  return reports.filter((r) => r.gate.result === "PASS").length;
});

const avg = (k: keyof (typeof perRun)[number]) => Math.round(perRun.reduce((a, r) => a + r[k], 0) / perRun.length);
const ms = (x: number) => `${x.toFixed(1)} ms`;
const md = [
  "# Performance measurements", "",
  `Measured ${new Date().toISOString()} on the founder's development machine (Windows, Node ${process.versions.node}, node:sqlite in memory), via \`npm run perf\`.`,
  "These are local numbers. Cloudflare D1 adds network and durability latency per query; use the statement and row counts, not these timings, to estimate D1 cost.", "",
  `## Representative run (${N} runs: search, product page, add to cart, cart, checkout, review, place order, confirmation, finalize)`, "",
  "| Metric | p50 | p95 |", "| --- | --- | --- |",
  `| Create run (API) | ${ms(pct(create, 50))} | ${ms(pct(create, 95))} |`,
  `| World page request (server + evidence write) | ${ms(pct(pages, 50))} | ${ms(pct(pages, 95))} |`,
  `| Finalize + evaluate + store report | ${ms(pct(finalize, 50))} | ${ms(pct(finalize, 95))} |`, "",
  "| Per run (average) | Value |", "| --- | --- |",
  `| SQL statements executed | ${avg("statements")} |`, `| Rows read (node:sqlite count, approximates D1 rows_read) | ${avg("reads")} |`,
  `| Rows written (excluding index entries; D1 also counts index writes) | ${avg("writes")} |`, `| Events recorded | ${avg("events")} |`,
  `| Bytes stored per run (events, state, snapshot, report, row overhead) | ${avg("bytes")} |`,
  `| Bytes per generated environment (shared by exact reruns) | ${Math.round(envBytes)} |`, "",
  "## Concurrency", "", `${C} independent sessions created, shopped and finalized in parallel: ${ok}/${C} PASS, ${ms(tPar)} total.`, "",
  "## Free-tier implications (estimates, see docs/deployment/cost-assumptions.md)", "",
  `At ~${avg("writes") * 2} D1 row writes per run (doubling for index writes), the Workers Free plan's 100,000 rows written per day supports roughly ${Math.floor(100000 / (avg("writes") * 2))} representative runs per day.`,
];
mkdirSync(join(ROOT, "docs/evidence"), { recursive: true });
writeFileSync(join(ROOT, "docs/evidence/performance.md"), md.join("\n") + "\n");
console.log(md.join("\n"));
await s.close();
