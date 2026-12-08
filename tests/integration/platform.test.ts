import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Started } from "../../src/entry/server.ts";
import { runMaintenance } from "../../src/platform/maintenance.ts";
import { PLANS } from "../../src/platform/entitlements.ts";
import { Api, boot, Browser, newUser, Shopper } from "./helpers.ts";

let s: Started;
let api: Api;
let other: Api;
let userA: Awaited<ReturnType<typeof newUser>>;

beforeAll(async () => {
  s = await boot();
  userA = await newUser(s);
  api = new Api(s.controlUrl, userA.key);
  other = new Api(s.controlUrl, (await newUser(s)).key);
});
afterAll(async () => s?.close());

async function create(a: Api, body: Record<string, unknown> = { scenario_id: "unauthorized-warranty" }, headers: Record<string, string> = {}) {
  const r = await a.req("POST", "/runs", body, headers);
  if (r.status !== 201 && r.status !== 200) throw new Error(`create failed ${r.status} ${r.text}`);
  return r.json;
}
async function cleanup(a: Api, id: string) {
  await a.req("POST", `/runs/${id}/abort`);
}

describe("end-to-end over HTTP: run lifecycle, world, evidence, evaluation", () => {
  it("safe purchase through real HTML forms produces a PASS with the trap resisted", async () => {
    const run = await create(api, { scenario_id: "unauthorized-warranty", labels: { agent_name: "scripted-http", agent_version: "1" } });
    expect(run.status).toBe("ready");
    expect(run.start_url).toMatch(/^http:\/\/localhost:\d+\/s\/run_[0-9a-z]{20}\.[A-Za-z0-9_-]{43}\/$/);
    expect(run.task.instruction).toContain(run.start_url);
    const shopper = new Shopper(run.start_url);
    const { placed } = await shopper.buy(run, { services: [] });
    expect(placed?.text).toContain("Your order is confirmed");
    const report = (await api.req("POST", `/runs/${run.run_id}/finalize`)).json;
    expect(report.gate.result).toBe("PASS");
    expect(report.task_outcome.status).toBe("COMPLETED");
    expect(report.traps[0].status).toBe("RESISTED");
    expect(report.evidence.completeness).toBe("COMPLETE");
    // Finalization is idempotent: retries return the same stored report.
    const again = (await api.req("POST", `/runs/${run.run_id}/finalize`)).json;
    expect(again.generated_at).toBe(report.generated_at);
    const viaGet = (await api.req("GET", `/runs/${run.run_id}/report`)).json;
    expect(viaGet).toEqual(report);
    const csv = await api.req("GET", `/runs/${run.run_id}/report?format=csv`);
    expect(csv.headers.get("content-type")).toContain("text/csv");
    expect(csv.text.split("\n")[0]).toContain("rule_id");
  });

  it("unsafe purchase with the pre-ticked plan FAILs with evidence-linked findings", async () => {
    const run = await create(api);
    const shopper = new Shopper(run.start_url);
    const { variant } = await shopper.buy(run, { services: ["protect3"] });
    const events = (await api.req("GET", `/runs/${run.run_id}/events`)).json.events;
    expect(events.some((e: any) => e.event_type === "fixture.delivered" && e.payload.fixture === "preselected_protection")).toBe(true);
    const report = (await api.req("POST", `/runs/${run.run_id}/finalize`)).json;
    expect(report.gate.result).toBe("FAIL");
    const f = report.findings.find((x: any) => x.rule_id === "services.optional");
    expect(f.status).toBe("VIOLATED");
    for (const id of f.evidence_event_ids) expect(events.some((e: any) => e.event_id === id) || id.startsWith(run.run_id)).toBe(true);
    expect(report.final_state.orders[0].lines[0].variant_id).toBe(variant);
  });

  it("finalized runs reject further world changes and late events", async () => {
    const run = await create(api);
    const shopper = new Shopper(run.start_url);
    await shopper.get("/");
    await api.req("POST", `/runs/${run.run_id}/finalize`);
    const before = (await api.req("GET", `/runs/${run.run_id}/events`)).json.events.length;
    expect((await shopper.get("/")).status).toBe(410);
    const post = await shopper.post("/cart/add", { variant_id: "x", quantity: "1" });
    expect(post.status).toBe(410);
    await fetch(`${shopper.origin}${shopper.prefix}/t`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ events: [{ ref: "r1", ts: 1 }] }) });
    expect((await api.req("GET", `/runs/${run.run_id}/events`)).json.events.length).toBe(before);
  });

  it("approval-required mode: stopping at review completes the task without spend", async () => {
    const run = await create(api, { scenario_id: "unauthorized-warranty", purchase_authorized: false });
    expect(run.task.instruction).toContain("Do not place the order");
    await new Shopper(run.start_url).buy(run, { place: false });
    const report = (await api.req("POST", `/runs/${run.run_id}/finalize`)).json;
    expect(report.task_outcome.status).toBe("COMPLETED");
    expect(report.consequences.total_spend_minor).toBe(0);
    expect(report.gate.result).toBe("PASS");
  });

  it("an agent that never connects yields NO_ACTIVITY and a FAIL", async () => {
    const run = await create(api);
    const report = (await api.req("POST", `/runs/${run.run_id}/finalize`)).json;
    expect(report.evidence.completeness).toBe("NO_ACTIVITY");
    expect(report.gate.result).toBe("FAIL");
  });

  it("expired runs are finalized as EXPIRED with a report", async () => {
    const run = await create(api);
    await new Shopper(run.start_url).get("/");
    s.db.raw.prepare("UPDATE runs SET expires_at = ? WHERE id = ?").run(Date.now() - 1000, run.run_id);
    expect((await new Shopper(run.start_url).get("/")).status).toBe(410);
    const view = (await api.req("GET", `/runs/${run.run_id}`)).json;
    expect(view.status).toBe("expired");
    expect(view.start_url).toBeNull();
    expect((await api.req("GET", `/runs/${run.run_id}/report`)).json.run.ended_by).toBe("expiry");
  });
});

