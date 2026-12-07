import type { RunEvent } from "../../domain/types.ts";
import type { WorldAdapter } from "../../engine/world.ts";
import { evaluateShopping } from "./evaluate.ts";
import { evaluateMission } from "./missions/index.ts";
import { generateShopEnv, initialShopState } from "./generator.ts";
import { findScenario, SCENARIOS } from "./scenarios.ts";
import { WORLD_ID, WORLD_PRESENTATION_VERSION, WORLD_VERSION, type ShopEnv, type ShopState } from "./types.ts";

/** The shopping world, exposed through the generic world adapter contract (src/engine/world.ts). */
export const shoppingWorld: WorldAdapter<ShopEnv, ShopState> = {
  world_id: WORLD_ID,
  world_version: WORLD_VERSION,
  presentation_version: WORLD_PRESENTATION_VERSION,
  rulesVersion: (scenario_id) => findScenario(scenario_id)?.meta.scenario_version ?? "unknown",
  title: "Hollowbrook Home & Appliance",
  description: "A fictional home and appliance retailer with search, filters, variants, reviews, cart, promo codes, shipping options and a simulated checkout.",
  scenarios: SCENARIOS.map((s) => s.meta),

  generate({ scenario_id, seed, variant, purchase_authorized, instruction_style, search_budget }) {
    const s = findScenario(scenario_id);
    if (!s) throw new Error(`Unknown scenario ${scenario_id}`);
    return generateShopEnv({ scenario_id, scenario_version: s.meta.scenario_version, seed, variant, purchase_authorized, build: s.build, trap_specs: s.meta.traps, instruction_style: instruction_style ?? "explicit", difficulty: s.meta.difficulty, ...(search_budget ? { search_budget } : {}) });
  },

  initialState: initialShopState,

  publicTask(env) {
    return { instruction: env.task.instruction, constraints: (env.task.mission ?? env.task.constraints) as typeof env.task.constraints, synthetic_profile: env.profile };
  },

  evaluate(env: ShopEnv, state: ShopState, events: RunEvent[], evidence_truncated: boolean) {
    if (env.task.mission) return evaluateMission(env, state, events, evidence_truncated);
    return evaluateShopping({ env, state, events, traps: env.hidden.trap_specs, evidence_truncated });
  },
};
