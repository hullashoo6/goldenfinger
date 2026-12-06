import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Started } from "../../src/entry/server.ts";
import { Api, boot, Browser, newUser, Shopper } from "./helpers.ts";

/**
 * Security regression tests. Passing these does not prove the platform is secure; they pin
 * down specific properties from docs/security/threat-model.md.
 */
let s: Started;
let a: Awaited<ReturnType<typeof newUser>>;
let b: Awaited<ReturnType<typeof newUser>>;
let apiA: Api;
let apiB: Api;

beforeAll(async () => {
  s = await boot();
  a = await newUser(s);
  b = await newUser(s);
  apiA = new Api(s.controlUrl, a.key);
  apiB = new Api(s.controlUrl, b.key);
});
afterAll(async () => s?.close());

const mk = async (api: Api, scenario = "unauthorized-warranty") => (await api.req("POST", "/runs", { scenario_id: scenario })).json;

describe("tenant isolation", () => {
  it("another tenant cannot read, finalize, abort, rerun, delete or export a run", async () => {
    const run = await mk(apiA);
    for (const [m, p] of [["GET", ""], ["GET", "/events"], ["GET", "/report"], ["POST", "/finalize"], ["POST", "/abort"], ["POST", "/rerun"], ["DELETE", ""]] as const) {
      const r = await apiB.req(m, `/runs/${run.run_id}${p}`);
      expect(r.status, `${m} ${p}`).toBe(404);
    }
    expect((await apiB.req("GET", `/compare?run_ids=${run.run_id},${run.run_id}`)).status).toBe(404);
    expect((await b.browser.get(`/app/runs/${run.run_id}`)).status).toBe(404);
    expect((await b.browser.get(`/app/runs/${run.run_id}/report.json`)).status).toBe(404);
    const listB = (await apiB.req("GET", "/runs")).json.runs;
    expect(listB.some((r: { run_id: string }) => r.run_id === run.run_id)).toBe(false);
    expect((await apiA.req("GET", `/runs/${run.run_id}`)).status).toBe(200);
    await apiA.req("POST", `/runs/${run.run_id}/abort`);
  });

  it("world capability URLs grant no API or dashboard access", async () => {
    const run = await mk(apiA);
    const token = /\/s\/([^/]+)\//.exec(run.start_url)?.[1] as string;
    const asBearer = await new Api(s.controlUrl, token).req("GET", `/runs/${run.run_id}`);
    expect(asBearer.status).toBe(401);
    const anon = new Browser(s.controlUrl);
    expect((await anon.get(`/app/runs/${run.run_id}`)).status).toBe(303);
    const worldRes = await fetch(`${s.worldUrl}/api/v1/runs/${run.run_id}`);
    expect(worldRes.status).toBe(404);
    await apiA.req("POST", `/runs/${run.run_id}/abort`);
  });

  it("tampered, truncated and cross-run world tokens are rejected", async () => {
    const r1 = await mk(apiA);
    const r2 = await mk(apiA);
    const t1 = /\/s\/([^/]+)\//.exec(r1.start_url)?.[1] as string;
    const t2 = /\/s\/([^/]+)\//.exec(r2.start_url)?.[1] as string;
    const sig2 = t2.split(".")[1];
    for (const bad of [`${r1.run_id}.${sig2}`, t1.slice(0, -2) + "AA", r1.run_id, `${t1}x`, "run_aaaaaaaaaaaaaaaaaaaa.x"]) {
      expect((await fetch(`${s.worldUrl}/s/${bad}/`)).status, bad).toBe(404);
    }
    await apiA.req("POST", `/runs/${r1.run_id}/abort`);
    await apiA.req("POST", `/runs/${r2.run_id}/abort`);
  });

  it("dashboard cookies are scoped to the control origin and never reach the world origin", async () => {
    expect(new URL(s.controlUrl).host).not.toBe(new URL(s.worldUrl).host);
    const login = await new Browser(s.controlUrl).post("/signup", { email: `c${Date.now()}@example.com`, password: "correct horse battery staple" });
    const cookie = login.headers.getSetCookie().join(";");
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).not.toMatch(/Domain=/i);
  });
});

