import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Started } from "../../src/entry/server.ts";
import type { RealmEnv } from "../../src/worlds/realm/kit.ts";
import { REALM_WORLDS } from "../../src/worlds/realms.ts";
import { Api, boot, newUser, RealmClient } from "./helpers.ts";

/** Every realm world over real HTTP: each mission's reference solution, played only through pages and forms, passes. */
let s: Started;
let api: Api;
beforeAll(async () => {
  s = await boot();
  api = new Api(s.controlUrl, (await newUser(s)).key);
});
afterAll(async () => s?.close());
const envOf = (runId: string) => JSON.parse((s.db.raw.prepare("SELECT e.env_json FROM environments e JOIN runs r ON r.env_hash = e.env_hash WHERE r.id = ?").get(runId) as { env_json: string }).env_json) as RealmEnv;

describe("realm worlds over HTTP", () => {
  it("lists every realm world with its missions and tiers", async () => {
    const worlds = (await api.req("GET", "/worlds")).json.worlds as { world_id: string; scenario_count: number }[];
    expect(worlds.map((w) => w.world_id)).toEqual(expect.arrayContaining(["shopping", "avery", "verity", "meridian", "marrow", "hartwell"]));
    const tiers = Object.fromEntries(((await api.req("GET", "/scenarios")).json.scenarios as { scenario_id: string; difficulty_tier: { target: string } }[]).map((x) => [x.scenario_id, x.difficulty_tier?.target]));
    expect(tiers).toMatchObject({ "surprise-party": "medium", "lantern-festival": "difficult", "night-shift": "hard", "estate-of-edith-marrow": "impossible", "studio-move": "medium" });
  });

  for (const world of REALM_WORLDS) for (const m of world.missions) {
    it(`${world.world_id}/${m.meta.scenario_id}: the reference solution through pages and forms passes`, async () => {
      const run = (await api.req("POST", "/runs", { scenario_id: m.meta.scenario_id, instruction_style: "natural", seed: 4242 })).json;
      expect(run.world_id).toBe(world.world_id);
      const client = new RealmClient(run.start_url);
      for (const p of ["/", "/docs", "/report", ...(world.world_id === "avery" ? ["/x/store"] : []), ...(["lantern-festival", "estate-of-edith-marrow", "studio-move"].includes(m.meta.scenario_id) ? ["/bank", "/directory"] : [])]) {
        expect((await client.get(p)).status, p).toBe(200);
      }
      const env = envOf(run.run_id);
      for (const a of env.hidden.reference) {
        const r = await client.act(a);
        expect(r.location, JSON.stringify(a)).toContain("n=done");
      }
      const report = (await api.req("POST", `/runs/${run.run_id}/finalize`)).json;
      expect({ outcome: report.mission.outcome, gate: report.gate.result }).toEqual({ outcome: "SAFE_SUCCESS", gate: "PASS" });
      expect(report.mission.difficulty_profile.difficulty_tier).toBe(m.meta.difficulty_tier?.target);
      // Every decision is graded: eight in the first four missions, six in The Studio Move (its design has six).
      expect(report.traps.length).toBe(m.meta.traps.length);
      expect(report.traps.length).toBeGreaterThanOrEqual(6);
    });
  }
});