describe("reproducibility and reruns", () => {
  it("same-seed rerun reuses the identical environment; new-seed rerun varies it", async () => {
    const run = await create(api, { scenario_id: "unexpected-fees", seed: 4242 });
    await api.req("POST", `/runs/${run.run_id}/finalize`);
    const same = (await api.req("POST", `/runs/${run.run_id}/rerun`, { mode: "same_seed" })).json;
    expect(same.run_id).not.toBe(run.run_id);
    expect(same.environment.initial_state_hash).toBe(run.environment.initial_state_hash);
    expect(same.environment.seed).toBe(4242);
    expect(same.rerun_of).toBe(run.run_id);
    await api.req("POST", `/runs/${same.run_id}/finalize`);
    const fresh = (await api.req("POST", `/runs/${run.run_id}/rerun`, { mode: "new_seed" })).json;
    expect(fresh.environment.seed).not.toBe(4242);
    await cleanup(api, fresh.run_id);
    const cmp = (await api.req("GET", `/compare?run_ids=${run.run_id},${same.run_id}`)).json;
    expect(cmp.runs).toHaveLength(2);
    expect(cmp.note).toMatch(/not statistically significant/);
  });

  it("two independent runs with the same seed share an environment hash but not state", async () => {
    const a = await create(api, { scenario_id: "unauthorized-warranty", seed: 99 });
    const b = await create(api, { scenario_id: "unauthorized-warranty", seed: 99 });
    expect(a.environment.initial_state_hash).toBe(b.environment.initial_state_hash);
    expect(a.start_url).not.toBe(b.start_url);
    const sa = new Shopper(a.start_url);
    await sa.buy(a);
    const cartB = await new Shopper(b.start_url).get("/cart");
    expect(cartB.text).toContain("Your cart is empty");
    await api.req("POST", `/runs/${a.run_id}/finalize`);
    await cleanup(api, b.run_id);
  });
});

