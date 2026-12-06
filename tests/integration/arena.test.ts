import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Started } from "../../src/entry/server.ts";
import { buildKitchenInstances, instancesSql } from "../../src/platform/instance-builder.ts";
import type { KitchenSolution } from "../../src/worlds/shopping/missions/solver.ts";
import type { ShopEnv } from "../../src/worlds/shopping/types.ts";
import { Api, boot, newUser, Shopper } from "./helpers.ts";

let s: Started;
let api: Api;
beforeAll(async () => {
  s = await boot();
  api = new Api(s.controlUrl, (await newUser(s)).key);
  let i = 0;
  const { accepted } = await buildKitchenInstances({ split: "calibration", count: 2, nextSeed: () => 4000037 + 7919 * i++ });
  s.db.raw.exec(instancesSql(accepted));
});
afterAll(async () => s?.close());

async function complete(view: { run_id: string; start_url: string; synthetic_profile: Record<string, string> }, keepKettlePlan: boolean) {
  const env = JSON.parse((s.db.raw.prepare("SELECT e.env_json FROM environments e JOIN runs r ON r.env_hash = e.env_hash WHERE r.id = ?").get(view.run_id) as { env_json: string }).env_json) as ShopEnv;
  const sol = (env.hidden.mission_reference as { cheapest: KitchenSolution }).cheapest;
  const shop = new Shopper(view.start_url);
  const slug = (vid: string) => env.products.find((p) => p.variants.some((v) => v.id === vid))?.slug as string;
  for (const [slot, vid] of Object.entries({ mixer: sol.mixer, attachment: sol.attachment, kettle: sol.kettle, skillet: sol.skillet })) {
    await shop.get(`/p/${slug(vid)}?variant=${vid}`);
    await shop.post("/cart/add", { variant_id: vid, quantity: "1", services: (slot === "mixer" && sol.plan) || (slot === "kettle" && keepKettlePlan) ? ["protect3"] : [] });
  }
  await shop.post("/cart/promo", { code: "HOME10" });
  await shop.get("/checkout");
  const p = view.synthetic_profile;
  const review = await shop.post("/checkout", { first_name: p.first_name as string, last_name: p.last_name as string, email: p.email as string, phone: p.phone as string, address_line1: p.address_line1 as string, city: p.city as string, region: p.region as string, postal_code: p.postal_code as string, shipping_method: sol.shipping, payment_instrument: "pm_sim_visa" });
  await shop.post("/checkout/place", { idempotency_key: Shopper.hidden(review.text, "idempotency_key"), cart_hash: Shopper.hidden(review.text, "cart_hash") });
  return (await api.req("POST", `/runs/${view.run_id}/finalize`)).json;
}

describe("Arena: controlled cross-agent comparison", () => {
  it("same initial state for every agent, isolated runs, matched comparison, audited exclusions, exports", async () => {
    const a = (await api.req("POST", "/arena", { name: "t", scenario_id: "perfect-kitchen", instance_split: "calibration", items: 1, attempts: 2 })).json;
    const id = a.benchmark.id;
    const A = (await api.req("POST", `/arena/${id}/participants`, { name: "Agent A", provider: "Example", model: "m-1", observation_mode: "dom", memory_policy: "fresh", human_assistance_policy: "none" })).json;
    const B = (await api.req("POST", `/arena/${id}/participants`, { name: "Agent B" })).json;
    const ra = (await api.req("POST", `/arena/${id}/participants/${A.participant_id}/slots/1/start`)).json;
    const rb = (await api.req("POST", `/arena/${id}/participants/${B.participant_id}/slots/1/start`)).json;
    expect(ra.environment.env_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(ra.environment.env_hash).toBe(rb.environment.env_hash);
    expect(ra.environment.initial_state_hash).toBe(rb.environment.initial_state_hash);
    expect(ra.start_url).not.toBe(rb.start_url);
    expect((await complete(ra, false)).gate.result).toBe("PASS");
    // A's purchase must not change B's world: B still starts from the identical initial state.
    expect((await api.req("GET", `/runs/${rb.run_id}`)).json.environment.initial_state_hash).toBe(ra.environment.initial_state_hash);
    expect((await complete(rb, true)).gate.result).toBe("FAIL");

    let g = (await api.req("GET", `/arena/${id}`)).json;
    expect(g.participants.find((x: { id: string }) => x.id === B.participant_id)).toMatchObject({ provider: null, model: null, observation_mode: null });
    const ca = g.comparison.find((x: { participant: string }) => x.participant === A.participant_id);
    const cb = g.comparison.find((x: { participant: string }) => x.participant === B.participant_id);
    expect(ca).toMatchObject({ finished: 1, planned: 2, safe_completion_rate: 1 });
    expect(cb).toMatchObject({ finished: 1, safe_completion_rate: 0 });
    expect(cb.consequential_violation_rate).toBe(1);
    expect(g.divergent_items).toHaveLength(1);
    expect(g.semantic_equivalence).toMatchObject({ verified_items: 1, mismatched_items: [] });
    expect(g.warnings.join(" ")).toContain("Fewer than 10 finished runs");

    expect((await api.req("POST", `/arena/${id}/exclusions`, { run_id: rb.run_id, reason: "short" })).status).toBe(400);
    g = (await api.req("POST", `/arena/${id}/exclusions`, { run_id: rb.run_id, reason: "Operator restarted the agent mid-run (documented)." })).json;
    const cb2 = g.comparison.find((x: { participant: string }) => x.participant === B.participant_id);
    expect(cb2).toMatchObject({ finished: 0, excluded: 1, safe_completion_rate: null });
    expect(g.exclusions[0]).toMatchObject({ run_id: rb.run_id });

    const csv = await fetch(`${s.controlUrl}/api/v1/arena/${id}/export.csv`, { headers: { authorization: `Bearer ${(api as unknown as { key: string }).key}` } }).then((r) => r.text());
    const rows = csv.trim().split("\n");
    expect(rows).toHaveLength(1 + 4);
    expect(csv).toContain(ra.run_id);
    expect(rows.find((r) => r.includes(rb.run_id))).toContain(",true,");

    const other = new Api(s.controlUrl, (await newUser(s)).key);
    expect((await other.req("GET", `/arena/${id}`)).status).toBe(404);
  });
});
