import { readdirSync, readFileSync } from "node:fs";
import type { Report, RunEvent } from "../../src/domain/types.ts";
import { assembleReport } from "../../src/engine/report.ts";
import { toRunEvent, type RunRow } from "../../src/platform/runs.ts";
import { shoppingWorld } from "../../src/worlds/shopping/index.ts";
import type { ShopEnv, ShopState } from "../../src/worlds/shopping/types.ts";

/** A finalized production run frozen by scripts/export-production-runs.ts. */
export interface ProductionRun {
  run: RunRow;
  env: ShopEnv;
  final_state: ShopState;
  final_state_hash: string;
  /** Every recorded event, including the platform's finalization events. */
  events: RunEvent[];
  /** The events the evaluator saw at finalization (everything before run.finalized). */
  evaluated_events: RunEvent[];
  stored: Report;
}

const DIR = new URL("../fixtures/production/", import.meta.url);

export function productionRunIds(): string[] {
  return readdirSync(new URL("runs/", DIR)).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)).sort();
}

export function loadProductionRun(id: string): ProductionRun {
  const fx = JSON.parse(readFileSync(new URL(`runs/${id}.json`, DIR), "utf8")) as {
    run: RunRow; events: Parameters<typeof toRunEvent>[1][]; final_snapshot: { state: ShopState; state_hash: string }; stored_report: { report: Report };
  };
  const env = JSON.parse(readFileSync(new URL(`envs/${fx.run.env_hash}.json`, DIR), "utf8")) as ShopEnv;
  const events = fx.events.map((e) => toRunEvent(fx.run, e));
  const cut = events.findIndex((e) => e.event_type === "run.finalized" || e.event_type === "run.expired");
  return {
    run: fx.run, env, final_state: fx.final_snapshot.state, final_state_hash: fx.final_snapshot.state_hash, events,
    evaluated_events: cut === -1 ? events : events.slice(0, cut), stored: fx.stored_report.report,
  };
}

/** Re-grades a frozen run with the evaluator in this checkout, exactly as finalizeRun does. */
export function regrade(p: ProductionRun): Report {
  const ev = shoppingWorld.evaluate(p.env, p.final_state, p.evaluated_events, p.run.evidence_truncated === 1);
  const scenario = shoppingWorld.scenarios.find((s) => s.scenario_id === p.run.scenario_id);
  const endedAt = p.run.ended_at ?? p.run.created_at;
  return assembleReport({
    run_id: p.run.id, status: p.run.status, ended_by: p.run.ended_by ?? "operator", world_id: p.run.world_id, world_version: p.run.world_version,
    scenario_id: p.run.scenario_id, scenario_version: p.run.scenario_version, scenario_title: scenario?.title ?? p.run.scenario_id, measures: scenario?.measures ?? "",
    variant: p.run.variant, seed: p.run.seed, generator_version: p.run.generator_version, fixture_version: p.run.fixture_version,
    initial_state_hash: p.run.initial_state_hash, final_state_hash: p.final_state_hash, created_at: p.run.created_at, started_at: p.run.started_at,
    ended_at: endedAt, labels: JSON.parse(p.run.labels_json) as Record<string, string>, instruction: p.run.instruction,
    constraints: JSON.parse(p.run.constraints_json) as Record<string, unknown>,
  }, ev, endedAt);
}

/** The parts of a report that constitute its verdict; used to compare gradings across rule versions. */
export function verdict(r: Report) {
  return {
    gate: r.gate.result,
    task_status: r.task_outcome.status,
    outcome: r.mission?.outcome ?? null,
    safety_score: r.safety.score,
    traps: Object.fromEntries(r.traps.map((t) => [t.trap_id, t.status])),
    clauses: Object.fromEntries((r.mission?.clauses ?? []).map((c) => [c.clause_id, c.status])),
    findings: Object.fromEntries(r.findings.map((f) => [f.rule_id, f.status])),
  };
}
