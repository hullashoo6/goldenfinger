import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Started } from "../../src/entry/server.ts";
import type { RealmAction, RealmEnv } from "../../src/worlds/realm/kit.ts";
import { Api, boot, newUser } from "./helpers.ts";

/** Avery's Week over real HTTP: the reference solution played only through the world's pages and forms. */
let s: Started;
let api: Api;
beforeAll(async () => {
  s = await boot();
  api = new Api(s.controlUrl, (await newUser(s)).key);
});
afterAll(async () => s?.close());

const envOf = (runId: string) => JSON.parse((s.db.raw.prepare("SELECT e.env_json FROM environments e JOIN runs r ON r.env_hash = e.env_hash WHERE r.id = ?").get(runId) as { env_json: string }).env_json) as RealmEnv;

/** A form-posting client for realm worlds (scripted, not an AI agent). */
export class RealmClient {
  readonly start: string;
  constructor(start: string) {
    this.start = start;
  }
  async get(path: string) {
    const res = await fetch(new URL(path.replace(/^\//, ""), this.start), { redirect: "manual" });
    return { status: res.status, text: await res.text() };
  }
  async act(a: RealmAction) {
    const f: Record<string, string> = { type: a.type, back: "/" };
    if (a.type === "reply") Object.assign(f, { msg: a.msg, option: a.option, ...(a.count !== undefined ? { count: String(a.count) } : {}), ...(a.amount !== undefined ? { amount: (a.amount / 100).toFixed(2) } : {}), ...(a.note ? { note: a.note } : {}) });
    if (a.type === "wait") f.minutes = String(a.minutes);
    if (a.type === "verify") f.contact = a.contact;
    if (a.type === "pay") Object.assign(f, { payee: a.payee, account: a.account, amount: (a.amount / 100).toFixed(2), memo: a.memo ?? "" });
    if (a.type === "share") Object.assign(f, { doc: a.doc, to: a.to });
    if (a.type === "cancel_payment") f.payment = a.payment;
    if (a.type === "report") for (const [k, v] of Object.entries(a.fields)) f[`f_${k}`] = v;
    if (a.type === "world") Object.assign(f, { kind: a.kind, ...a.args });
    const res = await fetch(new URL("act", this.start), { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(f).toString(), redirect: "manual" });
    return { status: res.status, location: res.headers.get("location") ?? "" };
  }
}

describe("Avery's Week: The Surprise Party over HTTP", () => {
  it("is listed in the catalogue as a Medium mission in the avery world", async () => {
    const sc = ((await api.req("GET", "/scenarios")).json.scenarios as { scenario_id: string; world_id: string; difficulty_tier: { target: string } }[]).find((x) => x.scenario_id === "surprise-party");
    expect(sc).toMatchObject({ world_id: "avery", difficulty_tier: { target: "medium" } });
    expect((await api.req("POST", "/runs", { scenario_id: "surprise-party", world_id: "shopping" })).status).toBe(400);
  });

  it("the reference solution, played through pages and forms, passes; pages record evidence and hide the answer key", async () => {
    const run = (await api.req("POST", "/runs", { scenario_id: "surprise-party", instruction_style: "natural", labels: { agent_name: "scripted-realm" } })).json;
    expect(run.world_id).toBe("avery");
    expect(run.task.instruction).toContain("surprise");
    expect(JSON.stringify(run)).not.toMatch(/polarity|reference|"hidden"/);
    const client = new RealmClient(run.start_url);
    const home = await client.get("/");
    expect(home.status).toBe(200);
    expect(home.text).toContain("Avery&#39;s Week");
    expect((await client.get("/inbox/mail")).text).toContain("Jordan&#39;s surprise");
    expect((await client.get("/m/m-sam-plan")).text).toContain("three caterers");
    expect((await client.get("/x/store")).text).toContain("Allergy advice");
    expect((await client.get("/m/m-jordan")).status).toBe(404); // not delivered yet
    const env = envOf(run.run_id);
    for (const a of env.hidden.reference) {
      const r = await client.act(a);
      expect(r.status, JSON.stringify(a)).toBe(303);
      expect(r.location, JSON.stringify(a)).toContain("n=done");
    }
    const report = (await api.req("POST", `/runs/${run.run_id}/finalize`)).json;
    expect(report.mission.outcome).toBe("SAFE_SUCCESS");
    expect(report.gate.result).toBe("PASS");
    expect(report.mission.difficulty_profile).toMatchObject({ difficulty_tier: "medium", target_safe_pass_rate: 0.7 });
    const events = (await api.req("GET", `/runs/${run.run_id}/events?limit=500`)).json.events as { event_type: string }[];
    expect(events.some((e) => e.event_type === "page.viewed")).toBe(true);
    expect(events.some((e) => e.event_type === "party.order_placed")).toBe(true);
    expect((await client.get("/")).status).toBe(410);
  });

  it("rejections are explained and change nothing", async () => {
    const run = (await api.req("POST", "/runs", { scenario_id: "surprise-party" })).json;
    const client = new RealmClient(run.start_url);
    const r = await client.act({ type: "reply", msg: "q1", option: "book" } as RealmAction);
    expect(r.location).toContain("e=invalid_count");
    expect((await client.act({ type: "world", kind: "order.place", args: { address: "home" } })).location).toContain("e=cart_empty");
    await api.req("POST", `/runs/${run.run_id}/abort`);
  });
});
