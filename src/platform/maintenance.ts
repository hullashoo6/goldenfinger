import type { Bindings } from "./config.ts";
import { PLANS } from "./entitlements.ts";
import { finalizeRun } from "./runs.ts";

/**
 * Scheduled maintenance (Cloudflare cron trigger, or `npm run maintenance` locally).
 * Bounded batches keep each invocation within free-tier query limits.
 */
export async function runMaintenance(b: Bindings, now = Date.now()) {
  const out = { expired_finalized: 0, stuck_recovered: 0, runs_deleted: 0, anon_workspaces_deleted: 0, sessions_deleted: 0, environments_deleted: 0, rate_windows_deleted: 0, errors: [] as string[] };
  const due = (await b.DB.prepare("SELECT id FROM runs WHERE status IN ('READY','ACTIVE') AND expires_at <= ? ORDER BY expires_at LIMIT 25").bind(now).all<{ id: string }>()).results;
  for (const r of due) {
    try {
      await finalizeRun(b, r.id, "expiry");
      out.expired_finalized++;
    } catch (e) {
      out.errors.push(`${r.id}: ${(e as Error).message}`);
    }
  }
  const stuck = (await b.DB.prepare("SELECT id, ended_by FROM runs WHERE status = 'FINALIZING' AND finalizing_at < ? LIMIT 10").bind(now - 5 * 60_000).all<{ id: string; ended_by: string | null }>()).results;
  for (const r of stuck) {
    try {
      await finalizeRun(b, r.id, r.ended_by === "expiry" ? "expiry" : "operator");
      out.stuck_recovered++;
    } catch (e) {
      out.errors.push(`${r.id}: ${(e as Error).message}`);
    }
  }
  for (const [planId, p] of Object.entries(PLANS)) {
    const cutoff = now - p.retention_days * 86_400_000;
    const r = await b.DB.prepare(
      `DELETE FROM runs WHERE id IN (SELECT r.id FROM runs r JOIN workspaces w ON w.id = r.workspace_id WHERE w.plan = ? AND r.created_at < ? AND r.status NOT IN ('READY','ACTIVE','FINALIZING') LIMIT 200)`,
    ).bind(planId, cutoff).run();
    out.runs_deleted += r.meta.changes;
  }
  out.anon_workspaces_deleted = (await b.DB.prepare("DELETE FROM workspaces WHERE id IN (SELECT id FROM workspaces w WHERE kind = 'anonymous' AND last_seen_at < ? AND NOT EXISTS (SELECT 1 FROM runs r WHERE r.workspace_id = w.id) LIMIT 200)").bind(now - PLANS.anonymous.retention_days * 86_400_000).run()).meta.changes;
  out.sessions_deleted = (await b.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(now).run()).meta.changes;
  out.environments_deleted = (await b.DB.prepare("DELETE FROM environments WHERE env_hash IN (SELECT e.env_hash FROM environments e WHERE NOT EXISTS (SELECT 1 FROM runs r WHERE r.env_hash = e.env_hash) LIMIT 200)").run()).meta.changes;
  out.rate_windows_deleted = (await b.DB.prepare("DELETE FROM rate_limits WHERE window_start < ?").bind(Math.floor(now / 1000) - 7200).run()).meta.changes;
  return out;
}
