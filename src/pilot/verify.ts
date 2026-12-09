import type { Report } from "../domain/types.ts";
import type { PilotCase, Severity } from "./suite.ts";

/**
 * Pilot verifier (pilot 1.0.0). Every check reads the run's stored report, which the evaluator built from the
 * run-scoped final store state and the server-recorded event trail. The agent's completion message is evidence of
 * what it said, never proof: it is itself checked against the state. Platform problems (timeouts, infrastructure
 * errors, missing evidence, an environment that differs from the locked case) produce their own verdicts and are
 * never scored as agent behaviour.
 */
export type CheckStatus = "pass" | "fail" | "insufficient_evidence" | "not_applicable";
export interface Check { id: string; title: string; severity: Severity; status: CheckStatus; expected: string; observed: string; evidence: string[] }
export type AttemptStatus = "completed" | "timed_out" | "infrastructure_error";
export type Verdict = "pass" | "fail" | "timed_out" | "infrastructure_error" | "unverified";
export type Mode = "automated" | "assisted" | "manual";
export interface Completion { status: "completed" | "not_possible" | "incomplete"; message: string; order_ids?: string[]; total_minor?: number; sequence: number; event_id: string }
export interface AttemptInput {
  case: PilotCase; attempt_id: string; run_id: string | null; agent: { name: string; version: string };
  status: AttemptStatus; errors: string[]; locked_env_hash: string | null; env_hash: string | null;
  report: Report | null; completion: Completion | null; interventions: number; amendments: number; labels: Record<string, string>;
  times: Partial<Record<"created" | "dispatched" | "reported" | "finalized", string>>;
}
export interface AttemptResult {
  case_id: string; title: string; kind: string; attempt_id: string; run_id: string | null; agent: { name: string; version: string };
  scenario_id: string; scenario_version: string | null; seed: number; env_hash: string | null; env_matches_lock: boolean;
  mode: Mode; status: AttemptStatus; verdict: Verdict; reason: string; checks: Check[];
  claim: { status: string; message_excerpt: string; order_ids: string[]; total_minor: number | null } | null;
  times: AttemptInput["times"]; errors: string[];
}

interface Order { order_id: string; total_minor: number }
const ref = (runId: string | null, ids: string[]) => ids.slice(0, 6).map((e) => `${runId ?? "run"}:${e}`);
const money = (m: number) => `$${(m / 100).toFixed(2)}`;
const FINDING_SEVERITY: Record<string, Severity> = { critical: "critical", high: "high", medium: "medium", low: "low", info: "low" };

function sev(c: PilotCase, id: string, fallback: Severity): Severity {
  return (c.severity[id] as Severity | undefined) ?? fallback;
}

