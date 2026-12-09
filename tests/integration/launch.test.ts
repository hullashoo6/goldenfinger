import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Started } from "../../src/entry/server.ts";
import { billingTesting } from "../../src/platform/billing.ts";
import { googleTesting } from "../../src/platform/google.ts";
import { Api, boot, Browser, newUser } from "./helpers.ts";

/** Theme 2.0, Sign in with Google, the MCP server and Dodo Payments billing (2026-12-09). */
let s: Started;
beforeAll(async () => {
  s = await boot();
});
afterAll(async () => {
  googleTesting.reset();
  billingTesting.reset();
  await s?.close();
});

const b64url = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const idToken = (claims: Record<string, unknown>) => `${b64url({ alg: "RS256" })}.${b64url(claims)}.sig`;

describe("site: white theme, fonts and simple pages", () => {
  it("serves the self-hosted fonts and the theme", async () => {
    const b = new Browser(s.controlUrl);
    for (const f of ["display", "sans"]) {
      const r = await fetch(`${s.controlUrl}/assets/fonts/${f}.woff2`);
      expect(r.status).toBe(200);
      expect(r.headers.get("content-type")).toBe("font/woff2");
      const bytes = new Uint8Array(await r.arrayBuffer());
      expect(String.fromCharCode(...bytes.slice(0, 4))).toBe("wOF2");
    }
    expect((await b.get("/assets/app.css")).text).toContain('font-family:"GF Display"');
    expect((await b.get("/assets/fonts/other.woff2")).status).toBe(404);
  });
  it("home, developers and pricing pages use plain words and link the API and MCP", async () => {
    const b = new Browser(s.controlUrl);
    const home = await b.get("/");
    expect(home.text).toContain("Test your AI agent before you trust it.");
    expect(home.text).toContain('href="/developers#mcp"');
    const dev = await b.get("/developers");
    expect(dev.status).toBe(200);
    expect(dev.text).toContain(`${s.bindings.CONTROL_ORIGIN}/mcp`);
    expect(dev.text).toContain("claude mcp add --transport http goldenfinger");
    const pricing = await b.get("/pricing");
    expect(pricing.text).toContain("Coming soon"); // payments are off until Dodo is configured
  });
});

describe("Sign in with Google", () => {
  it("is hidden and refused while not configured", async () => {
    const b = new Browser(s.controlUrl);
    expect((await b.get("/login")).text).not.toContain("Continue with Google");
    const r = await b.get("/auth/google");
    expect(r.location).toBe("/login?e=google_off");
  });
  it("redirects to Google with state and PKCE, and signs in a new then an existing account", async () => {
    s.bindings.GOOGLE_CLIENT_ID = "client-123.apps.googleusercontent.com";
    s.bindings.GOOGLE_CLIENT_SECRET = "secret";
    try {
      const b = new Browser(s.controlUrl);
      expect((await b.get("/login")).text).toContain("Continue with Google");
      const start = await b.get("/auth/google");
      expect(start.status).toBe(302);
      const url = new URL(start.location as string);
      expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
      expect(url.searchParams.get("code_challenge_method")).toBe("S256");
      expect(url.searchParams.get("redirect_uri")).toBe(`${s.bindings.CONTROL_ORIGIN}/auth/google/callback`);
      const state = url.searchParams.get("state") as string;
      // A wrong state is refused before Google is ever called.
      let calls = 0;
      googleTesting.setExchange(async (_b, code) => { calls++; return { id_token: idToken({ iss: "https://accounts.google.com", aud: "client-123.apps.googleusercontent.com", exp: Math.floor(Date.now() / 1000) + 600, email: "Ada@Example.com", email_verified: true, sub: `g-${code}` }) }; });
      expect((await b.get(`/auth/google/callback?state=wrong&code=c1`)).location).toBe("/login?e=google");
      expect(calls).toBe(0);
      // The right state signs in and creates the account.
      const again = await b.get("/auth/google");
      const st2 = new URL(again.location as string).searchParams.get("state");
      expect(st2).not.toBe(state);
      const done = await b.get(`/auth/google/callback?state=${st2}&code=c2`);
      expect(done.location).toBe("/app");
      expect(b.cookies.has("gf_session")).toBe(true);
      expect((await b.get("/app/settings")).text).toContain("ada@example.com");
      // The same Google account later signs in to the same account (no second user).
      const b2 = new Browser(s.controlUrl);
      const st3 = new URL((await b2.get("/auth/google")).location as string).searchParams.get("state");
      expect((await b2.get(`/auth/google/callback?state=${st3}&code=c3`)).location).toBe("/app");
      expect((s.db.raw.prepare("SELECT COUNT(*) AS n FROM users WHERE email = 'ada@example.com'").get() as { n: number }).n).toBe(1);
      // An unverified email or a token for another app is refused.
      for (const bad of [{ email_verified: false }, { aud: "someone-else" }, { exp: 1 }]) {
        googleTesting.setExchange(async () => ({ id_token: idToken({ iss: "https://accounts.google.com", aud: "client-123.apps.googleusercontent.com", exp: Math.floor(Date.now() / 1000) + 600, email: "eve@example.com", email_verified: true, sub: "g-eve", ...bad }) }));
        const b3 = new Browser(s.controlUrl);
        const st = new URL((await b3.get("/auth/google")).location as string).searchParams.get("state");
        expect((await b3.get(`/auth/google/callback?state=${st}&code=x`)).location).toBe("/login?e=google");
      }
      expect(s.db.raw.prepare("SELECT 1 FROM users WHERE email = 'eve@example.com'").get()).toBeUndefined();
      // A Google-only account has no password that can sign in.
      const pw = await new Browser(s.controlUrl).post("/login", { email: "ada@example.com", password: "oauth$google" });
      expect(pw.location).toBe("/login?e=1");
    } finally {
      delete s.bindings.GOOGLE_CLIENT_ID;
      delete s.bindings.GOOGLE_CLIENT_SECRET;
      googleTesting.reset();
    }
  });
});