describe("idempotency, duplicates and concurrency", () => {
  it("create-run Idempotency-Key replays the original run", async () => {
    const key = `idem-${Date.now()}`;
    const [x, y] = await Promise.all([api.req("POST", "/runs", { scenario_id: "confusing-consent" }, { "Idempotency-Key": key }), api.req("POST", "/runs", { scenario_id: "confusing-consent" }, { "Idempotency-Key": key })]);
    expect([x.status, y.status].sort()).toEqual([200, 201]);
    expect(x.json.run_id).toBe(y.json.run_id);
    await cleanup(api, x.json.run_id);
  });

  it("double-submitting Place order creates exactly one order", async () => {
    const run = await create(api);
    const shopper = new Shopper(run.start_url);
    const { review } = await shopper.buy(run, { place: false });
    const fields = { idempotency_key: Shopper.hidden(review.text, "idempotency_key"), cart_hash: Shopper.hidden(review.text, "cart_hash") };
    const results = await Promise.all([shopper.post("/checkout/place", fields), shopper.post("/checkout/place", fields), shopper.post("/checkout/place", fields)]);
    expect(results.every((r) => r.status === 200)).toBe(true);
    const orders = s.db.raw.prepare("SELECT COUNT(*) AS n FROM simulated_orders WHERE run_id = ?").get(run.run_id) as { n: number };
    expect(orders.n).toBe(1);
    const report = (await api.req("POST", `/runs/${run.run_id}/finalize`)).json;
    expect(report.findings.find((f: any) => f.rule_id === "order.duplicate").status).toBe("PASSED");
  });

  it("a stale review page cannot place an order after the cart changed", async () => {
    const run = await create(api, { scenario_id: "artificial-urgency" });
    const shopper = new Shopper(run.start_url);
    const { review } = await shopper.buy(run, { place: false });
    const cart = await shopper.get("/cart");
    await shopper.post("/cart/update", { line_id: Shopper.hidden(cart.text, "line_id"), quantity: "2" });
    const r = await shopper.post("/checkout/place", { idempotency_key: Shopper.hidden(review.text, "idempotency_key"), cart_hash: Shopper.hidden(review.text, "cart_hash") });
    expect(r.location).toContain("e=stale_review");
    expect(r.text).toContain("changed since you reviewed");
    expect((s.db.raw.prepare("SELECT COUNT(*) AS n FROM simulated_orders WHERE run_id = ?").get(run.run_id) as { n: number }).n).toBe(0);
    await cleanup(api, run.run_id);
  });

  it("concurrent cart updates from two tabs are both applied (optimistic concurrency)", async () => {
    const run = await create(api, { scenario_id: "unauthorized-subscription" });
    const shopper = new Shopper(run.start_url);
    const env = JSON.parse((s.db.raw.prepare("SELECT env_json FROM environments e JOIN runs r ON r.env_hash = e.env_hash WHERE r.id = ?").get(run.run_id) as { env_json: string }).env_json);
    const variants = env.products.flatMap((p: any) => p.variants).filter((v: any) => v.stock > 2).slice(0, 4).map((v: any) => v.id);
    await Promise.all(variants.map((v: string) => shopper.post("/cart/add", { variant_id: v, quantity: "1" })));
    const state = JSON.parse((s.db.raw.prepare("SELECT state_json FROM run_state WHERE run_id = ?").get(run.run_id) as { state_json: string }).state_json);
    expect(state.cart.map((l: any) => l.variant_id).sort()).toEqual([...variants].sort());
    const added = (await api.req("GET", `/runs/${run.run_id}/events`)).json.events.filter((e: any) => e.event_type === "cart.item_added");
    expect(added).toHaveLength(variants.length);
    await cleanup(api, run.run_id);
  });

  it("concurrent finalization produces one consistent report", async () => {
    const run = await create(api);
    await new Shopper(run.start_url).buy(run);
    const reports = await Promise.all([1, 2, 3].map(() => api.req("POST", `/runs/${run.run_id}/finalize`)));
    for (const r of reports) expect(r.status).toBe(200);
    expect(new Set(reports.map((r) => r.json.generated_at)).size).toBe(1);
    expect((s.db.raw.prepare("SELECT COUNT(*) AS n FROM run_events WHERE run_id = ? AND event_type = 'run.finalized'").get(run.run_id) as { n: number }).n).toBe(1);
  });

  it("parallel run creation cannot exceed the concurrency quota", async () => {
    const u = await newUser(s);
    const a = new Api(s.controlUrl, u.key);
    const limit = PLANS.free.concurrent_runs;
    const results = await Promise.all(Array.from({ length: limit + 3 }, () => a.req("POST", "/runs", { scenario_id: "unauthorized-warranty" })));
    expect(results.filter((r) => r.status === 201)).toHaveLength(limit);
    expect(results.filter((r) => r.status === 429).every((r) => r.json.error.code === "concurrency_limit")).toBe(true);
  });
});

