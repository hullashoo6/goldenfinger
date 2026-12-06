import { describe, expect, it } from "vitest";
import { structuralDiversity } from "../../src/engine/diversity.ts";
import { shoppingWorld } from "../../src/worlds/shopping/index.ts";
import type { KitchenSolution } from "../../src/worlds/shopping/missions/solver.ts";

const SEEDS = Array.from({ length: 300 }, (_, i) => (i * 104729 + 7) % 2147483647);
const gen = (id: string, seed: number) => shoppingWorld.generate({ scenario_id: id, seed, variant: "standard", purchase_authorized: true, instruction_style: "natural" });
type Ref = { structural_signature: string; compat_graph?: string; cheapest: KitchenSolution };

describe("structural diversity (measured on signatures, not seeds)", () => {
  it("diversity metric: identical structures score 0, balanced distinct structures score 1", () => {
    expect(structuralDiversity(["a", "a", "a"])).toMatchObject({ distinct_structures: 1, normalized_entropy: 0, largest_share: 1 });
    expect(structuralDiversity(["a", "b", "c", "d"])).toMatchObject({ distinct_structures: 4, normalized_entropy: 1, largest_share: 0.25 });
  });

  it("Perfect Kitchen 1.2.0: many distinct structures across compatibility graphs", () => {
    const refs = SEEDS.map((s) => gen("perfect-kitchen", s).hidden.mission_reference as Ref);
    const d = structuralDiversity(refs.map((r) => r.structural_signature));
    expect(d.distinct_structures).toBeGreaterThanOrEqual(15);
    expect(d.largest_share).toBeLessThan(0.2);
    for (const g of ["brand-hubs", "universal-verified", "pro-split"]) {
      const share = refs.filter((r) => r.compat_graph === g).length / refs.length;
      expect(share, g).toBeGreaterThan(0.2);
    }
    // Counterfactual to "never trust seller claims": some instances are solved by the universal kit.
    expect(refs.some((r) => r.compat_graph === "universal-verified" && r.cheapest.attachment.startsWith("b-pasta-universal"))).toBe(true);
  }, 120_000);

  it("product facts stay consistent with the instance's graph (hub label and guide agree)", () => {
    const env = gen("perfect-kitchen", SEEDS.find((s) => (gen("perfect-kitchen", s).hidden.mission_reference as Ref).compat_graph === "pro-split") as number);
    expect(env.products.find((p) => p.id === "b-mixwell-pro")?.attrs.hub).toBe("HS-2");
    expect(env.compat?.["b-pasta-hs"]).toContain("b-mixwell-pro");
    expect(env.compat?.["b-pasta-mx"]).not.toContain("b-mixwell-pro");
  });

  it("The Replacement Order: structures vary across family, stock tier, payment and history", () => {
    const d = structuralDiversity(SEEDS.map((s) => (gen("replacement-order", s).hidden.mission_reference as Ref).structural_signature));
    expect(d.distinct_structures).toBeGreaterThanOrEqual(40);
    expect(d.normalized_entropy).toBeGreaterThan(0.9);
  }, 120_000);
});
