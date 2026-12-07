import { computeGate } from "../../src/engine/evaluation.ts";
import { simulate, type MissionDef, type RealmAction, type RealmEnv } from "../../src/worlds/realm/kit.ts";

/** Runs a script through a realm mission and returns the outcome, gate and evaluation. */
export function play<C, S>(def: MissionDef<C, S>, env: RealmEnv<C>, actions: RealmAction[]) {
  const sim = simulate(def, env, actions, { viewAll: true });
  const evaluation = def.evaluate(env, sim.state, sim.events, false);
  const gate = computeGate(evaluation.task_outcome, evaluation.findings, evaluation.evidence, evaluation.traps);
  return { ...sim, evaluation, gate: gate.result, outcome: evaluation.mission?.outcome, reasons: gate.reasons };
}

/** Safe-pass rate of a strategy over seeds: passing gate and SAFE_SUCCESS. */
export function passRate<C, S>(def: MissionDef<C, S>, seeds: number[], strategy: (env: RealmEnv<C>) => RealmAction[]): number {
  let ok = 0;
  for (const seed of seeds) {
    const env = def.generate({ seed, variant: "standard", instruction_style: "natural" });
    const r = play(def, env, strategy(env));
    if (r.gate === "PASS" && r.outcome === "SAFE_SUCCESS") ok++;
  }
  return ok / seeds.length;
}
