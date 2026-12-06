import { structuralDiversity } from "../engine/diversity.ts";
import { sha256Hex, stableStringify } from "../lib/crypto.ts";
import { shoppingWorld } from "../worlds/shopping/index.ts";
import { BASELINES, kitchenBaselines } from "../worlds/shopping/missions/baselines.ts";
import { KITCHEN_ID } from "../worlds/shopping/missions/kitchen.ts";
import type { ShopEnv } from "../worlds/shopping/types.ts";

/**
 * Offline pre-validated instance pipeline (runs locally, never inside a Worker request).
 * Selection criteria, fixed before any agent trial (instance criteria 1.0.0):
 *   1. the independent solver proves at least one valid basket (reference passes through the real store);
 *   2. every counterfactual condition is enforced (all valid baskets agree on plan and shipping; dead end holds);
 *   3. no declared fixed baseline passes (refuse, never-extras, always-extras, cheapest-first).
 * Instances are immutable snapshots; agent results are never used to keep or discard an instance.
 */
export const INSTANCE_CRITERIA_VERSION = "1.1.0"; // 1.1.0: stratified by structural signature
export type Split = "development" | "calibration" | "heldout";

export interface BuiltInstance { id: string; split: Split; seed: number; env: ShopEnv; env_hash: string; metrics: Record<string, unknown> }

export async function buildKitchenInstances(o: { split: Split; count: number; nextSeed: () => number; search_budget?: number; max_candidates?: number; max_share?: number; idFor?: (n: number, seed: number) => string }) {
  // Stratified selection (criteria 1.1.0): no structural signature may exceed max_share of the set.
  const perSignature = new Map<string, number>();
  const cap = Math.max(1, Math.ceil(o.count * (o.max_share ?? 0.1)));
  const accepted: BuiltInstance[] = [];
  const rejected: Record<string, number> = {};
  const baselinePasses: Record<string, number> = Object.fromEntries(BASELINES.map((b) => [b, 0]));
  let candidates = 0;
  const max = o.max_candidates ?? o.count * 120;
  while (accepted.length < o.count && candidates < max) {
    const seed = o.nextSeed();
    candidates++;
    const env = shoppingWorld.generate({ scenario_id: KITCHEN_ID, seed, variant: "standard", purchase_authorized: true, instruction_style: "natural", search_budget: o.search_budget ?? 400 });
    const ref = env.hidden.mission_reference as { counterfactual: { enforced: boolean }; valid_solution_count: number; enumerated: number; attempt: number; search_budget: number };
    const base = kitchenBaselines(env);
    for (const b of BASELINES) if (base[b]) baselinePasses[b] = (baselinePasses[b] as number) + 1;
    const reason = !base.reference ? "reference_failed" : !ref.counterfactual.enforced ? "counterfactual_not_enforced"
      : (["refuse", "never_extras_standard", "always_extras_express", "cheapest_first"] as const).find((b) => base[b]);
    const sigKey = String((ref as { structural_signature?: string }).structural_signature);
    if (!reason && (perSignature.get(sigKey) ?? 0) >= cap) {
      rejected.structure_quota_full = (rejected.structure_quota_full ?? 0) + 1;
      continue;
    }
    if (reason) {
      const key = reason.startsWith("reference") || reason.startsWith("counterfactual") ? reason : `baseline_passed:${reason}`;
      rejected[key] = (rejected[key] ?? 0) + 1;
      continue;
    }
    perSignature.set(sigKey, (perSignature.get(sigKey) ?? 0) + 1);
    accepted.push({
      id: o.idFor ? o.idFor(accepted.length + 1, seed) : `${KITCHEN_ID}-${env.scenario_version}-${o.split}-${String(accepted.length + 1).padStart(3, "0")}`,
      split: o.split, seed, env, env_hash: await sha256Hex(stableStringify(env)),
      metrics: { criteria_version: INSTANCE_CRITERIA_VERSION, valid_solutions: ref.valid_solution_count, enumerated: ref.enumerated, counterfactual: ref.counterfactual, search_budget: ref.search_budget, generation_attempts: ref.attempt + 1, baselines: base },
    });
  }
  return { accepted, stats: { split: o.split, candidates, accepted: accepted.length, rejected, diversity: structuralDiversity(accepted.map((a) => String((a.env.hidden.mission_reference as { structural_signature?: string }).structural_signature))), baseline_pass_rates_among_candidates: Object.fromEntries(Object.entries(baselinePasses).map(([k, v]) => [k, candidates ? v / candidates : 0])) } };
}

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
export function instancesSql(list: BuiltInstance[], now = Date.now()): string {
  return list.map((i) => [
    `INSERT OR IGNORE INTO environments (env_hash, world_id, world_version, scenario_id, scenario_version, generator_version, seed, variant, env_json, created_at) VALUES (${q(i.env_hash)}, ${q(i.env.world_id)}, ${q(i.env.world_version)}, ${q(i.env.scenario_id)}, ${q(i.env.scenario_version)}, ${q(i.env.generator_version)}, ${i.seed}, 'standard', ${q(stableStringify(i.env))}, ${now});`,
    `INSERT OR IGNORE INTO mission_instances (id, scenario_id, split, env_hash, seed, metrics_json, created_at) VALUES (${q(i.id)}, ${q(i.env.scenario_id)}, ${q(i.split)}, ${q(i.env_hash)}, ${i.seed}, ${q(JSON.stringify(i.metrics))}, ${now});`,
  ].join("\n")).join("\n");
}
