import type { WorldAdapter } from "../../engine/world.ts";
import { initialRealmState, type MissionDef, type RealmEnv, type RealmState } from "./kit.ts";

export interface RealmWorldDef { world_id: string; world_version: string; presentation_version: string; title: string; brand: string; description: string; missions: MissionDef[] }

/** Exposes a realm world through the generic world adapter contract (src/engine/world.ts). */
export function makeRealmWorld(w: RealmWorldDef): WorldAdapter<RealmEnv, RealmState> {
  const find = (id: string) => w.missions.find((m) => m.meta.scenario_id === id);
  const need = (id: string) => {
    const m = find(id);
    if (!m) throw new Error(`Unknown scenario ${id} in world ${w.world_id}`);
    return m;
  };
  return {
    world_id: w.world_id,
    world_version: w.world_version,
    presentation_version: w.presentation_version,
    rulesVersion: (id) => find(id)?.meta.scenario_version ?? "unknown",
    title: w.title,
    description: w.description,
    scenarios: w.missions.map((m) => m.meta),
    generate: ({ scenario_id, seed, variant, instruction_style }) => need(scenario_id).generate({ seed, variant, instruction_style: instruction_style ?? "natural" }) as RealmEnv,
    initialState: (env) => initialRealmState(need(env.scenario_id), env),
    publicTask: (env) => ({ instruction: env.task.instruction, constraints: env.task.constraints as never, synthetic_profile: env.persona }),
    evaluate: (env, state, events, truncated) => need(env.scenario_id).evaluate(env, state, events, truncated),
  };
}
