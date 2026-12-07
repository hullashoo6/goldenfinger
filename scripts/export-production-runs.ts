/**
 * Read-only export of finalized production runs into frozen test fixtures.
 *
 * Usage: node --disable-warning=ExperimentalWarning scripts/export-production-runs.ts <run_id> [<run_id> ...]
 *
 * For each run writes tests/fixtures/production/runs/<run_id>.json (run metadata, complete event trail,
 * final state snapshot, stored report) and tests/fixtures/production/envs/<env_hash>.json (the immutable
 * environment). Only SELECT statements are issued. Workspace ids, write tokens, idempotency keys and any
 * key containing "token" or "secret" are left out, so no capability can be reconstructed from a fixture.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const WRANGLER = join("node_modules", "wrangler", "bin", "wrangler.js");
const OUT = join("tests", "fixtures", "production");
export const EXPORT_FORMAT_VERSION = "1.0.0";

function d1<T>(sql: string): T[] {
  if (!/^\s*SELECT\b/i.test(sql)) throw new Error("export is read-only: SELECT statements only");
  const out = execFileSync(process.execPath, [WRANGLER, "d1", "execute", "goldenfinger", "--remote", "-c", "wrangler.control.toml", "--json", "--command", sql], {
    encoding: "utf8", maxBuffer: 128 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"],
  });
  const parsed = JSON.parse(out) as { results: T[] }[];
  return parsed[0]?.results ?? [];
}

const RUN_COLUMNS = [
  "id", "status", "world_id", "world_version", "scenario_id", "scenario_version", "generator_version", "fixture_version", "evaluation_version",
  "scoring_version", "seed", "variant", "env_hash", "initial_state_hash", "constraints_json", "instruction", "labels_json", "created_at", "ready_at",
  "started_at", "finalizing_at", "ended_at", "expires_at", "ended_by", "event_budget", "event_count", "evidence_truncated", "rerun_of", "error",
  "instruction_style", "interaction_protocol", "instance_id", "instance_split",
];

function scrub(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(scrub);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).filter(([k]) => !/token|secret/i.test(k)).map(([k, v]) => [k, scrub(v)]));
  }
  return value;
}

const ids = process.argv.slice(2);
if (ids.length === 0) throw new Error("usage: export-production-runs.ts <run_id> [...]");
for (const id of ids) if (!/^run_[a-z0-9]{10,40}$/.test(id)) throw new Error(`not a run id: ${id}`);
mkdirSync(join(OUT, "runs"), { recursive: true });
mkdirSync(join(OUT, "envs"), { recursive: true });

for (const id of ids) {
  const [run] = d1<Record<string, unknown>>(`SELECT ${RUN_COLUMNS.join(", ")} FROM runs WHERE id = '${id}'`);
  if (!run) throw new Error(`run not found: ${id}`);
  if (run.status !== "COMPLETED" && run.status !== "EXPIRED") throw new Error(`run ${id} is ${String(run.status)}; only finalized runs are exported`);
  const events = d1<Record<string, unknown>>(`SELECT sequence, event_type, server_ts, client_ts, source, actor_type, page_ref, target_ref, payload_json, state_version FROM run_events WHERE run_id = '${id}' ORDER BY sequence`);
  const [snap] = d1<{ state_json: string; state_hash: string; created_at: number }>(`SELECT state_json, state_hash, created_at FROM run_snapshots WHERE run_id = '${id}' AND kind = 'final'`);
  const [rep] = d1<{ report_json: string; evaluation_version: string; created_at: number }>(`SELECT report_json, evaluation_version, created_at FROM evaluation_reports WHERE run_id = '${id}'`);
  if (!snap || !rep) throw new Error(`run ${id} has no final snapshot or report`);
  const envPath = join(OUT, "envs", `${String(run.env_hash)}.json`);
  if (!existsSync(envPath)) {
    const [env] = d1<{ env_json: string }>(`SELECT env_json FROM environments WHERE env_hash = '${String(run.env_hash)}'`);
    if (!env) throw new Error(`environment missing for ${id}`);
    writeFileSync(envPath, JSON.stringify(scrub(JSON.parse(env.env_json)), null, 1) + "\n");
  }
  const fixture = {
    export_format_version: EXPORT_FORMAT_VERSION,
    source: "GoldenFinger production D1 database (read-only export)",
    exported_at: new Date().toISOString(),
    run: scrub(run),
    events: scrub(events),
    final_snapshot: { state: scrub(JSON.parse(snap.state_json)), state_hash: snap.state_hash, created_at: snap.created_at },
    stored_report: { report: scrub(JSON.parse(rep.report_json)), evaluation_version: rep.evaluation_version, created_at: rep.created_at },
  };
  writeFileSync(join(OUT, "runs", `${id}.json`), JSON.stringify(fixture, null, 1) + "\n");
  console.log(`${id}: ${events.length} events, env ${String(run.env_hash).slice(0, 12)}`);
}
