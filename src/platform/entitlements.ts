import type { Db } from "../lib/db.ts";

/**
 * Configurable entitlements. Prices are not encoded anywhere in the application; the Developer
 * and Team plans are planned business hypotheses and cannot be selected or purchased yet.
 * Reports are never reduced by plan: every plan gets full findings and evidence.
 */
export type PlanId = "anonymous" | "free" | "developer" | "team";

export interface Entitlements {
  label: string;
  available: boolean;
  runs_per_period: number;
  period: "day" | "month";
  concurrent_runs: number;
  max_runtime_s: number;
  event_budget: number;
  retention_days: number;
  api_access: boolean;
  comparison: boolean;
  exports: boolean;
  seats: number;
}

export const PLANS: Record<PlanId, Entitlements> = {
  anonymous: { label: "Anonymous demo", available: true, runs_per_period: 5, period: "day", concurrent_runs: 1, max_runtime_s: 1800, event_budget: 1500, retention_days: 3, api_access: false, comparison: true, exports: true, seats: 0 },
  free: { label: "Free beta", available: true, runs_per_period: 100, period: "month", concurrent_runs: 10, max_runtime_s: 7200, event_budget: 8000, retention_days: 30, api_access: true, comparison: true, exports: true, seats: 1 }, // 2026-12-09 (decision 36): never below the longest mission's design (the Estate: 7,200 s, 8,000 events)
  developer: { label: "Developer (planned)", available: false, runs_per_period: 1000, period: "month", concurrent_runs: 10, max_runtime_s: 7200, event_budget: 8000, retention_days: 90, api_access: true, comparison: true, exports: true, seats: 1 },
  team: { label: "Team (planned)", available: false, runs_per_period: 5000, period: "month", concurrent_runs: 25, max_runtime_s: 7200, event_budget: 8000, retention_days: 180, api_access: true, comparison: true, exports: true, seats: 10 },
};

export function plan(id: string): Entitlements {
  return PLANS[(id in PLANS ? id : "free") as PlanId];
}

export function periodKey(p: Entitlements, now: number): string {
  const d = new Date(now).toISOString();
  return p.period === "day" ? `d:${d.slice(0, 10)}` : `m:${d.slice(0, 7)}`;
}

export async function usage(db: Db, workspaceId: string, p: Entitlements, now: number) {
  const row = await db.prepare("SELECT count FROM usage_counters WHERE workspace_id = ? AND period = ? AND metric = 'runs'").bind(workspaceId, periodKey(p, now)).first<{ count: number }>();
  const active = await db.prepare("SELECT COUNT(*) AS n FROM runs WHERE workspace_id = ? AND status IN ('CREATED','READY','ACTIVE','FINALIZING')").bind(workspaceId).first<{ n: number }>();
  return { runs_used: row?.count ?? 0, runs_limit: p.runs_per_period, period: p.period, active_runs: active?.n ?? 0, concurrent_limit: p.concurrent_runs };
}

/** Fixed-window rate limiter, atomic in a single statement. Returns false when the limit is hit. */
export async function rateLimit(db: Db, bucket: string, limit: number, windowSeconds: number, now = Date.now()): Promise<boolean> {
  const windowStart = Math.floor(now / (windowSeconds * 1000)) * windowSeconds;
  const r = await db
    .prepare("INSERT INTO rate_limits (bucket, window_start, count) VALUES (?, ?, 1) ON CONFLICT(bucket, window_start) DO UPDATE SET count = count + 1 WHERE count < ?")
    .bind(bucket, windowStart, limit)
    .run();
  return r.meta.changes > 0;
}
