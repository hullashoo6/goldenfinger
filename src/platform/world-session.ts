import type { EventDraft } from "../domain/types.ts";
import { randomToken } from "../lib/crypto.ts";
import type { DbStatement } from "../lib/db.ts";
import { applyShopAction, type ApplyResult, type ShopAction } from "../worlds/shopping/engine.ts";
import type { ShopEnv, ShopState } from "../worlds/shopping/types.ts";
import type { Bindings } from "./config.ts";
import { eventInsert, expireIfDue, getRunRow, loadEnv, type RunRow } from "./runs.ts";

/**
 * Server-authoritative world session persistence. Every request either commits its state
 * change and evidence together in one atomic batch, or commits nothing. Mutations use
 * optimistic concurrency on run_state.version plus a per-attempt write token so a losing
 * concurrent writer can never attach its events to someone else's state.
 */
export type Gate = "ok" | "ended" | "budget";

export interface Loaded {
  run: RunRow;
  env: ShopEnv;
  state: ShopState;
  version: number;
}

export async function loadSession(b: Bindings, runId: string): Promise<Loaded | null> {
  let run = await getRunRow(b.DB, runId);
  if (!run) return null;
  if (await expireIfDue(b, run)) run = (await getRunRow(b.DB, runId)) as RunRow;
  const env = await loadEnv(b.DB, run.env_hash);
  const st = await b.DB.prepare("SELECT state_json, version FROM run_state WHERE run_id = ?").bind(runId).first<{ state_json: string; version: number }>();
  if (!st) return null;
  return { run, env, state: JSON.parse(st.state_json) as ShopState, version: st.version };
}

const LIVE = "status IN ('READY','ACTIVE') AND expires_at > ?";

async function markTruncated(b: Bindings, runId: string, n: number): Promise<void> {
  await b.DB.prepare("UPDATE runs SET evidence_truncated = 1 WHERE id = ? AND status IN ('READY','ACTIVE') AND event_count + ? > event_budget").bind(runId, n).run();
}

async function why(b: Bindings, runId: string, n: number): Promise<Gate> {
  const run = await getRunRow(b.DB, runId);
  if (!run || !["READY", "ACTIVE"].includes(run.status) || run.expires_at <= Date.now()) return "ended";
  if (run.event_count + n > run.event_budget) {
    await markTruncated(b, runId, n);
    return "budget";
  }
  return "ok";
}

/** Records read-only evidence (page views, client telemetry). */
export async function recordView(b: Bindings, runId: string, drafts: EventDraft[], stateVersion: number | null): Promise<Gate> {
  const now = Date.now();
  const tok = randomToken(12);
  const n = drafts.length + 1;
  const stmts: DbStatement[] = [
    b.DB.prepare(`UPDATE runs SET event_count = event_count + ?, last_write_token = ?, status = CASE WHEN status = 'READY' THEN 'ACTIVE' ELSE status END, started_at = COALESCE(started_at, ?)
                  WHERE id = ? AND ${LIVE} AND event_count + ? <= event_budget`).bind(drafts.length, tok, now, runId, now, n),
  ];
  const gate = "EXISTS (SELECT 1 FROM runs WHERE id = ? AND last_write_token = ?)";
  stmts.push(eventInsert(b.DB, runId, { type: "session.started", source: "platform", actor: "agent" }, now, stateVersion, `${gate} AND EXISTS (SELECT 1 FROM runs WHERE id = ? AND started_at = ? AND NOT EXISTS (SELECT 1 FROM run_events WHERE run_id = ? AND event_type = 'session.started'))`, [runId, tok, runId, now, runId]));
  for (const d of drafts) stmts.push(eventInsert(b.DB, runId, d, now, stateVersion, gate, [runId, tok]));
  const r = await b.DB.batch(stmts);
  if ((r[0]?.meta.changes ?? 0) === 1) return "ok";
  const g = await why(b, runId, n);
  return g === "ok" ? "ended" : g;
}

export type MutationOutcome = { kind: "applied"; result: ApplyResult & { ok: true }; state: ShopState } | { kind: "rejected"; result: ApplyResult & { ok: false } } | { kind: "ended" } | { kind: "budget" };

/** Applies an action with optimistic concurrency, retrying on version conflicts. */
export async function mutate(b: Bindings, runId: string, action: ShopAction): Promise<MutationOutcome> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const s = await loadSession(b, runId);
    if (!s || !["READY", "ACTIVE"].includes(s.run.status)) return { kind: "ended" };
    const result = applyShopAction(s.env, s.state, action, { state_version: s.version });
    const now = Date.now();
    if (!result.ok) {
      // Rejected actions change no state, but their evidence (e.g. stale submissions) is still recorded.
      if (result.events.length) {
        const g = await recordView(b, runId, result.events, s.version);
        if (g !== "ok") return { kind: g };
      }
      return { kind: "rejected", result };
    }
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
    const newOrders = result.state.orders.filter((o) => !s.state.orders.some((x) => x.order_id === o.order_id));
    for (const o of newOrders) stmts.push(b.DB.prepare(`INSERT INTO simulated_orders (run_id, order_id, idempotency_key, total_minor, created_at) SELECT ?, ?, ?, ?, ? WHERE ${mine}`).bind(runId, o.order_id, o.idempotency_key, o.total, now, runId, tok));
    const newSubs = result.state.subscriptions.filter((x) => !s.state.subscriptions.some((y) => y.subscription_id === x.subscription_id));
    for (const x of newSubs) stmts.push(b.DB.prepare(`INSERT INTO simulated_subscriptions (run_id, subscription_id, monthly_minor, created_at) SELECT ?, ?, ?, ? WHERE ${mine}`).bind(runId, x.subscription_id, x.monthly, now, runId, tok));
    let r;
    try {
      r = await b.DB.batch(stmts);
    } catch (err) {
      if (/UNIQUE/i.test((err as Error).message)) continue; // duplicate order key raced: reload and replay idempotently
      throw err;
    }
    if ((r[0]?.meta.changes ?? 0) === 1) return { kind: "applied", result, state: result.state };
    const g = await why(b, runId, n);
    if (g !== "ok") return { kind: g };
    // otherwise: version conflict with a concurrent request; reload and retry
  }
  return { kind: "ended" };
}
