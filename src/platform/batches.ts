import type { Db } from "../lib/db.ts";
import { buildMatrix, type Matrix } from "../engine/matrix.ts";
import type { Principal } from "./auth.ts";
import { getReport, type RunRow } from "./runs.ts";

/** A matched batch's runs and their aligned comparison (matrix 1.0.0). Other workspaces' batches are invisible. */
export interface BatchView { batch_id: string; scenario_id: string; seed: number; variant: string; instruction_style: string; created_at: string; runs: number; matrix: Matrix }

export async function batchView(db: Db, p: Principal, batchId: string): Promise<BatchView | null> {
  if (!/^bat_[0-9a-z]{8,40}$/.test(batchId)) return null;
  const runs = (await db.prepare("SELECT * FROM runs WHERE workspace_id = ? AND batch_id = ? ORDER BY created_at, id").bind(p.workspace_id, batchId).all<RunRow>()).results;
  const first = runs[0];
  if (!first) return null;
  const reports = await Promise.all(runs.map((r) => (r.status === "READY" || r.status === "ACTIVE" ? null : getReport(db, r.id))));
  const matrix = buildMatrix(runs.map((r, i) => {
    const l = JSON.parse(r.labels_json) as Record<string, string>;
    const label = [l.agent_name, l.agent_version, l.model_name].filter(Boolean).join(" ") || `Unlabelled (${r.id.slice(4, 12)})`;
    return { run_id: r.id, label, status: r.status.toLowerCase(), env_hash: r.env_hash, report: reports[i] ?? null };
  }));
  return { batch_id: batchId, scenario_id: first.scenario_id, seed: first.seed, variant: first.variant, instruction_style: first.instruction_style, created_at: new Date(first.created_at).toISOString(), runs: runs.length, matrix };
}