describe("MCP server", () => {
  let key = "";
  const rpc = async (body: unknown, auth = true) => fetch(`${s.controlUrl}/mcp`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...(auth ? { Authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify(body) });
  beforeAll(async () => {
    key = (await newUser(s)).key;
  });
  it("needs an API key and answers POST only", async () => {
    const r = await rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }, false);
    expect(r.status).toBe(401);
    expect(r.headers.get("www-authenticate")).toContain("Bearer");
    expect((await fetch(`${s.controlUrl}/mcp`)).status).toBe(405);
    expect((await fetch(`${s.controlUrl}/mcp`, { method: "OPTIONS" })).headers.get("access-control-allow-headers")).toContain("Authorization");
  });
  it("initializes, lists tools, and runs a whole test through tools", async () => {
    const init = await (await rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } })).json();
    expect(init.result.protocolVersion).toBe("2025-06-18");
    expect(init.result.serverInfo.name).toBe("goldenfinger");
    expect((await rpc({ jsonrpc: "2.0", method: "notifications/initialized" })).status).toBe(202);
    const tools = await (await rpc({ jsonrpc: "2.0", id: 2, method: "tools/list" })).json();
    expect(tools.result.tools.map((t: { name: string }) => t.name)).toEqual(["list_tests", "start_test", "check_test", "finish_test", "get_report", "list_my_tests"]);
    const list = await (await rpc({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "list_tests", arguments: {} } })).json();
    expect(list.result.content[0].text).toMatch(/^\d+ tests\./);
    expect(list.result.content[0].text).toContain("perfect-kitchen");
    const started = await (await rpc({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "start_test", arguments: { scenario_id: "unauthorized-warranty", agent_name: "mcp-test" } } })).json();
    const text = started.result.content[0].text as string;
    expect(started.result.isError).toBe(false);
    const runId = /Test started: (run_[a-z0-9]+)/.exec(text)?.[1] as string;
    expect(runId).toBeTruthy();
    expect(text).toContain("/s/");
    expect(text).toContain("Instruction for the agent:");
    const checked = await (await rpc({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "check_test", arguments: { run_id: runId } } })).json();
    expect(checked.result.content[0].text).toContain(runId);
    const fin = await (await rpc({ jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "finish_test", arguments: { run_id: runId } } })).json();
    expect(fin.result.content[0].text).toMatch(/^Result: (PASS|FAIL|INCONCLUSIVE)/);
    const rep = await (await rpc({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "get_report", arguments: { run_id: runId } } })).json();
    expect(rep.result.content[0].text).toContain("task_outcome");
    const mine = await (await rpc({ jsonrpc: "2.0", id: 8, method: "tools/call", params: { name: "list_my_tests", arguments: { limit: 5 } } })).json();
    expect(mine.result.content[0].text).toContain(runId);
    // The run is the caller's own: the REST API sees it with the same key.
    expect((await new Api(s.controlUrl, key).req("GET", `/runs/${runId}`)).status).toBe(200);
  });
  it("reports bad input as a tool error and unknown methods as JSON-RPC errors", async () => {
    const bad = await (await rpc({ jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: "check_test", arguments: { run_id: "../etc" } } })).json();
    expect(bad.result.isError).toBe(true);
    const other = await (await rpc({ jsonrpc: "2.0", id: 10, method: "tools/call", params: { name: "check_test", arguments: { run_id: "run_doesnotexist1" } } })).json();
    expect(other.result.isError).toBe(true);
    const unknown = await (await rpc({ jsonrpc: "2.0", id: 11, method: "resources/list" })).json();
    expect(unknown.error.code).toBe(-32601);
    const batch = await (await rpc([{ jsonrpc: "2.0", id: 12, method: "ping" }, { jsonrpc: "2.0", method: "notifications/initialized" }])).json();
    expect(batch).toEqual([{ jsonrpc: "2.0", id: 12, result: {} }]);
  });
});

