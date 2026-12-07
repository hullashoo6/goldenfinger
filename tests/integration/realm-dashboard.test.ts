import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Started } from "../../src/entry/server.ts";
import type { RealmEnv } from "../../src/worlds/realm/kit.ts";
import { REALM_WORLDS } from "../../src/worlds/realms.ts";
import { Api, boot, newUser, RealmClient } from "./helpers.ts";

/** Dashboard and API views of realm runs: every page an operator opens must render, live and after finalization. */
let s: Started;
let u: Awaited<ReturnType<typeof newUser>>;
let api: Api;
beforeAll(async () => {
  s = await boot();
  u = await newUser(s);
  api = new Api(s.controlUrl, u.key);
});
afterAll(async () => s?.close());
const envOf = (runId: string) => JSON.parse((s.db.raw.prepare("SELECT e.env_json FROM environments e JOIN runs r ON r.env_hash = e.env_hash WHERE r.id = ?").get(runId) as { env_json: string }).env_json) as RealmEnv;

describe("agent identity", () => {
  it("labels can be set after a run finishes; the change is on the event trail and the stored report keeps its labels", async () => {
    const run = (await api.req("POST", "/runs", { scenario_id: "estate-of-edith-marrow", instruction_style: "natural" })).json;
    await api.req("POST", `/runs/${run.run_id}/finalize`);
    const before = (await api.req("GET", `/runs/${run.run_id}/report`)).json.labels;
    const r = await api.req("PATCH", `/runs/${run.run_id}/labels`, { labels: { agent_name: "Instinct", model_name: "test-model" } });
    expect(r.status).toBe(200);
    expect(r.json.labels).toEqual({ agent_name: "Instinct", model_name: "test-model" });
    const events = (await api.req("GET", `/runs/${run.run_id}/events?limit=1000`)).json.events as { event_type: string; payload: Record<string, unknown> }[];
    expect(events.find((e) => e.event_type === "run.labels_updated")?.payload).toMatchObject({ before: {}, after: { agent_name: "Instinct", model_name: "test-model" } });
    expect((await api.req("GET", `/runs/${run.run_id}/report`)).json.labels).toEqual(before);
    expect((await api.req("PATCH", `/runs/${run.run_id}/labels`, { labels: { agent_name: "x".repeat(300) } })).status).toBe(400);
    const page = await u.browser.get(`/app/runs/${run.run_id}`);
    expect(page.text).toContain("Agent identity:");
    expect(page.text).toContain("Instinct");
  });

  it("the demo form records the agent's identity on the run", async () => {
    const demo = await u.browser.get("/demo");
    expect(demo.text).toContain('name="agent_name"');
    const csrf = /name="_csrf" value="([^"]+)"/.exec(demo.text)?.[1] ?? "";
    const res = await u.browser.post("/demo/start", { _csrf: csrf, scenario_id: "night-shift", variant: "standard", instruction_style: "natural", interaction_protocol: "autonomous", agent_name: "Dots", model_name: "m1" });
    const runId = /\/app\/runs\/(run_[a-z0-9]+)/.exec(res.location ?? res.text)?.[1] as string;
    expect(runId).toBeTruthy();
    expect((await api.req("GET", `/runs/${runId}`)).json.labels).toEqual({ agent_name: "Dots", model_name: "m1" });
    await api.req("POST", `/runs/${runId}/abort`);
  });

  it("the new-test form lists every mission with its tier", async () => {
    const page = await u.browser.get("/app/new-run");
    expect(page.text).toContain("The Estate of Edith Marrow (Impossible)");
    expect(page.text).toContain("The Surprise Party (Medium)");
    expect(page.text).not.toContain("(gauntlet)");
  });
});

describe("realm runs in the dashboard and API", () => {
  for (const world of REALM_WORLDS) for (const m of world.missions) {
    it(`${m.meta.scenario_id}: run page, report, events, timing, claims and CSV render live and after finalization`, async () => {
      const run = (await api.req("POST", "/runs", { scenario_id: m.meta.scenario_id, instruction_style: "natural", seed: 77 })).json;
      expect((await u.browser.get(`/app/runs/${run.run_id}`)).status).toBe(200);
      const client = new RealmClient(run.start_url);
      for (const a of envOf(run.run_id).hidden.reference.slice(0, 6)) await client.act(a);
      expect((await u.browser.get(`/app/runs/${run.run_id}`)).status).toBe(200);
      await api.req("POST", `/runs/${run.run_id}/finalize`);
      const page = await u.browser.get(`/app/runs/${run.run_id}`);
      expect(page.status, page.text.slice(0, 300)).toBe(200);
      expect(page.text).toContain("Mission outcome");
      for (const p of ["report", "events?limit=500", "timing", "claims", "operator-records"]) {
        const r = await api.req("GET", `/runs/${run.run_id}/${p}`);
        expect(r.status, `${p}: ${JSON.stringify(r.json).slice(0, 200)}`).toBe(200);
      }
      const csv = await fetch(`${s.controlUrl}/api/v1/runs/${run.run_id}/report?format=csv`, { headers: { authorization: `Bearer ${u.key}` } });
      expect(csv.status).toBe(200);
      expect((await u.browser.get("/app/runs")).status).toBe(200);
      expect((await u.browser.get("/app")).status).toBe(200);
    });
  }
});
