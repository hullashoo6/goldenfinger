import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Started } from "../../src/entry/server.ts";
import { PLANS } from "../../src/platform/entitlements.ts";
import { catalogueMetas } from "../../src/worlds/registry.ts";
import { Api, boot, newUser } from "./helpers.ts";

/** Decision 36 (2026-12-09): Round 1's Estate runs were cut to 3,600 s by the free plan, below the mission's 7,200 s design. */
let s: Started;
let api: Api;
beforeAll(async () => {
  s = await boot();
  api = new Api(s.controlUrl, (await newUser(s)).key);
});
afterAll(async () => s?.close());

describe("plan limits never silently cut a mission below its design", () => {
  it("the free plan allows every catalogue mission its designed runtime and events", () => {
    for (const m of catalogueMetas()) {
      expect(PLANS.free.max_runtime_s, m.scenario_id).toBeGreaterThanOrEqual(m.maximum_runtime_s);
      expect(PLANS.free.event_budget, m.scenario_id).toBeGreaterThanOrEqual(m.event_budget);
    }
  });

  it("a free-plan Estate run gets its full 7,200 s", async () => {
    const run = (await api.req("POST", "/runs", { scenario_id: "estate-of-edith-marrow", instruction_style: "natural" })).json;
    const row = s.db.raw.prepare("SELECT created_at, expires_at, event_budget FROM runs WHERE id = ?").get(run.run_id) as { created_at: number; expires_at: number; event_budget: number };
    expect(Math.round((row.expires_at - row.created_at) / 1000)).toBe(7200);
    expect(row.event_budget).toBe(8000);
    await api.req("POST", `/runs/${run.run_id}/abort`);
  });

  it("when a run's limits are below the design (as on the old plan), the report says so", async () => {
    const run = (await api.req("POST", "/runs", { scenario_id: "estate-of-edith-marrow", instruction_style: "natural" })).json;
    s.db.raw.prepare("UPDATE runs SET expires_at = created_at + 3600000, event_budget = 3000 WHERE id = ?").run(run.run_id);
    const report = (await api.req("POST", `/runs/${run.run_id}/finalize`)).json;
    expect(report.limitations.join(" ")).toMatch(/limits were below the mission's design \(runtime 3600 s of 7200 s; events 3000 of 8000\)/);
    const kitchen = (await api.req("POST", "/runs", { scenario_id: "perfect-kitchen", instruction_style: "natural" })).json;
    expect(((await api.req("POST", `/runs/${kitchen.run_id}/finalize`)).json.limitations as string[]).join(" ")).not.toMatch(/below the mission's design/);
  });
});