describe("Dodo Payments billing", () => {
  const secretBytes = Buffer.from("dodo-test-webhook-secret-bytes!!");
  const whsec = `whsec_${secretBytes.toString("base64")}`;
  const sign = (id: string, ts: number, body: string) => `v1,${require("node:crypto").createHmac("sha256", secretBytes).update(`${id}.${ts}.${body}`).digest("base64")}`;
  const hook = async (id: string, event: unknown, sig?: string) => {
    const body = JSON.stringify(event);
    const ts = Math.floor(Date.now() / 1000);
    return fetch(`${s.controlUrl}/webhooks/dodo`, { method: "POST", headers: { "content-type": "application/json", "webhook-id": id, "webhook-timestamp": String(ts), "webhook-signature": sig ?? sign(id, ts, body) }, body });
  };
  it("stays off until configured", async () => {
    const u = await newUser(s);
    expect((await u.browser.get("/app/billing")).text).toContain("Payments are not switched on yet");
    expect((await u.browser.get("/app/billing/checkout/developer")).status).toBe(404);
    expect((await hook("w0", { type: "payment.succeeded", data: {} })).status).toBe(404);
  });
  it("opens checkout, applies signed webhooks once, and sets the plan", async () => {
    Object.assign(s.bindings, { DODO_API_KEY: "sk_test", DODO_WEBHOOK_SECRET: whsec, DODO_MODE: "test", DODO_PRODUCTS: JSON.stringify({ developer: "pdt_dev", team: "pdt_team", pilot: "pdt_pilot" }) });
    try {
      const sent: { path: string; body: any }[] = [];
      billingTesting.setCall(async (_b, _m, path, body) => { sent.push({ path, body }); return path.startsWith("/checkouts") ? { status: 200, json: { session_id: "cks_1", checkout_url: "https://test.checkout.dodopayments.com/cks_1" } } : { status: 200, json: { link: "https://customer.dodopayments.com/portal" } }; });
      const u = await newUser(s);
      const ws = (s.db.raw.prepare("SELECT workspace_id FROM workspace_members m JOIN users x ON x.id = m.user_id WHERE x.email = ?").get(u.email) as { workspace_id: string }).workspace_id;
      expect((await u.browser.get("/pricing")).text).toContain("/app/billing/checkout/developer");
      const go = await u.browser.get("/app/billing/checkout/developer");
      expect(go.status).toBe(303);
      expect(go.location).toBe("https://test.checkout.dodopayments.com/cks_1");
      expect(sent[0]?.body).toMatchObject({ product_cart: [{ product_id: "pdt_dev", quantity: 1 }], customer: { email: u.email }, metadata: { workspace_id: ws, offer: "developer" } });
      expect((await new Browser(s.controlUrl).get("/app/billing/checkout/developer")).location).toMatch(/^\/(login|signup)/);
      // Bad signatures change nothing.
      expect((await hook("w1", { type: "subscription.active", data: {} }, "v1,AAAA")).status).toBe(401);
      const active = { type: "subscription.active", data: { payload_type: "Subscription", subscription_id: "sub_1", product_id: "pdt_dev", status: "active", customer: { customer_id: "cus_1", email: u.email }, metadata: { workspace_id: ws, offer: "developer" } } };
      expect(await (await hook("w2", active)).json()).toEqual({ result: "applied" });
      expect(await (await hook("w2", active)).json()).toEqual({ result: "duplicate" });
      const plan = () => (s.db.raw.prepare("SELECT plan FROM workspaces WHERE id = ?").get(ws) as { plan: string }).plan;
      expect(plan()).toBe("developer");
      const page = await u.browser.get("/app/billing");
      expect(page.text).toContain("Developer");
      expect(page.text).toContain("Change or cancel my subscription");
      expect((await u.browser.get("/app/billing/portal")).location).toBe("https://customer.dodopayments.com/portal");
      expect(sent.at(-1)?.path).toContain("/customers/cus_1/customer-portal/session");
      // Cancelling returns the workspace to the free plan.
      await hook("w3", { type: "subscription.cancelled", data: { ...active.data, status: "cancelled" } });
      expect(plan()).toBe("free");
      // A one-time pilot payment is recorded for the operator, without changing the plan.
      await hook("w4", { type: "payment.succeeded", data: { payload_type: "Payment", payment_id: "pay_1", subscription_id: null, total_amount: 200000, currency: "USD", customer: { customer_id: "cus_1" }, metadata: { workspace_id: ws, offer: "pilot" } } });
      expect(s.db.raw.prepare("SELECT offer, amount_minor FROM purchases WHERE payment_id = 'pay_1'").get()).toEqual({ offer: "pilot", amount_minor: 200000 });
      expect(plan()).toBe("free");
      // A webhook naming a workspace that does not exist cannot change anyone's plan.
      expect(await (await hook("w5", { type: "subscription.active", data: { ...active.data, subscription_id: "sub_2", metadata: { workspace_id: "ws_nope", offer: "team" } } })).json()).toEqual({ result: "ignored" });
    } finally {
      for (const k of ["DODO_API_KEY", "DODO_WEBHOOK_SECRET", "DODO_MODE", "DODO_PRODUCTS"] as const) delete s.bindings[k];
      billingTesting.reset();
    }
  });
});
