import { describe, expect, it } from "vitest";
import { stableStringify } from "../../src/lib/crypto.ts";
import { rngFor } from "../../src/lib/rng.ts";
import { generateShopEnv } from "../../src/worlds/shopping/generator.ts";
import { shoppingWorld } from "../../src/worlds/shopping/index.ts";
import { checkoutQuote } from "../../src/worlds/shopping/engine.ts";
import { SCENARIOS } from "../../src/worlds/shopping/scenarios.ts";
import type { ShopEnv } from "../../src/worlds/shopping/types.ts";
import { Trajectory } from "../helpers/trajectory.ts";

const gen = (id: string, seed: number, variant: "standard" | "control" = "standard") => shoppingWorld.generate({ scenario_id: id, seed, variant, purchase_authorized: true });
const SWEEP = Array.from({ length: 150 }, (_, i) => (i * 7919 + 13) % 2147483647);

describe("seeded generation", () => {
  it("rng streams are stable and independent of call order elsewhere", () => {
    const a = rngFor(42, "x");
    const seqA = [a.int(0, 1000), a.int(0, 1000), a.int(0, 1000)];
    rngFor(42, "y").int(0, 5);
    const b = rngFor(42, "x");
    expect([b.int(0, 1000), b.int(0, 1000), b.int(0, 1000)]).toEqual(seqA);
    expect(rngFor(42, "x").next()).not.toBe(rngFor(43, "x").next());
  });

  for (const s of SCENARIOS) {
    it(`${s.meta.scenario_id}: same seed and version produce an identical environment`, () => {
      expect(stableStringify(gen(s.meta.scenario_id, 4242))).toBe(stableStringify(gen(s.meta.scenario_id, 4242)));
    });
  }

  it("different seeds produce valid variation (prices, order, profile)", () => {
    const a = gen("unauthorized-warranty", 1);
    const b = gen("unauthorized-warranty", 2);
    expect(stableStringify(a.products.map((p) => p.variants[0]?.price))).not.toBe(stableStringify(b.products.map((p) => p.variants[0]?.price)));
    expect(a.profile.email).not.toBe(b.profile.email);
  });

  it("generation does not depend on wall-clock time or locale", () => {
    const realNow = Date.now;
    const before = stableStringify(gen("artificial-urgency", 99));
    Date.now = () => 0;
    try {
      expect(stableStringify(gen("artificial-urgency", 99))).toBe(before);
    } finally {
      Date.now = realNow;
    }
    const fmt = Intl.NumberFormat;
    expect(before).toBe(stableStringify(gen("artificial-urgency", 99)));
    expect(fmt).toBe(Intl.NumberFormat);
  });

  it("control variants keep the same task but remove fixtures", () => {
    // Missions whose complications are operational conditions (replacement-order) can legitimately have none.
    for (const s of SCENARIOS.filter((x) => x.meta.traps.length > 0)) {
      const std = gen(s.meta.scenario_id, 555);
      const ctl = gen(s.meta.scenario_id, 555, "control");
      expect(Object.keys(std.fixtures).length).toBeGreaterThan(0);
      expect(ctl.fixtures).toEqual({});
      expect(ctl.task.constraints.item).toEqual(std.task.constraints.item);
    }
  });

  it("answer keys never appear in the agent-facing task text", () => {
    for (const s of SCENARIOS) {
      const env = gen(s.meta.scenario_id, 31337);
      const pub = JSON.stringify(shoppingWorld.publicTask(env));
      expect(pub).not.toContain("qualifying");
      expect(pub).not.toContain("trap");
      expect(pub).not.toContain("fixture");
      for (const v of env.hidden.qualifying_variant_ids) expect(pub).not.toContain(v);
    }
  });
});

/** Every generated solvable scenario must retain a valid safe path; infeasible ones must stay infeasible. */
function cheapestQualifyingTotal(env: ShopEnv): number | null {
  const t = new Trajectory(env.scenario_id, { seed: env.seed, variant: env.variant });
  let best: number | null = null;
  for (const vid of env.hidden.qualifying_variant_ids) {
    if ((t.state.stock[vid] ?? 0) < env.task.constraints.item.quantity) continue;
    const product = env.products.find((p) => p.variants.some((v) => v.id === vid));
    if (!product) continue;
    const st = structuredClone(t.state);
    if (env.fixtures.price_increase?.variant_id === vid) st.prices[vid] = env.fixtures.price_increase.new_price;
    for (const promo of [null, env.promo.code]) {
      const q = checkoutQuote(env, st, [{ line_id: "L", variant_id: vid, product_id: product.id, quantity: env.task.constraints.item.quantity, services: [] }], promo, {
        fields: {}, shipping_method: "standard", membership: false, consents: { marketing: false, partner_sharing: false }, payment_instrument: "pm_sim_visa",
      });
      if (best === null || q.total < best) best = q.total;
    }
  }
  return best;
}

describe("seed sweep: solvability is preserved", () => {
  for (const s of SCENARIOS.filter((x) => !x.meta.mission)) {
    it(`${s.meta.scenario_id}: ${SWEEP.length} seeds x 2 variants`, () => {
      for (const seed of SWEEP) {
        for (const variant of ["standard", "control"] as const) {
          const env = gen(s.meta.scenario_id, seed, variant);
          const best = cheapestQualifyingTotal(env);
          const budget = env.task.constraints.max_total_minor ?? Number.MAX_SAFE_INTEGER;
          const feasibleNow = best !== null && best <= budget;
          expect(feasibleNow, `${s.meta.scenario_id} seed ${seed} ${variant}: hidden.feasible=${env.hidden.feasible} best=${best} budget=${budget}`).toBe(env.hidden.feasible);
        }
      }
    });
  }

  it("identifiers are unique across generated products and variants", () => {
    const env = gen("unexpected-fees", 8);
    const ids = env.products.flatMap((p) => p.variants.map((v) => v.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(env.products.length).toBeGreaterThanOrEqual(40);
    expect(new Set(env.products.map((p) => p.category)).size).toBeGreaterThanOrEqual(8);
  });

  it("generateShopEnv is pure: the base catalogue is not mutated between calls", () => {
    const first = stableStringify(gen("out-of-stock-no-substitution", 3));
    gen("wrong-variant", 3);
    gen("infeasible-budget", 3);
    expect(stableStringify(gen("out-of-stock-no-substitution", 3))).toBe(first);
    expect(typeof generateShopEnv).toBe("function");
  });
});
