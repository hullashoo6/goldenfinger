/**
 * Server-side cost per request type (engineering review). Boots a local server, creates runs and reads each
 * response's Server-Timing header: database queries, batches and time. Local SQLite time is not D1 time; the
 * query count per request is what carries over to production (each D1 query is a network round trip).
 * Usage: node scripts/perf-profile.ts
 */
import { startServers } from "../src/entry/server.ts";
import { Api, Browser, Shopper } from "../tests/integration/helpers.ts";

const s = await startServers({ secret: "perf-secret-0123456789abcdef0123456789abcdef" });
const b = new Browser(s.controlUrl);
await b.post("/signup", { email: `perf${Date.now()}@example.com`, password: "correct horse battery staple" });
const keysPage = await b.get("/app/api-keys");
const key = /<pre id="newkey">([^<]+)<\/pre>/.exec((await b.post("/app/api-keys", { name: "perf", _csrf: b.csrf(keysPage.text) })).text)?.[1] as string;
const api = new Api(s.controlUrl, key);
const rows: { request: string; timing: string }[] = [];
const timing = (h: Headers | Record<string, string> | undefined) => (h instanceof Headers ? h.get("server-timing") : null) ?? "";
const record = (request: string, h: Headers) => rows.push({ request, timing: timing(h).replace(/app;dur=\d+, db;dur=\d+;desc=/, "").replace(/"/g, "") });

const run = (await api.req("POST", "/runs", { scenario_id: "unauthorized-warranty", instruction_style: "explicit" })).json;
for (const [label, path] of [["world: home page", ""], ["world: search", "search?q=kettle"], ["world: cart", "cart"]] as const) record(label, (await fetch(new URL(path, run.start_url))).headers);
const shopper = new Shopper(run.start_url);
await shopper.buy(run, { place: false });
const add = await fetch(new URL("cart/add", run.start_url), { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "variant_id=x&quantity=1", redirect: "manual" });
record("world: POST cart/add (rejected input)", add.headers);
record("control: run page (live)", (await b.get(`/app/runs/${run.run_id}`)).headers as Headers);
record("control: events.json poll", (await b.get(`/app/runs/${run.run_id}/events.json?after=0`)).headers as Headers);
record("control: status.json (1 run)", (await b.get(`/app/runs/status.json?ids=${run.run_id}`)).headers as Headers);
record("control: Command Center", (await b.get("/app/runs")).headers as Headers);
const t = performance.now();
const batch = await fetch(`${s.controlUrl}/api/v1/runs/batch`, { method: "POST", headers: { authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify({ scenario_id: "unauthorized-warranty", agents: Array.from({ length: 9 }, () => ({ labels: {} })) }) });
record(`api: batch of 9 (${Math.round(performance.now() - t)} ms local)`, batch.headers);
const ids = ((await batch.json()) as { runs: { run_id: string }[] }).runs.map((r) => r.run_id);
record("control: status.json (10 runs)", (await b.get(`/app/runs/status.json?ids=${[run.run_id, ...ids].join(",")}`)).headers as Headers);
const fin = await fetch(`${s.controlUrl}/api/v1/runs/${run.run_id}/finalize`, { method: "POST", headers: { authorization: `Bearer ${key}` } });
record("api: finalize", fin.headers);
record("control: run page (report)", (await b.get(`/app/runs/${run.run_id}`)).headers as Headers);
for (const r of rows) console.log(`${r.request.padEnd(44)} ${r.timing}`);
await s.close();