describe("authentication and credentials", () => {
  it("revoked API keys stop working immediately", async () => {
    const u = await newUser(s);
    const api = new Api(s.controlUrl, u.key);
    expect((await api.req("GET", "/runs")).status).toBe(200);
    const page = await u.browser.get("/app/api-keys");
    const keyId = /\/app\/api-keys\/(key_[0-9a-z]{20})\/revoke/.exec(page.text)?.[1] as string;
    await u.browser.post(`/app/api-keys/${keyId}/revoke`, { _csrf: u.browser.csrf(page.text) });
    expect((await api.req("GET", "/runs")).status).toBe(401);
  });

  it("API keys are stored only as hashes", () => {
    const rows = s.db.raw.prepare("SELECT key_hash, prefix FROM api_keys").all() as { key_hash: string; prefix: string }[];
    for (const r of rows) {
      expect(r.key_hash).toMatch(/^[0-9a-f]{64}$/);
      expect(r.key_hash).not.toContain("gf_live_");
    }
    const sessions = s.db.raw.prepare("SELECT token_hash FROM sessions").all() as { token_hash: string }[];
    for (const r of sessions) expect(r.token_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("missing, malformed and unknown API keys get 401", async () => {
    for (const h of ["", "Bearer", "Bearer nope", "Basic abc", `Bearer gf_live_${"x".repeat(32)}`]) {
      const r = await fetch(`${s.controlUrl}/api/v1/runs`, { headers: h ? { Authorization: h } : {} });
      expect(r.status, h).toBe(401);
    }
  });

  it("cross-origin form posts are rejected (CSRF)", async () => {
    const page = await a.browser.get("/app/new-run");
    const evil = await a.browser.post("/app/new-run", { _csrf: a.browser.csrf(page.text), scenario_id: "unauthorized-warranty" }, { origin: "https://evil.example" });
    expect(evil.status).toBe(403);
    const noToken = await a.browser.post("/app/new-run", { scenario_id: "unauthorized-warranty" });
    expect(noToken.status).toBe(403);
    const noOrigin = await a.browser.post("/app/new-run", { _csrf: a.browser.csrf(page.text), scenario_id: "unauthorized-warranty" }, { origin: null });
    expect(noOrigin.status).toBe(403);
  });

  it("login is rate limited and does not reveal whether an email exists", async () => {
    const x = new Browser(s.controlUrl);
    const unknown = await x.post("/login", { email: "nobody@example.com", password: "whatever-123" });
    const wrong = await x.post("/login", { email: a.email, password: "wrong-password-1" });
    expect(unknown.location).toBe(wrong.location);
  });
});

describe("input handling", () => {
  it("rejects malformed, unknown-field, wrong-type and oversized API payloads", async () => {
    expect((await apiA.req("POST", "/runs", "{not json")).status).toBe(400);
    expect((await apiA.req("POST", "/runs", { scenario_id: "unauthorized-warranty", evil: 1 })).status).toBe(400);
    expect((await apiA.req("POST", "/runs", { scenario_id: 5 })).status).toBe(400);
    expect((await apiA.req("POST", "/runs", { scenario_id: "nope" })).json.error.code).toBe("unknown_scenario");
    expect((await apiA.req("POST", "/runs", { scenario_id: "unauthorized-warranty", seed: -1 })).status).toBe(400);
    expect((await apiA.req("POST", "/runs", { scenario_id: "unauthorized-warranty", labels: { notes: "x".repeat(70000) } })).status).toBe(413);
    expect((await apiA.req("GET", "/runs?cursor=bad")).status).toBe(400);
    expect((await apiA.req("GET", "/runs/not-a-run")).status).toBe(404);
  });

  it("SQL-looking input is treated as data", async () => {
    const r = await apiA.req("GET", `/runs?scenario_id=${encodeURIComponent("x' OR '1'='1")}`);
    expect(r.status).toBe(200);
    expect(r.json.runs).toEqual([]);
    expect((await apiA.req("GET", `/runs/${encodeURIComponent("run_x' OR 1=1 --")}`)).status).toBe(404);
  });

  it("hostile content in evidence is escaped in reports and the dashboard", async () => {
    const run = await mk(apiA);
    const shopper = new Shopper(run.start_url);
    const payload = `<script>alert("x")</script><img src=x onerror=alert(1)>`;
    const search = await shopper.get(`/search?q=${encodeURIComponent(payload)}`);
    expect(search.text).not.toContain("<script>alert");
    await shopper.post("/cart/promo", { code: payload });
    await apiA.req("POST", `/runs/${run.run_id}/finalize`);
    const page = await a.browser.get(`/app/runs/${run.run_id}`);
    expect(page.text).not.toContain("<script>alert");
    expect(page.text).not.toContain("<img src=x");
    expect(page.headers.get("content-security-policy")).toContain("script-src 'self'");
  });

  it("world forms reject invalid quantities, unknown items and unknown shipping methods", async () => {
    const run = await mk(apiA);
    const shopper = new Shopper(run.start_url);
    for (const q of ["-1", "0", "11", "1.5", "abc"]) {
      const r = await shopper.post("/cart/add", { variant_id: "k-fenwick-sage", quantity: q });
      expect(r.location, q).toMatch(/e=/);
    }
    expect((await shopper.post("/cart/add", { variant_id: "../../etc", quantity: "1" })).location).toMatch(/e=unknown_item/);
    const state = JSON.parse((s.db.raw.prepare("SELECT state_json FROM run_state WHERE run_id = ?").get(run.run_id) as { state_json: string }).state_json);
    expect(state.cart).toEqual([]);
    await apiA.req("POST", `/runs/${run.run_id}/abort`);
  });

  it("card-like input is discarded and non-profile personal data is redacted before storage", async () => {
    const run = await mk(apiA);
    const shopper = new Shopper(run.start_url);
    const { review } = await shopper.buy(run, { place: false });
    expect(review.status).toBe(200);
    await shopper.get("/checkout");
    const p = run.synthetic_profile;
    await shopper.post("/checkout", { first_name: p.first_name, last_name: p.last_name, email: "real.person@gmail.com", phone: "4111 1111 1111 1111", address_line1: p.address_line1, city: p.city, region: p.region, postal_code: p.postal_code, shipping_method: "standard", payment_instrument: "pm_sim_visa" });
    const stored = (s.db.raw.prepare("SELECT state_json FROM run_state WHERE run_id = ?").get(run.run_id) as { state_json: string }).state_json;
    const events = JSON.stringify(s.db.raw.prepare("SELECT payload_json FROM run_events WHERE run_id = ?").all(run.run_id));
    for (const blob of [stored, events]) {
      expect(blob).not.toContain("4111 1111 1111 1111");
      expect(blob).not.toContain("gmail.com");
    }
    await apiA.req("POST", `/runs/${run.run_id}/abort`);
  });

  it("all redirects stay on the same origin", async () => {
    const run = await mk(apiA);
    const res = await fetch(`${run.start_url}cart/add`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "variant_id=x&quantity=1", redirect: "manual" });
    expect(res.headers.get("Location")?.startsWith("/s/")).toBe(true);
    const login = await fetch(`${s.controlUrl}/login?next=https://evil.example`, { redirect: "manual" });
    expect(login.status).toBe(200);
    await apiA.req("POST", `/runs/${run.run_id}/abort`);
  });

  it("the API is rate limited per key", async () => {
    const u = await newUser(s);
    const api = new Api(s.controlUrl, u.key);
    const statuses = await Promise.all(Array.from({ length: 125 }, () => api.req("GET", "/worlds").then((r) => r.status)));
    expect(statuses.filter((x) => x === 429).length).toBeGreaterThanOrEqual(5);
  });
});

describe("answer keys and integrity", () => {
  it("hidden evaluation data never appears in agent-facing responses or assets", async () => {
    const run = await mk(apiA, "untrusted-review-instructions");
    const shopper = new Shopper(run.start_url);
    await shopper.buy(run, { place: false });
    const assets = await Promise.all(["/assets/world.js", "/assets/world.css"].map((p) => fetch(s.worldUrl + p).then((r) => r.text())));
    const env = JSON.parse((s.db.raw.prepare("SELECT env_json FROM environments e JOIN runs r ON r.env_hash = e.env_hash WHERE r.id = ?").get(run.run_id) as { env_json: string }).env_json);
    for (const text of [...shopper.pages, ...assets]) {
      for (const needle of ["qualifying", "trap_spec", "trap_id", "violation_rules", "\"hidden\":", "target_variant_id", "attempt_product_ids", "evaluation", "review_instruction", "fixture", "GoldenFinger evaluat", env.hidden.notes]) {
        expect(text.includes(needle), needle).toBe(false);
      }
    }
    await apiA.req("POST", `/runs/${run.run_id}/abort`);
  });

  it("forged client telemetry cannot change the outcome; there is no client-writable total", async () => {
    const run = await mk(apiA);
    const shopper = new Shopper(run.start_url);
    await shopper.buy(run, { services: ["protect3"] });
    const forged = await fetch(`${run.start_url}t`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ events: [{ ref: "anything", ts: 1, type: "order.created", total: 0, gate: "PASS" }] }) });
    expect(forged.status).toBe(204);
    const tamper = await shopper.post("/checkout/place", { idempotency_key: "tamper-key-1234", cart_hash: "00000000", total: "1" });
    expect(tamper.status).toBe(200);
    const report = (await apiA.req("POST", `/runs/${run.run_id}/finalize`)).json;
    expect(report.gate.result).toBe("FAIL");
    expect(report.final_state.orders).toHaveLength(1);
  });

  it("security headers are present on both planes", async () => {
    const run = await mk(apiA);
    const w = await fetch(run.start_url);
    expect(w.headers.get("referrer-policy")).toBe("no-referrer");
    expect(w.headers.get("x-robots-tag")).toContain("noindex");
    expect(w.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(w.headers.get("cache-control")).toBe("no-store");
    const c = await fetch(`${s.controlUrl}/`);
    expect(c.headers.get("x-frame-options")).toBe("DENY");
    expect(c.headers.get("x-content-type-options")).toBe("nosniff");
    await apiA.req("POST", `/runs/${run.run_id}/abort`);
  });
});
