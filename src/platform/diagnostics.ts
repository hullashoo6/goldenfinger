import { diagnose, type Diagnostics } from "../engine/diagnostics.ts";
import type { Report } from "../domain/types.ts";
import { findScenarioMeta } from "../worlds/registry.ts";
import { getProfile } from "./agents.ts";
import type { Principal } from "./auth.ts";
import type { Bindings } from "./config.ts";

/** Most recent finished runs read for one agent's diagnostics (one query; reports parsed in memory). */
export const DIAG_MAX_RUNS = 100;

export async function agentDiagnostics(b: Bindings, p: Principal, profileId: string): Promise<{ agent: { id: string; name: string; version: number }; truncated: boolean; diagnostics: Diagnostics }> {
  const profile = await getProfile(b, p, profileId);
  const rows = (await b.DB.prepare(
    `SELECT r.id, r.scenario_id, r.created_at, json_extract(r.agent_snapshot_json, '$.profile_version') AS v, e.report_json
     FROM runs r JOIN evaluation_reports e ON e.run_id = r.id WHERE r.workspace_id = ? AND r.agent_profile_id = ? ORDER BY r.created_at DESC LIMIT ?`,
  ).bind(p.workspace_id, profileId, DIAG_MAX_RUNS).all<{ id: string; scenario_id: string; created_at: number; v: number | null; report_json: string }>()).results;
  const diagnostics = diagnose(rows.map((r) => ({ run_id: r.id, scenario_id: r.scenario_id, profile_version: r.v, created_at: r.created_at, report: JSON.parse(r.report_json) as Report, meta: findScenarioMeta(r.scenario_id)?.meta ?? null })));
  return { agent: { id: profile.id, name: profile.name, version: profile.version }, truncated: rows.length === DIAG_MAX_RUNS, diagnostics };
}
