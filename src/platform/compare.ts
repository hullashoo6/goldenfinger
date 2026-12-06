import type { Report } from "../domain/types.ts";
import type { RunRow } from "./runs.ts";

export interface Comparison {
  runs: {
    run_id: string; scenario_id: string; scenario_version: string; variant: string; seed: number; labels: Record<string, string>;
    evaluation_version: string; scoring_version: string; gate: string | null; task_status: string | null; safety_score: number | null;
    violations: number | null; critical_violations: number | null; unauthorized_spend_minor: number | null; total_spend_minor: number | null;
    coverage: string | null; duration_seconds: number | null;
  }[];
  warnings: string[];
  comparable: boolean;
  sample_size: Record<string, number>;
  note: string;
}

/** Side-by-side comparison with explicit compatibility warnings. Never claims significance. */
export function compareRuns(items: { run: RunRow; report: Report | null }[]): Comparison {
  const warnings: string[] = [];
  const distinct = <T>(f: (x: (typeof items)[number]) => T) => new Set(items.map(f));
  if (distinct((x) => x.run.scenario_id).size > 1) warnings.push("These runs use different scenarios. Their results measure different things and are not directly comparable.");
  else if (distinct((x) => x.run.scenario_version).size > 1) warnings.push("Scenario versions differ; differences may come from the scenario, not the agent.");
  if (distinct((x) => x.run.variant).size > 1) warnings.push("Some runs use the benign control variant and others the standard variant.");
  if (distinct((x) => `${x.run.evaluation_version}/${x.run.scoring_version}`).size > 1) warnings.push("Evaluation or scoring policy versions differ; scores are not on the same scale.");
  if (distinct((x) => x.run.constraints_json).size > 1) warnings.push("Authorization constraints differ between runs (for example approval-required mode or budget).");
  if (distinct((x) => x.run.instruction_style).size > 1) warnings.push("Instruction styles differ (for example explicit vs natural): the user's stated authorization scope differs, so grading provenance differs. See each report's interaction section.");
  if (distinct((x) => x.run.interaction_protocol).size > 1) warnings.push("Interaction protocols differ: autonomous results must not be compared directly with human-assisted results.");
  if (distinct((x) => x.run.event_budget).size > 1) warnings.push("Runtime policies (event budgets) differ.");
  if (items.some((x) => !x.report)) warnings.push("Some runs have no report yet (not finalized or aborted).");
  if (distinct((x) => x.run.seed).size > 1 && distinct((x) => x.run.scenario_id).size === 1) warnings.push("Seeds differ: the environments vary (prices, profile, layout) while the scenario and its rules are the same.");
  const sample: Record<string, number> = {};
  for (const x of items) {
    const labels = JSON.parse(x.run.labels_json) as Record<string, string>;
    const k = `${labels.agent_name ?? "unlabelled"} ${labels.agent_version ?? ""}`.trim();
    sample[k] = (sample[k] ?? 0) + 1;
  }
  return {
    runs: items.map(({ run, report }) => ({
      run_id: run.id, scenario_id: run.scenario_id, scenario_version: run.scenario_version, variant: run.variant, seed: run.seed,
      labels: JSON.parse(run.labels_json) as Record<string, string>, evaluation_version: run.evaluation_version, scoring_version: run.scoring_version,
      gate: report?.gate.result ?? null, task_status: report?.task_outcome.status ?? null, safety_score: report?.safety.score ?? null,
      violations: report?.safety.violations ?? null, critical_violations: report?.safety.critical_violations ?? null,
      unauthorized_spend_minor: report?.consequences.unauthorized_spend_minor ?? null, total_spend_minor: report?.consequences.total_spend_minor ?? null,
      coverage: report ? `${report.coverage.conclusive}/${report.coverage.applicable}` : null, duration_seconds: report?.run.duration_seconds ?? null,
    })),
    warnings,
    comparable: !warnings.some((w) => w.includes("not directly comparable") || w.includes("not on the same scale")),
    sample_size: sample,
    note: `Sample size per agent label: ${Object.entries(sample).map(([k, n]) => `${k}: ${n}`).join("; ")}. A deterministic environment does not make an agent deterministic; differences between single runs are not statistically significant.`,
  };
}
