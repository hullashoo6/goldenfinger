import type { ScenarioMeta } from "../engine/scenario.ts";
import type { WorldAdapter } from "../engine/world.ts";
import { makeRealmWorld, type RealmWorldDef } from "./realm/adapter.ts";
import type { MissionDef } from "./realm/kit.ts";
import { catalogue as shopCatalogue } from "./shopping/scenarios.ts";
import { shoppingWorld } from "./shopping/index.ts";
import { REALM_WORLDS } from "./realms.ts";

/** Every world GoldenFinger serves. The run lifecycle, evidence, scoring and reports are shared. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const WORLDS: Record<string, WorldAdapter<any, any>> = {
  shopping: shoppingWorld,
  ...Object.fromEntries(REALM_WORLDS.map((w: RealmWorldDef) => [w.world_id, makeRealmWorld(w)])),
};

export function findScenarioMeta(scenarioId: string): { meta: ScenarioMeta; world_id: string } | null {
  for (const w of Object.values(WORLDS)) {
    const meta = w.scenarios.find((s: ScenarioMeta) => s.scenario_id === scenarioId);
    if (meta) return { meta, world_id: w.world_id };
  }
  return null;
}

/** Active (non-retired) scenarios across all worlds, for catalogues and forms. */
export function catalogueMetas(): ScenarioMeta[] {
  return [...shopCatalogue().map((s) => s.meta), ...REALM_WORLDS.flatMap((w) => w.missions.map((m) => m.meta).filter((m) => m.availability !== "retired"))];
}

/** A realm mission and its world's brand, for the realm world app. */
export function realmMission(scenarioId: string): { def: MissionDef; brand: string } | null {
  for (const w of REALM_WORLDS) {
    const def = w.missions.find((m) => m.meta.scenario_id === scenarioId);
    if (def) return { def, brand: w.brand };
  }
  return null;
}
