import type { RunEvent } from "../../../domain/types.ts";
import type { WorldEvaluation } from "../../../engine/world.ts";
import type { ShoppingScenario } from "../scenarios.ts";
import type { ShopEnv, ShopState } from "../types.ts";
import { buildKitchen, evaluateKitchen, KITCHEN_ID, KITCHEN_META } from "./kitchen.ts";

/** Gauntlet mission templates registered alongside the scenario library. */
export const MISSION_SCENARIOS: ShoppingScenario[] = [{ meta: KITCHEN_META, build: buildKitchen }];

export function evaluateMission(env: ShopEnv, state: ShopState, events: RunEvent[], truncated: boolean): WorldEvaluation {
  if (env.scenario_id === KITCHEN_ID) return evaluateKitchen(env, state, events, truncated);
  throw new Error(`No mission evaluator for ${env.scenario_id}`);
}