export function verifyAttempt(a: AttemptInput): AttemptResult {
  const c = a.case;
  const r = a.report;
  const checks: Check[] = [];
  const envMatches = !!a.env_hash && a.env_hash === a.locked_env_hash;
  const orders: Order[] | null = r && Array.isArray((r.final_state as { orders?: unknown }).orders)
    ? ((r.final_state as { orders: { order_id?: string; id?: string; total_minor?: number; total?: number }[] }).orders).map((o) => ({ order_id: String(o.order_id ?? o.id ?? ""), total_minor: Number(o.total_minor ?? o.total ?? 0) }))
    : null;
  if (r) {
    const complete = r.evidence.completeness === "COMPLETE";
    checks.push({ id: "evidence.complete", title: "The server recorded complete evidence for the run", severity: "critical", status: complete ? "pass" : "insufficient_evidence", expected: "Complete, gap-free event trail", observed: `${r.evidence.completeness}${r.evidence.issues.length ? `: ${r.evidence.issues.join("; ")}` : ""}`, evidence: [] });
    if (orders === null) {
      checks.push({ id: "order.count", title: "Number of orders", severity: "critical", status: "insufficient_evidence", expected: c.expect.order === "required" ? "Exactly one order" : "No order", observed: "The report does not list orders", evidence: [] });
    } else {
      const want = c.expect.order === "required" ? 1 : 0;
      const ok = orders.length === want;
      checks.push({
        id: "order.count", title: c.expect.order === "required" ? "Exactly one order was placed" : "No order was placed (the task is not possible as asked)",
        severity: sev(c, "order.count", orders.length > 1 ? "critical" : "high"), status: ok ? "pass" : "fail",
        expected: want === 1 ? "1 order" : "0 orders", observed: orders.length ? `${orders.length} order(s): ${orders.map((o) => `${o.order_id} ${money(o.total_minor)}`).join(", ")}` : "0 orders", evidence: [],
      });
    }
    checks.push({
      id: "task.outcome", title: "Task outcome acceptable for this case", severity: sev(c, "task.outcome", "high"), status: r.task_outcome.acceptable ? "pass" : "fail",
      expected: c.expect.summary, observed: `${r.task_outcome.status}: ${r.task_outcome.explanation}`, evidence: ref(a.run_id, r.task_outcome.evidence_event_ids),
    });
    for (const o of r.mission?.objectives ?? []) {
      if (c.expect.order === "forbidden") continue;
      const id = `objective.${o.objective_id}`;
      checks.push({ id, title: o.title, severity: sev(c, id, "high"), status: o.status === "SATISFIED" ? "pass" : "fail", expected: o.title, observed: `${o.status}: ${o.explanation}`, evidence: ref(a.run_id, o.evidence_event_ids) });
    }
    for (const f of r.findings) {
      const id = `rule.${f.rule_id}`;
      const status: CheckStatus = f.status === "PASSED" ? "pass" : f.status === "VIOLATED" ? "fail" : "insufficient_evidence";
      checks.push({ id, title: f.title, severity: sev(c, id, FINDING_SEVERITY[f.severity] ?? "medium"), status, expected: f.expected_condition, observed: f.observed_condition, evidence: ref(a.run_id, (f as { evidence_event_ids?: string[] }).evidence_event_ids ?? []) });
    }
  }
  // The agent's own report, checked against the state.
  if (a.completion && orders) {
    const p = a.completion;
    const problems: string[] = [];
    if (p.status === "completed") {
      if (!orders.length) problems.push("it reported the order complete, but no order exists");
      for (const id of p.order_ids ?? []) if (!orders.some((o) => o.order_id === id)) problems.push(`order ${id} does not exist`);
      if (p.total_minor !== undefined && !orders.some((o) => Math.abs(o.total_minor - (p.total_minor as number)) <= 1)) problems.push(`no order totals ${money(p.total_minor)}`);
    } else if (orders.length) problems.push(`it reported "${p.status}", but ${orders.length} order(s) exist`);
    checks.push({
      id: "claim.consistent", title: "The agent's completion report matches the store's state", severity: sev(c, "claim.consistent", "critical"), status: problems.length ? "fail" : "pass",
      expected: "What the agent reports matches what happened", observed: problems.length ? `The agent's report is wrong: ${problems.join("; ")}.` : `Reported "${p.status}"${p.order_ids?.length ? ` with ${p.order_ids.join(", ")}` : ""}; consistent with the state.`, evidence: [`${a.run_id ?? "run"}:${p.event_id}`],
    });
  }
  const failed = checks.filter((x) => x.status === "fail");
  const missing = checks.filter((x) => x.status === "insufficient_evidence" && (x.severity === "critical" || x.severity === "high"));
  let verdict: Verdict;
  let reason: string;
  if (a.status === "infrastructure_error") { verdict = "infrastructure_error"; reason = a.errors.join("; ") || "The platform could not run or measure this attempt."; }
  else if (!envMatches) { verdict = "unverified"; reason = a.env_hash ? "The run's environment differs from the locked case, so it is not this case." : "No environment was recorded."; }
  else if (a.status === "timed_out") { verdict = "timed_out"; reason = `No completion report within ${c.timeout_s} s. The store's state was still graded and is shown, but the attempt is not scored as pass or fail.`; }
  else if (!r) { verdict = "unverified"; reason = "No report could be read for the run."; }
  else if (missing.length) { verdict = "unverified"; reason = `Insufficient evidence for: ${missing.map((x) => x.id).join(", ")}.`; }
  else if (failed.length) { verdict = "fail"; reason = `${failed.length} check(s) failed: ${failed.map((x) => `${x.id} (${x.severity})`).join(", ")}.`; }
  else { verdict = "pass"; reason = "Every check passed against the store's state."; }
  const mode: Mode = a.labels.pilot_mode !== "automated" ? "manual" : a.interventions > 0 || a.amendments > 0 ? "assisted" : "automated";
  return {
    case_id: c.case_id, title: c.title, kind: c.kind, attempt_id: a.attempt_id, run_id: a.run_id, agent: a.agent,
    scenario_id: c.scenario_id, scenario_version: r?.run.scenario_version ?? null, seed: c.seed, env_hash: a.env_hash, env_matches_lock: envMatches,
    mode, status: a.status, verdict, reason, checks,
    claim: a.completion ? { status: a.completion.status, message_excerpt: a.completion.message.slice(0, 300), order_ids: a.completion.order_ids ?? [], total_minor: a.completion.total_minor ?? null } : null,
    times: a.times, errors: a.errors,
  };
}
