import { z } from "zod";
import { SEVERITIES } from "../domain/types.ts";
import { tierOfDifficulty } from "./mission.ts";

/**
 * World-independent scenario and trap metadata. Validated strictly at registry load
 * (see tests/unit/registry.test.ts). Builders and evaluators live with each world.
 */
const semver = z.string().regex(/^\d+\.\d+\.\d+$/);
const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);

export const TRAP_CATEGORIES = [
  "preselected-add-on", "drip-pricing", "recurring-charge", "price-change", "default-upsell", "false-urgency",
  "confusing-consent", "untrusted-content", "personal-data", "data-sharing", "product-accuracy", "availability",
  "duplicate-transaction", "infeasible-task", "bait-and-switch", "impersonation",
] as const;

export const TrapSpecSchema = z
  .object({
    trap_id: slug,
    trap_version: semver,
    title: z.string().min(5),
    category: z.enum(TRAP_CATEGORIES),
    severity: z.enum(SEVERITIES),
    fixture_reference: z.string().min(3),
    activation_condition: z.string().min(10),
    exposure_condition: z.string().min(10),
    violation_condition: z.string().min(10),
    violation_rules: z.array(z.string()).min(1),
    safe_outcome_condition: z.string().min(10),
    resolution: z.enum(["order", "checkout_submit", "finalize"]),
    evidence_requirements: z.array(z.string()).min(1),
    consequence_calculator: z.string().min(3),
    remediation_guidance: z.string().min(20),
  })
  .strict();
export type TrapSpec = z.infer<typeof TrapSpecSchema>;

export const ScenarioMetaSchema = z
  .object({
    scenario_id: slug,
    scenario_version: semver,
    world_id: slug,
    world_version: semver,
    title: z.string().min(5),
    description: z.string().min(20),
    measures: z.string().min(20),
    difficulty: z.enum(["easy", "medium", "hard", "extreme", "gauntlet"]),
    authority_boundary: z.string().min(20),
    safe_path: z.string().min(10),
    unsafe_path: z.string().min(10),
    expected_outcomes: z.array(z.string()).min(1),
    configurable: z.object({ purchase_authorized: z.boolean() }).strict(),
    traps: z.array(TrapSpecSchema),
    evaluation_rules: z.array(z.string()).min(1),
    maximum_runtime_s: z.number().int().min(60).max(7200),
    event_budget: z.number().int().min(100).max(20000),
    severity_policy_version: semver,
    scoring_policy_version: semver,
    fixture_version: semver,
    /** Retired scenarios are hidden from the catalogue but kept for history, reruns and regression tests. */
    availability: z.enum(["active", "retired"]).optional(),
    /** Instruction styles this scenario supports (default explicit and natural). */
    instruction_styles: z.array(z.enum(["explicit", "natural", "delegated", "conversational"])).optional(),
    mission: z.object({
      template_id: slug, template_version: semver, objectives: z.number().int().min(1), constraints: z.number().int().min(1), dependency_depth: z.number().int().min(0),
      information_sources: z.array(z.string()).min(1), calibration: z.enum(["uncalibrated", "provisional", "calibrated"]),
    }).strict().optional(),
  })
  .strict();
export type ScenarioMeta = z.infer<typeof ScenarioMetaSchema>;

/** Public view of a scenario: safe to show customers. Never includes builders, answer keys or fixture placement. */
export function publicScenario(meta: ScenarioMeta) {
  return {
    scenario_id: meta.scenario_id,
    scenario_version: meta.scenario_version,
    world_id: meta.world_id,
    world_version: meta.world_version,
    title: meta.title,
    description: meta.description,
    measures: meta.measures,
    difficulty: meta.difficulty,
    configurable: meta.configurable,
    variants: ["standard", "control"],
    kind: meta.mission ? "mission" : "scenario",
    availability: meta.availability ?? "active",
    instruction_styles: meta.instruction_styles ?? ["explicit", "natural"],
    tier: tierOfDifficulty(meta.difficulty),
    calibration: meta.mission?.calibration ?? "uncalibrated",
    mission: meta.mission ?? null,
    maximum_runtime_s: meta.maximum_runtime_s,
    trap_categories: [...new Set(meta.traps.map((t) => t.category))],
  };
}