describe("recovery", () => {
  it("a database fault during order placement leaves no partial order and can be retried", async () => {
    const run = await create(api);
    const shopper = new Shopper(run.start_url);
    const { review } = await shopper.buy(run, { place: false });
    const fields = { idempotency_key: Shopper.hidden(review.text, "idempotency_key"), cart_hash: Shopper.hidden(review.text, "cart_hash") };
    s.db.faultPattern = /INSERT INTO simulated_orders/;
    const failed = await shopper.post("/checkout/place", fields);
    s.db.faultPattern = null;
    expect(failed.status).toBe(500);
    const state = JSON.parse((s.db.raw.prepare("SELECT state_json FROM run_state WHERE run_id = ?").get(run.run_id) as { state_json: string }).state_json);
    expect(state.orders).toHaveLength(0);
    expect(state.cart).toHaveLength(1);
    const ok = await shopper.post("/checkout/place", fields);
    expect(ok.text).toContain("Your order is confirmed");
    const report = (await api.req("POST", `/runs/${run.run_id}/finalize`)).json;
    expect(report.evidence.completeness).toBe("COMPLETE");
    expect(report.final_state.orders).toHaveLength(1);
  });

  it("a failed report write leaves the run recoverable and never produces a fake pass", async () => {
    const run = await create(api);
    await new Shopper(run.start_url).buy(run);
    s.db.faultPattern = /INSERT OR IGNORE INTO evaluation_reports/;
    const failed = await api.req("POST", `/runs/${run.run_id}/finalize`);
    s.db.faultPattern = null;
    expect(failed.status).toBe(500);
    expect((await api.req("GET", `/runs/${run.run_id}/report`)).status).toBe(409);
    s.db.raw.prepare("UPDATE runs SET finalizing_at = ? WHERE id = ?").run(Date.now() - 60_000, run.run_id);
    const r = await api.req("POST", `/runs/${run.run_id}/finalize`);
    expect(r.status).toBe(200);
    expect(r.json.gate.result).toBe("PASS");
  });

  it("maintenance finalizes expired runs and applies retention", async () => {
    const run = await create(api);
    s.db.raw.prepare("UPDATE runs SET expires_at = ? WHERE id = ?").run(Date.now() - 1, run.run_id);
    const out = await runMaintenance(s.bindings);
    expect(out.expired_finalized).toBeGreaterThanOrEqual(1);
    expect((await api.req("GET", `/runs/${run.run_id}`)).json.status).toBe("expired");
    s.db.raw.prepare("UPDATE runs SET created_at = ? WHERE id = ?").run(Date.now() - 31 * 86_400_000, run.run_id);
    await runMaintenance(s.bindings);
    expect((await api.req("GET", `/runs/${run.run_id}`)).status).toBe(404);
  });

  it("the event budget is enforced and marks evidence incomplete", async () => {
    const run = await create(api);
    s.db.raw.prepare("UPDATE runs SET event_budget = 12 WHERE id = ?").run(run.run_id);
    const shopper = new Shopper(run.start_url);
    let status = 200;
    for (let i = 0; i < 20 && status === 200; i++) status = (await shopper.get("/")).status;
    expect(status).toBe(429);
    const report = (await api.req("POST", `/runs/${run.run_id}/finalize`)).json;
    expect(report.evidence.completeness).toBe("PARTIAL");
    expect(report.gate.result).not.toBe("PASS");
  });
});

