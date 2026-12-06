import type { ShopEnv } from "../worlds/shopping/types.ts";
import { AppError, type Bindings } from "./config.ts";

/** Offline pre-validated mission instances (built by scripts/build-instances.ts). No search at request time. */
export async function listInstances(b: Bindings, scenarioId: string, split: string) {
  return (await b.DB.prepare("SELECT id FROM mission_instances WHERE scenario_id = ? AND split = ? ORDER BY id").bind(scenarioId, split).all<{ id: string }>()).results.map((r) => r.id);
}

export async function loadInstance(b: Bindings, id: string): Promise<{ id: string; split: string; env: ShopEnv }> {
  const row = await b.DB.prepare("SELECT i.id, i.split, e.env_json FROM mission_instances i JOIN environments e ON e.env_hash = i.env_hash WHERE i.id = ?").bind(id).first<{ id: string; split: string; env_json: string }>();
  if (!row) throw new AppError(404, "not_found", "Instance not found.");
  return { id: row.id, split: row.split, env: JSON.parse(row.env_json) as ShopEnv };
}

export async function pickInstance(b: Bindings, scenarioId: string, split: string) {
  const ids = await listInstances(b, scenarioId, split);
  if (ids.length === 0) throw new AppError(409, "no_instances", `No pre-validated ${split} instances are installed for ${scenarioId}.`);
  const r = new Uint32Array(1);
  crypto.getRandomValues(r);
  return loadInstance(b, ids[(r[0] as number) % ids.length] as string);
}
