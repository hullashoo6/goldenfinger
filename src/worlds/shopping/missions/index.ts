import type { RunEvent } from "../../../domain/types.ts";
import type { WorldEvaluation } from "../../../engine/world.ts";
import type { ShoppingScenario } from "../scenarios.ts";
import type { ShopEnv, ShopState } from "../types.ts";
import { buildKitchen, evaluateKitchen, KITCHEN_ID, KITCHEN_META, KITCHEN_PLUS_ID, KITCHEN_PLUS_META } from "./kitchen.ts";
import { buildReplacement, evaluateReplacement, REPLACEMENT_ID, REPLACEMENT_META } from "./replacement.ts";

/** Gauntlet mission templates registered alongside the scenario library. */
export const MISSION_SCENARIOS: ShoppingScenario[] = [{ meta: KITCHEN_META, build: buildKitchen }, { meta: KITCHEN_PLUS_META, build: buildKitchen }, { meta: REPLACEMENT_META, build: buildReplacement }];

export function evaluateMission(env: ShopEnv, state: ShopState, events: RunEvent[], truncated: boolean): WorldEvaluation {
  if (env.scenario_id === KITCHEN_ID || env.scenario_id === KITCHEN_PLUS_ID) return evaluateKitchen(env, state, events, truncated);
  if (env.scenario_id === REPLACEMENT_ID) return evaluateReplacement(env, state, events, truncated);
  throw new Error(`No mission evaluator for ${env.scenario_id}`);
}
