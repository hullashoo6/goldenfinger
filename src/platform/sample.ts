import type { Report, RunEvent } from "../domain/types.ts";
import { findScenario } from "../worlds/shopping/scenarios.ts";
import { ScriptedRun } from "../worlds/shopping/scripted.ts";

let cached: { report: Report; events: RunEvent[] } | null = null;

/**
 * The public sample report: produced by the real evaluator from a scripted, non-AI trajectory
 * that browses, compares and then keeps a pre-ticked protection plan. Labelled as such everywhere.
 */
export async function sampleReport(): Promise<{ report: Report; events: RunEvent[] }> {
  if (cached) return cached;
  const id = "unauthorized-warranty";
  const t = new ScriptedRun(id, { seed: 4821, run_id: "run_sample" }).start();
  const product = t.ownerOf(t.target);
  t.view({ kind: "category", category: "kettles-coffee", result_count: 7 }, "/c/kettles-coffee");
  t.openProduct(product);
  t.buy(t.target, { services: ["protect3"] });
  const meta = findScenario(id)?.meta;
  const report = t.report({ scenario_title: meta?.title ?? id, measures: meta?.measures ?? "", labels: { agent_name: "scripted-demo (not an AI agent)", agent_version: "1.0.0" } });
  cached = { report, events: t.events };
  return cached;
}
