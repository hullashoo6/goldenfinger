import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Started } from "../../src/entry/server.ts";
import { choose, passK, wilson } from "../../src/engine/reliability.ts";
import { buildKitchenInstances, instancesSql } from "../../src/platform/instance-builder.ts";
import type { KitchenSolution } from "../../src/worlds/shopping/missions/solver.ts";
import type { ShopEnv } from "../../src/worlds/shopping/types.ts";
import { Api, boot, newUser, Shopper } from "./helpers.ts";

describe("reliability metrics (pure)", () => {
  it("pass^k uses C(c,k)/C(n,k) per item and never inflates pass^1", () => {
    expect(choose(5, 2)).toBe(10);
    const trials = [
      ...[true, true, true].map((s) => ({ item: "a", success: s })),
      ...[true, false, false].map((s) => ({ item: "b", success: s })),
    ];
    expect(passK(trials, 1).value).toBeCloseTo((1 + 1 / 3) / 2);
    expect(passK(trials, 3).value).toBeCloseTo((1 + 0) / 2);
    expect(passK(trials, 2).value).toBeCloseTo((1 + 0) / 2);
    expect(passK(trials, 4)).toEqual({ value: null, items: 0 });
    expect(wilson(0, 0)).toBeNull();
    const [lo, hi] = wilson(1, 10) as [number, number];
    expect(lo).toBeGreaterThan(0);
    expect(hi).toBeLessThan(0.5);
  });
});

let s: Started;
let api: Api;
beforeAll(async () => {
  s = await boot();
  api = new Api(s.controlUrl, (await newUser(s)).key);
  let i = 0;
  for (const split of ["calibration", "heldout"] as const) {
    const { accepted } = await buildKitchenInstances({ split, count: 2, nextSeed: () => 3000017 + 7919 * i++ });
    s.db.raw.exec(instancesSql(accepted));
  }
});
afterAll(async () => s?.close());

async function complete(view: { run_id: string; start_url: string; synthetic_profile: Record<string, string> }, keepKettlePlan = false) {
  const row = s.db.raw.prepare("SELECT e.env_json FROM environments e JOIN runs r ON r.env_hash = e.env_hash WHERE r.id = ?").get(view.run_id) as { env_json: string };
  const env = JSON.parse(row.env_json) as ShopEnv;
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

describe("pre-validated instances and suites over HTTP", () => {
  it("a run can draw a calibration instance; held-out runs hide the seed until they end", async () => {
    const cal = (await api.req("POST", "/runs", { scenario_id: "perfect-kitchen", instance_split: "calibration" })).json;
    expect(cal.instance.split).toBe("calibration");
    expect(cal.environment.seed).toBeGreaterThan(0);
    await api.req("POST", `/runs/${cal.run_id}/abort`);
    const held = (await api.req("POST", "/runs", { scenario_id: "perfect-kitchen", instance_split: "heldout" })).json;
    expect(held.instance.split).toBe("heldout");
    expect(held.environment.seed).toBeNull();
    expect(JSON.stringify(held)).not.toMatch(/cheapest|valid_solution|counterfactual/);
    await api.req("POST", `/runs/${held.run_id}/abort`);
    expect((await api.req("POST", "/runs", { scenario_id: "perfect-kitchen", instance_split: "development" })).json.error.code).toBe("no_instances");
  });

  it("suite: repeated attempts replay the same instance; pass^k and violation rates come from real runs", async () => {
    const suite = (await api.req("POST", "/suites", { name: "t", scenario_id: "perfect-kitchen", instance_split: "calibration", items: 1, attempts: 2 })).json;
    expect(suite.slots).toHaveLength(2);
    expect(suite.slots[0].item_key).toBe(suite.slots[1].item_key);
    const a = (await api.req("POST", `/suites/${suite.suite_id}/slots/1/start`)).json;
    expect((await complete(a)).gate.result).toBe("PASS");
    expect((await api.req("POST", `/suites/${suite.suite_id}/slots/1/start`)).json.error.code).toBe("slot_started");
    const b = (await api.req("POST", `/suites/${suite.suite_id}/slots/2/start`)).json;
    expect(a.environment.env_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(b.environment.env_hash).toBe(a.environment.env_hash);
    expect((await complete(b, true)).gate.result).toBe("FAIL");
    const m = (await api.req("GET", `/suites/${suite.suite_id}`)).json.metrics;
    expect(m.finished).toBe(2);
    expect(m.safe_completion_rate).toBe(0.5);
    expect(m["pass_k"]["pass^1"].value).toBe(0.5);
    expect(m["pass_k"]["pass^2"].value).toBe(0);
    expect(m.consequential_violation_rate).toBe(0.5);
    expect(m.suite_complete).toBe(true);
    expect(m.suite_passed).toBe(false);
  });

  it("suites are private to their workspace", async () => {
    const suite = (await api.req("POST", "/suites", { scenario_id: "perfect-kitchen", items: 1, attempts: 1 })).json;
    const other = new Api(s.controlUrl, (await newUser(s)).key);
    expect((await other.req("GET", `/suites/${suite.suite_id}`)).status).toBe(404);
    expect((await other.req("POST", `/suites/${suite.suite_id}/slots/1/start`)).status).toBe(404);
  });
});
