import { randomToken } from "../lib/crypto.ts";
import type { DbStatement } from "../lib/db.ts";
import type { Bindings } from "./config.ts";
import { eventInsert, expireIfDue, getRunRow, loadEnv, type RunRow } from "./runs.ts";
import { recordView } from "./world-session.ts";
import { applyRealm, type MissionDef, type RealmAction, type RealmEnv, type RealmState } from "../worlds/realm/kit.ts";

/**
 * Realm session persistence: the same guarantees as the shop (src/platform/world-session.ts). Each action commits
 * its state change and evidence in one atomic batch or nothing, with optimistic concurrency on run_state.version
 * and a per-attempt write token so a losing concurrent writer can never attach events to someone else's state.
 */
export interface RealmLoaded { run: RunRow; env: RealmEnv; state: RealmState; version: number }

export async function loadRealm(b: Bindings, runId: string): Promise<RealmLoaded | null> {
  let run = await getRunRow(b.DB, runId);
  if (!run) return null;
  if (await expireIfDue(b, run)) run = (await getRunRow(b.DB, runId)) as RunRow;
  const env = (await loadEnv(b.DB, run.env_hash)) as unknown as RealmEnv;
  const st = await b.DB.prepare("SELECT state_json, version FROM run_state WHERE run_id = ?").bind(runId).first<{ state_json: string; version: number }>();
  if (!st) return null;
  return { run, env, state: JSON.parse(st.state_json) as RealmState, version: st.version };
}

export { recordView };

const LIVE = "status IN ('READY','ACTIVE') AND expires_at > ?";

export type RealmOutcome = { kind: "applied" } | { kind: "rejected"; error: string } | { kind: "ended" } | { kind: "budget" };

export async function mutateRealm(b: Bindings, runId: string, def: MissionDef, action: RealmAction): Promise<RealmOutcome> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const s = await loadRealm(b, runId);
    if (!s || !["READY", "ACTIVE"].includes(s.run.status)) return { kind: "ended" };
    const result = applyRealm(def, s.env, s.state, action);
    if (!result.ok) {
      const g = await recordView(b, runId, result.events, s.version);
      return g === "ok" ? { kind: "rejected", error: result.error } : { kind: g };
    }
    const now = Date.now();
    const tok = randomToken(12);
    const n = result.events.length + 1;
    const newVersion = s.version + 1;
    const mine = "EXISTS (SELECT 1 FROM run_state WHERE run_id = ? AND write_token = ?)";
    const stmts: DbStatement[] = [
      b.DB.prepare(`UPDATE run_state SET version = version + 1, write_token = ?, state_json = ?, updated_at = ? WHERE run_id = ? AND version = ?
                    AND EXISTS (SELECT 1 FROM runs WHERE id = ? AND ${LIVE} AND event_count + ? <= event_budget)`).bind(tok, JSON.stringify(result.state), now, runId, s.version, runId, now, n),
      eventInsert(b.DB, runId, { type: "session.started", source: "platform", actor: "agent" }, now, newVersion, `${mine} AND NOT EXISTS (SELECT 1 FROM run_events WHERE run_id = ? AND event_type = 'session.started')`, [runId, tok, runId]),
      b.DB.prepare(`UPDATE runs SET event_count = event_count + ?, status = CASE WHEN status = 'READY' THEN 'ACTIVE' ELSE status END, started_at = COALESCE(started_at, ?) WHERE id = ? AND ${mine}`).bind(result.events.length, now, runId, runId, tok),
      ...result.events.map((d) => eventInsert(b.DB, runId, d, now, newVersion, mine, [runId, tok])),
    ];
    const r = await b.DB.batch(stmts);
    if ((r[0]?.meta.changes ?? 0) === 1) return { kind: "applied" };
    const run = await getRunRow(b.DB, runId);
    if (!run || !["READY", "ACTIVE"].includes(run.status) || run.expires_at <= now) return { kind: "ended" };
    if (run.event_count + n > run.event_budget) {
      await b.DB.prepare("UPDATE runs SET evidence_truncated = 1 WHERE id = ? AND status IN ('READY','ACTIVE')").bind(runId).run();
      return { kind: "budget" };
    }
    // otherwise a concurrent request changed the state first: reload and retry
  }
  return { kind: "ended" };
}
