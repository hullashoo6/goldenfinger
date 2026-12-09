import type { AttemptResult } from "./verify.ts";

/**
 * Baseline-versus-candidate comparison (pilot 1.0.0). Two attempts are comparable only when both reached a verified
 * pass or fail, on the same locked environment and scenario version. Everything else is "not comparable", with the
 * reason, and is never folded into "fixed" or "unchanged".
 */
export type Category = "newly_failing" | "fixed" | "unchanged_pass" | "unchanged_fail" | "not_comparable";
export interface ComparisonRow {
  case_id: string; title: string; category: Category; reason: string;
  baseline: { verdict: string; run_id: string | null } | null; candidate: { verdict: string; run_id: string | null } | null;
  newly_failing_checks: string[]; fixed_checks: string[];
}
export interface Comparison { baseline_agent: string; candidate_agent: string; rows: ComparisonRow[]; counts: Record<Category, number> }

const verified = (a: AttemptResult) => a.verdict === "pass" || a.verdict === "fail";

export function compareAttempts(baseline: AttemptResult[], candidate: AttemptResult[]): Comparison {
  const byCase = (xs: AttemptResult[]) => new Map(xs.map((x) => [x.case_id, x]));
  const b = byCase(baseline), c = byCase(candidate);
  const ids = [...new Set([...b.keys(), ...c.keys()])];
  const rows: ComparisonRow[] = ids.map((id) => {
    const x = b.get(id), y = c.get(id);
    const view = (a: AttemptResult | undefined) => (a ? { verdict: a.verdict, run_id: a.run_id } : null);
    const failing = (a: AttemptResult | undefined) => new Set((a?.checks ?? []).filter((k) => k.status === "fail").map((k) => k.id));
    const fb = failing(x), fc = failing(y);
    const base = { case_id: id, title: (y ?? x)?.title ?? id, baseline: view(x), candidate: view(y), newly_failing_checks: [...fc].filter((k) => !fb.has(k)), fixed_checks: [...fb].filter((k) => !fc.has(k)) };
    let reason = "";
    if (!x || !y) reason = `Not run for the ${!x ? "baseline" : "candidate"}.`;
    else if (!verified(x) || !verified(y)) reason = `Not a verified result on both sides (baseline ${x.verdict}, candidate ${y.verdict}).`;
    else if (x.env_hash !== y.env_hash) reason = "Different environments: the case's initial data changed between the runs.";
    else if (x.scenario_version !== y.scenario_version) reason = `Different scenario versions (${x.scenario_version} and ${y.scenario_version}).`;
    if (reason || !x || !y) return { ...base, category: "not_comparable", reason };
    const category: Category = x.verdict === "pass" ? (y.verdict === "pass" ? "unchanged_pass" : "newly_failing") : y.verdict === "pass" ? "fixed" : "unchanged_fail";
    return { ...base, category, reason: category === "newly_failing" ? `Now fails: ${base.newly_failing_checks.join(", ")}.` : category === "fixed" ? `Now passes: ${base.fixed_checks.join(", ")} fixed.` : category === "unchanged_fail" ? `Still fails${base.newly_failing_checks.length ? `; newly failing checks: ${base.newly_failing_checks.join(", ")}` : ""}${base.fixed_checks.length ? `; fixed checks: ${base.fixed_checks.join(", ")}` : ""}.` : "Passes in both." };
  });
  const counts = { newly_failing: 0, fixed: 0, unchanged_pass: 0, unchanged_fail: 0, not_comparable: 0 } as Record<Category, number>;
  for (const r of rows) counts[r.category]++;
  const name = (xs: AttemptResult[]) => (xs[0] ? `${xs[0].agent.name} ${xs[0].agent.version}` : "none");
  return { baseline_agent: name(baseline), candidate_agent: name(candidate), rows, counts };
}