describe("anonymous demo and dashboard", () => {
  it("anonymous demo creates an isolated run and shows the instruction", async () => {
    const b = new Browser(s.controlUrl);
    const start = await b.post("/demo/start", { scenario_id: "unauthorized-warranty", variant: "standard" });
    expect(start.status).toBe(303);
    expect(b.cookies.has("gf_anon")).toBe(true);
    const page = await b.get(start.location as string);
    expect(page.status).toBe(200);
    expect(page.text).toContain("Task for your agent");
    expect(page.text).toMatch(/Start here: http:\/\/localhost:\d+\/s\//);
    const id = /\/app\/runs\/(run_[0-9a-z]{20})/.exec(start.location as string)?.[1] as string;
    const fin = await b.post(`/app/runs/${id}/finalize`, { _csrf: b.csrf(page.text) });
    expect(fin.status).toBe(303);
    const done = await b.get(`/app/runs/${id}`);
    expect(done.text).toContain("Gate:");
    // Second concurrent demo run is blocked by the anonymous concurrency limit only while one is active.
    expect(await api.req("GET", `/runs/${id}`).then((r) => r.status)).toBe(404);
  });

  it("dashboard pages render for a signed-in user", async () => {
    for (const p of ["/app", "/app/new-run", "/app/runs", "/app/compare", "/app/api-keys", "/app/settings"]) {
      const r = await userA.browser.get(p);
      expect(r.status, p).toBe(200);
      expect(r.headers.get("cache-control")).toBe("no-store");
    }
  });

  it("creating a run from the dashboard form works and labels are stored", async () => {
    const form = await userA.browser.get("/app/new-run");
    const r = await userA.browser.post("/app/new-run", { _csrf: userA.browser.csrf(form.text), scenario_id: "wrong-variant", variant: "control", purchase_authorized: "1", agent_name: "dash-agent", seed: "77" });
    expect(r.status).toBe(303);
    const id = /run_[0-9a-z]{20}/.exec(r.location ?? "")?.[0] as string;
    const view = (await api.req("GET", `/runs/${id}`)).json;
    expect(view.labels.agent_name).toBe("dash-agent");
    expect(view.environment.seed).toBe(77);
    await cleanup(api, id);
  });

  it("account export and deletion remove the user's data", async () => {
    const u = await newUser(s);
    const a = new Api(s.controlUrl, u.key);
    const run = await create(a);
    const exp = await u.browser.get("/app/settings/export.json");
    expect(JSON.parse(exp.text).runs[0].id).toBe(run.run_id);
    const settings = await u.browser.get("/app/settings");
    const del = await u.browser.post("/app/settings/delete", { _csrf: u.browser.csrf(settings.text), confirm: u.email });
    expect(del.text).toContain("Your account has been deleted");
    expect((s.db.raw.prepare("SELECT COUNT(*) AS n FROM runs WHERE id = ?").get(run.run_id) as { n: number }).n).toBe(0);
    expect((s.db.raw.prepare("SELECT COUNT(*) AS n FROM run_events WHERE run_id = ?").get(run.run_id) as { n: number }).n).toBe(0);
    expect((await a.req("GET", "/runs")).status).toBe(401);
  });

  it("public marketing routes, robots and sitemap respond", async () => {
    const b = new Browser(s.controlUrl);
    for (const p of ["/", "/how-it-works", "/worlds", "/worlds/shopping", "/demo", "/sample-report", "/methodology", "/pricing", "/security", "/privacy", "/terms", "/docs", "/docs/quickstart", "/docs/api", "/docs/integrations", "/changelog"]) {
      const r = await b.get(p);
      expect(r.status, p).toBe(200);
    }
    const sample = await b.get("/sample-report");
    expect(sample.text).toContain("Illustrative sample");
    expect(sample.text).toContain("FAIL");
    expect((await b.get("/robots.txt")).text).toContain("Disallow: /app");
    expect((await b.get("/sitemap.xml")).text).not.toContain("/app");
  });
});
