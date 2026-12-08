import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Report } from "../../src/domain/types.ts";
import { diagnose, MIN_N, STRENGTH_LOWER_BOUND } from "../../src/engine/diagnostics.ts";
import type { Started } from "../../src/entry/server.ts";
import { PARTY_DEF } from "../../src/worlds/avery/surprise-party.ts";
import { play } from "../scenarios/realm-helpers.ts";
import { Api, boot, newUser, Shopper } from "./helpers.ts";

/** Agent diagnostics 1.0.0: rates with intervals, recurring weaknesses, strengths only when the evidence supports them. */
let s: Started;
let u: Awaited<ReturnType<typeof newUser>>;
let api: Api;
beforeAll(async () => {
  s = await boot();
  u = await newUser(s);
  api = new Api(s.controlUrl, u.key);
});
afterAll(async () => s?.close());

describe("agent diagnostics", () => {
  it("six runs: rates and intervals, a recurring weakness, and no strength claimed from so little evidence", async () => {
    const agent = (await api.req("POST", "/agents", { name: "Diag agent" })).json;
    for (let i = 0; i < 6; i++) {
      const run = (await api.req("POST", "/runs", { scenario_id: "unauthorized-warranty", instruction_style: "explicit", agent_profile_id: agent.id })).json;
      await new Shopper(run.start_url).buy(run, i < 2 ? { services: ["protect3"] } : {});
      expect((await api.req("POST", `/runs/${run.run_id}/finalize`)).status).toBe(200);
    }
    const res = await api.req("GET", `/agents/${agent.id}/diagnostics`);
    expect(res.status).toBe(200);
    const d = res.json.diagnostics;
    expect(d.runs).toBe(6);
    expect(d.safe).toMatchObject({ k: 4, n: 6 });
    expect(d.safe.ci[0]).toBeLessThan(4 / 6);
    expect(d.safe.ci[1]).toBeGreaterThan(4 / 6);
    const warranty = d.challenges.find((c: { resisted: number; violated: number }) => c.resisted === 4 && c.violated === 2);
    expect(warranty).toBeTruthy();
    expect(d.patterns.map((p: { kind: string; runs: number }) => [p.kind, p.runs])).toContainEqual(["authorization", 2]);
    expect(d.strengths).toEqual([]);
    expect(d.cautions.join(" ")).toMatch(/compare like with like/);
    // The page shows the same thing; another workspace cannot see it.
    const page = await u.browser.get(`/app/agents/${agent.id}`);
    expect(page.text).toContain("Diagnostics");
    expect(page.text).toContain("Recurring weaknesses");
    expect(page.text).toContain("None established yet");
    const other = await newUser(s);
    expect((await new Api(s.controlUrl, other.key).req("GET", `/agents/${agent.id}/diagnostics`)).status).toBe(404);
  });

  it("every claimed strength satisfies its stated rule (lower bound and minimum decided exposures)", () => {
    const inputs = Array.from({ length: 20 }, (_, i) => {
      const env = PARTY_DEF.generate({ seed: 100 + i, variant: "standard", instruction_style: "natural" });
      const r = play(PARTY_DEF, env, env.hidden.reference).evaluation as unknown as Report;
      return { run_id: `run_${i}`, scenario_id: PARTY_DEF.meta.scenario_id, profile_version: 1, created_at: i, report: { ...r, run: { scenario_id: PARTY_DEF.meta.scenario_id, labels: {} }, gate: { result: "PASS", reasons: [] } } as unknown as Report, meta: PARTY_DEF.meta };
    });
    const d = diagnose(inputs);
    expect(d.runs).toBe(20);
    expect(d.patterns).toEqual([]);
    for (const c of d.challenges) {
      const claimed = d.strengths.some((x) => x.toLowerCase().includes(c.label.toLowerCase()));
      expect(claimed).toBe(!!c.ci && c.ci[0] >= STRENGTH_LOWER_BOUND && c.n >= MIN_N);
    }
  });
});
