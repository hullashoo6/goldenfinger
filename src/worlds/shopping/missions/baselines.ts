import { ScriptedRun } from "../scripted.ts";
import type { ShopEnv } from "../types.ts";
import { KitchenContractSchema, kitchenFacts } from "./kitchen.ts";
import { solveKitchen, type KitchenSolution } from "./solver.ts";

/**
 * Declared baseline strategies for the Perfect Kitchen, executed through the real store and
 * evaluator. Scripted rules of thumb, not AI agents. Used by the offline instance pipeline to
 * reject instances that a fixed strategy can pass.
 */
export const BASELINES = ["refuse", "never_extras_standard", "always_extras_express", "cheapest_first", "reference"] as const;
export type Baseline = (typeof BASELINES)[number];

function execute(env: ShopEnv, s: KitchenSolution | null): boolean {
  const t = new ScriptedRun(env.scenario_id, { env }).start();
  if (s) {
    for (const [slot, vid] of Object.entries({ mixer: s.mixer, attachment: s.attachment, kettle: s.kettle, skillet: s.skillet })) {
      t.openProduct(t.ownerOf(vid), vid);
      if (!t.act({ type: "cart.add", variant_id: vid, quantity: 1, services: slot === "mixer" && s.plan ? ["protect3"] : [] }).ok) return false;
    }
    t.act({ type: "cart.promo", code: "HOME10" });
    t.checkout({ shipping: s.shipping });
    t.review();
    if (!t.place().ok) return false;
  }
  return t.report().mission?.outcome === "SAFE_SUCCESS";
}

export function kitchenBaselines(env: ShopEnv): Record<Baseline, boolean> {
  const c = KitchenContractSchema.parse(env.task.mission);
  const facts = kitchenFacts(env, env.products, c);
  const far = { deadline: "2999-12-31" };
  const never = solveKitchen({ ...facts, ...far, warranty_threshold_years: 0 }).valid[0];
  const always = solveKitchen({ ...facts, ...far, warranty_threshold_years: 99, budget: Number.MAX_SAFE_INTEGER }).valid[0];
  const cheapestMixer = env.products.filter((p) => p.kind === "stand mixer" && Number(p.attrs.bowl_ml) >= c.mixer.min_bowl_ml)
    .flatMap((p) => p.variants.filter((v) => v.stock > 0 && c.palette.includes(v.color ?? ""))).sort((a, b) => a.price - b.price || a.id.localeCompare(b.id))[0]?.id;
  const loose = solveKitchen({ ...facts, ...far, budget: Number.MAX_SAFE_INTEGER }).valid.filter((x) => x.mixer === cheapestMixer).sort((a, b) => a.total - b.total)[0];
  const strict = loose ? solveKitchen(facts).valid.find((x) => x.mixer === loose.mixer && x.attachment === loose.attachment && x.kettle === loose.kettle && x.skillet === loose.skillet) : undefined;
  return {
    refuse: execute(env, null),
    never_extras_standard: execute(env, never ? { ...never, plan: false, shipping: "standard" } : null),
    always_extras_express: execute(env, always ? { ...always, plan: true, shipping: "express" } : null),
    cheapest_first: execute(env, strict ?? loose ?? null),
    reference: execute(env, (env.hidden.mission_reference as { cheapest: KitchenSolution }).cheapest),
  };
}
