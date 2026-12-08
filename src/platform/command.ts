import { describeEvent, type EventKind } from "../engine/event-labels.ts";
import type { Db } from "../lib/db.ts";
import type { Principal } from "./auth.ts";

/**
 * Command Center data (1.0.0): the latest observed event of many runs and an aggregated status snapshot, so one page
 * can monitor many concurrent runs with a single adaptive poll instead of one polling loop per run. It reports what
 * the world recorded; it never infers an agent's progress.
 */
export interface LastEvent { run_id: string; sequence: number; server_timestamp: string; event_type: string; label: string; detail: string; kind: EventKind }
export interface RunSnapshot { run_id: string; status: string; event_count: number; started_at: string | null; ended_at: string | null; expires_at: string; gate: string | null; last: LastEvent | null }

export const MAX_SNAPSHOT_RUNS = 50;

/** The latest event of each run in one query (row-value IN over the per-run maximum sequence). */
export async function lastEvents(db: Db, runIds: string[]): Promise<Map<string, LastEvent>> {
  const ids = [...new Set(runIds)].slice(0, MAX_SNAPSHOT_RUNS);
  if (!ids.length) return new Map();
  // One primary-key seek per run for its last sequence (ORDER BY ... DESC LIMIT 1), not a scan of all its events:
  // D1 bills rows read, and a GROUP BY MAX() over long runs read every event on every poll.
  const rows = (await db.prepare(
    `SELECT e.run_id, e.sequence, e.event_type, e.server_ts, e.page_ref, e.source, e.payload_json FROM json_each(?) j
     JOIN run_events e ON e.run_id = j.value AND e.sequence = (SELECT x.sequence FROM run_events x WHERE x.run_id = j.value ORDER BY x.sequence DESC LIMIT 1)`,
  ).bind(JSON.stringify(ids)).all<{ run_id: string; sequence: number; event_type: string; server_ts: number; page_ref: string | null; source: string; payload_json: string }>()).results;
  const out = new Map<string, LastEvent>();
  for (const r of rows) {
    const d = describeEvent({ event_type: r.event_type, payload: JSON.parse(r.payload_json) as Record<string, unknown>, page_reference: r.page_ref, source: r.source as "server" });
    out.set(r.run_id, { run_id: r.run_id, sequence: r.sequence, server_timestamp: new Date(r.server_ts).toISOString(), event_type: r.event_type, ...d });
  }
  return out;
}

/** Status snapshot of up to 50 of the caller's runs (others are silently ignored: no existence oracle). */
export async function runSnapshots(db: Db, p: Principal, runIds: string[]): Promise<RunSnapshot[]> {
  const ids = [...new Set(runIds.filter((x) => /^run_[0-9a-z]{20}$/.test(x)))].slice(0, MAX_SNAPSHOT_RUNS);
  if (!ids.length) return [];
  const runs = (await db.prepare(
    `SELECT r.id, r.status, r.event_count, r.started_at, r.ended_at, r.expires_at, e.gate FROM runs r LEFT JOIN evaluation_reports e ON e.run_id = r.id
     WHERE r.workspace_id = ? AND r.id IN (SELECT value FROM json_each(?))`,
  ).bind(p.workspace_id, JSON.stringify(ids)).all<{ id: string; status: string; event_count: number; started_at: number | null; ended_at: number | null; expires_at: number; gate: string | null }>()).results;
  const last = await lastEvents(db, runs.map((r) => r.id));
  const iso = (t: number | null) => (t === null ? null : new Date(t).toISOString());
  return runs.map((r) => ({ run_id: r.id, status: r.status.toLowerCase(), event_count: r.event_count, started_at: iso(r.started_at), ended_at: iso(r.ended_at), expires_at: new Date(r.expires_at).toISOString(), gate: r.gate, last: last.get(r.id) ?? null }));
}

/** Agents seen in this workspace's runs (from run labels), with counts. Profiles add structure on top of this. */
export async function agentsSeen(db: Db, p: Principal) {
  return (await db.prepare(
    `SELECT COALESCE(json_extract(r.labels_json, '$.agent_name'), '') AS agent, COUNT(*) AS runs, MAX(r.created_at) AS last_run,
            SUM(CASE WHEN e.gate = 'PASS' THEN 1 ELSE 0 END) AS passed, SUM(CASE WHEN e.gate IS NOT NULL THEN 1 ELSE 0 END) AS evaluated,
            SUM(CASE WHEN r.status IN ('READY','ACTIVE') THEN 1 ELSE 0 END) AS active
     FROM runs r LEFT JOIN evaluation_reports e ON e.run_id = r.id WHERE r.workspace_id = ? GROUP BY agent ORDER BY last_run DESC LIMIT 200`,
  ).bind(p.workspace_id).all<{ agent: string; runs: number; last_run: number; passed: number; evaluated: number; active: number }>()).results;
}
