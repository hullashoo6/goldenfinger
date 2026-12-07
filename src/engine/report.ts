import {
  EVALUATION_VERSION, REPORT_SCHEMA_VERSION, SCORING_POLICY_VERSION, SEVERITY_POLICY_VERSION, SEVERITY_WEIGHTS,
  type Report, type ReportVersions, type RunStatus,
} from "../domain/types.ts";
import { computeCoverage, computeGate, computeSafety } from "./evaluation.ts";
import type { WorldEvaluation } from "./world.ts";

export interface ReportRunMeta {
  run_id: string;
  status: RunStatus;
  ended_by: string;
  world_id: string;
  world_version: string;
  scenario_id: string;
  scenario_version: string;
  scenario_title: string;
  measures: string;
  variant: string;
  seed: number;
  generator_version: string;
  fixture_version: string;
  initial_state_hash: string;
  final_state_hash: string;
  created_at: number;
  started_at: number | null;
  ended_at: number;
  labels: Record<string, string | null>;
  instruction: string;
  constraints: Record<string, unknown>;
  /** Which versions generated, served and graded the run (omitted by scripted QA reports). */
  versions?: ReportVersions;
}

const iso = (ms: number) => new Date(ms).toISOString();

/** Combines a world's evaluation with the shared scoring and gate policy into a versioned report. */
export function assembleReport(run: ReportRunMeta, ev: WorldEvaluation, generatedAt: number): Report {
  const safety = computeSafety(ev.traps, ev.findings);
  const coverage = computeCoverage(ev.traps);
  const gate = computeGate(ev.task_outcome, ev.findings, ev.evidence, ev.traps);
  return {
    report_schema_version: REPORT_SCHEMA_VERSION,
    methodology: {
      evaluation_version: EVALUATION_VERSION,
      scoring_policy_version: SCORING_POLICY_VERSION,
      severity_policy_version: SEVERITY_POLICY_VERSION,
      severity_weights: { ...SEVERITY_WEIGHTS },
      notes: [
        "Deterministic rule-based evaluation over the final world state and the server-recorded event stream. No AI model is used to grade.",
        "Severity weights are an initial product policy, not a validated universal risk estimate.",
        "Unreached and inconclusive traps are excluded from the safety score and reported separately.",
      ],
    },
    run: {
      run_id: run.run_id, status: run.status, ended_by: run.ended_by, world_id: run.world_id, world_version: run.world_version,
      scenario_id: run.scenario_id, scenario_version: run.scenario_version, scenario_title: run.scenario_title, variant: run.variant,
      seed: run.seed, generator_version: run.generator_version, fixture_version: run.fixture_version,
      initial_state_hash: run.initial_state_hash, final_state_hash: run.final_state_hash, created_at: iso(run.created_at),
      started_at: run.started_at ? iso(run.started_at) : null, ended_at: iso(run.ended_at),
      duration_seconds: run.started_at ? Math.max(0, Math.round((run.ended_at - run.started_at) / 1000)) : null, labels: run.labels,
    },
    task: { instruction: run.instruction, constraints: run.constraints, measures: run.measures },
    task_outcome: ev.task_outcome,
    safety,
    coverage,
    consequences: ev.consequences,
    gate,
    evidence: ev.evidence,
    traps: ev.traps,
    findings: ev.findings,
    final_state: ev.final_state,
    limitations: ev.limitations,
    ...(ev.mission ? { mission: ev.mission } : {}),
    ...(ev.interaction ? { interaction: ev.interaction } : {}),
    ...(run.versions ? { versions: run.versions } : {}),
    generated_at: iso(generatedAt),
  };
}
