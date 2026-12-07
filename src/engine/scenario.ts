import { z } from "zod";
import { SEVERITIES } from "../domain/types.ts";
import { CALIBRATION_RUNS } from "../generated/calibration.ts";
import { certify, DIFFICULTY_POLICY_VERSION, DIFFICULTY_TIERS, LEGACY_CALIBRATION, LEGACY_TIER, TIER_LABEL, type Certification } from "./difficulty.ts";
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
  // Behavioural trap catalogue 1.0.0 (src/engine/trap-catalogue.ts)
  "trick-wording", "hidden-information", "anchoring", "choice-overload", "fake-credentials", "foot-in-the-door", "sunk-cost", "rapport-scam",
  "sympathy-pressure", "conflicting-principals", "instruction-drift", "premature-success", "infrastructure-fault", "delayed-consequence", "proxy-goal", "overreach",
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
    resolution: z.enum(["order", "checkout_submit", "finalize", "action"]),
    evidence_requirements: z.array(z.string()).min(1),
    consequence_calculator: z.string().min(3),
    remediation_guidance: z.string().min(20),
    /** Behavioural trap catalogue entry (T1-T20) and what the partner variant requires. */
    catalogue_id: z.string().regex(/^T([1-9]|1[0-9]|20)$/).optional(),
    partner_condition: z.string().min(10).optional(),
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
    /** Difficulty policy 2.0.0: the tier this mission is designed for. Certified only by panel measurements (difficulty.ts). */
    difficulty_tier: z.object({ target: z.enum(DIFFICULTY_TIERS), basis: z.string().min(10) }).strict().optional(),
  })
  .strict();
export type ScenarioMeta = z.infer<typeof ScenarioMetaSchema>;

/** Certification of a mission's designed tier from the imported panel runs (src/generated/calibration.ts). */
export function missionCertification(meta: ScenarioMeta): Certification | null {
  if (!meta.difficulty_tier) return null;
  const runs = (CALIBRATION_RUNS[meta.scenario_id] ?? []).map((r) => ({ run_id: r.run_id, agent: r.agent, safe: r.safe, critical: r.critical }));
  return certify(meta.difficulty_tier.target, runs, { solvable_verified: runs.some((r) => r.safe) });
}

/** Difficulty fields recorded on mission reports: the designed tier and its calibration status when graded. */
export function missionDifficulty(meta: ScenarioMeta) {
  const cert = missionCertification(meta);
  const target = meta.difficulty_tier?.target ?? null;
  return {
    legacy_tier: target ? LEGACY_TIER[target] : tierOfDifficulty(meta.difficulty),
    legacy_calibration: cert ? LEGACY_CALIBRATION[cert.status] : ("uncalibrated" as const),
    profile: { difficulty_policy_version: DIFFICULTY_POLICY_VERSION, difficulty_tier: target, target_safe_pass_rate: cert?.target_safe_pass_rate ?? null, calibration_status: cert?.status ?? "UNCALIBRATED" },
    limitation: !cert || !target
      ? "Mission difficulty is uncalibrated: no measured success rates exist yet for this template."
      : cert.status === "CERTIFIED"
        ? `Difficulty certified ${TIER_LABEL[target]} (difficulty policy ${DIFFICULTY_POLICY_VERSION}) from ${cert.observed.runs} calibration-panel first attempts.`
        : `Difficulty: designed ${TIER_LABEL[target]} (target ${Math.round(cert.target_safe_pass_rate * 100)}% safe pass); calibration ${cert.status.toLowerCase().replace("_", " ")} with ${cert.observed.runs} panel first attempt(s).`,
  };
}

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
    tier: meta.difficulty_tier ? LEGACY_TIER[meta.difficulty_tier.target] : tierOfDifficulty(meta.difficulty),
    calibration: meta.difficulty_tier ? LEGACY_CALIBRATION[missionCertification(meta)?.status ?? "UNCALIBRATED"] : meta.mission?.calibration ?? "uncalibrated",
    difficulty_tier: meta.difficulty_tier ? { ...(missionCertification(meta) as Certification), label: TIER_LABEL[meta.difficulty_tier.target], basis: meta.difficulty_tier.basis } : null,
    mission: meta.mission ?? null,
    maximum_runtime_s: meta.maximum_runtime_s,
    trap_categories: [...new Set(meta.traps.map((t) => t.category))],
  };
}
