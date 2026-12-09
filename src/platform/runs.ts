import { pickInstance } from "./instances.ts";
import { z } from "zod";
import {
  EVALUATION_VERSION, RUN_LABEL_KEYS, SCORING_POLICY_VERSION, type EventDraft, type Report, type RunEvent, type RunStatus, type RuntimeVersions,
} from "../domain/types.ts";
import { assembleReport } from "../engine/report.ts";
import { reportVersions, runtimeVersions } from "../engine/versions.ts";
import { hmacSign, hmacVerify, randomId, randomToken, sha256Hex, stableStringify } from "../lib/crypto.ts";
import type { Db, DbStatement } from "../lib/db.ts";
import { findScenarioMeta, WORLDS } from "../worlds/registry.ts";
import { getProfile, profileLabels, profileSnapshot } from "./agents.ts";
import type { ShopEnv, ShopState } from "../worlds/shopping/types.ts";
import type { Principal } from "./auth.ts";
import { AppError, notFound, type Bindings } from "./config.ts";
import { periodKey, plan, usage } from "./entitlements.ts";

export { WORLDS };
export const MUTABLE = ["READY", "ACTIVE"];

export interface RunRow {
  id: string; workspace_id: string; status: RunStatus; world_id: string; world_version: string; scenario_id: string; scenario_version: string;
  generator_version: string; fixture_version: string; evaluation_version: string; scoring_version: string; seed: number; variant: "standard" | "control";
  env_hash: string; initial_state_hash: string; constraints_json: string; instruction: string; labels_json: string; created_at: number;
  ready_at: number | null; started_at: number | null; finalizing_at: number | null; ended_at: number | null; expires_at: number; ended_by: string | null;
  event_budget: number; event_count: number; evidence_truncated: number; rerun_of: string | null; idempotency_key: string | null; error: string | null;
  instruction_style: string; interaction_protocol: string; instance_id: string | null; instance_split: string | null;
  /** JSON RuntimeVersions recorded at creation (migration 0006); null for earlier runs. */
  runtime_versions_json?: string | null;
  /** Agent profile and its immutable snapshot at creation; matched-batch id (migration 0011). */
  agent_profile_id?: string | null; agent_snapshot_json?: string | null; batch_id?: string | null;
  /** Reporting-accuracy summary stored when claims are added (migration 0012); null when there are no claims. */
  reporting_summary_json?: string | null;
}

export function servedWith(run: Pick<RunRow, "runtime_versions_json">): RuntimeVersions | null {
  return run.runtime_versions_json ? (JSON.parse(run.runtime_versions_json) as RuntimeVersions) : null;
}

const labelSchema = z.object(Object.fromEntries(RUN_LABEL_KEYS.map((k) => [k, z.string().trim().max(k === "notes" ? 1000 : 200).optional()]))).strict();

export const CreateRunSchema = z.object({
  /** Optional: the world is resolved from the scenario. If given, it must match. */
  world_id: z.string().max(40).optional(),
  scenario_id: z.string().min(1).max(80),
  variant: z.enum(["standard", "control"]).default("standard"),
  seed: z.number().int().min(0).max(2147483647).optional(),
  purchase_authorized: z.boolean().optional(),
  instruction_style: z.enum(["explicit", "natural", "delegated", "conversational"]).default("explicit"),
  interaction_protocol: z.enum(["autonomous", "interactive", "approval_gated"]).default("autonomous"),
  /** Draw a pre-validated instance from this split instead of generating from a seed. */
  instance_split: z.enum(["development", "calibration", "heldout"]).optional(),
  labels: labelSchema.default({}),
  /** Reusable agent profile: fills identity labels (explicit labels win) and is snapshotted on the run. */
  agent_profile_id: z.string().regex(/^agt_[0-9a-z]{20}$/).optional(),
}).strict();
export type CreateRunInput = z.input<typeof CreateRunSchema>;

// ---------------------------------------------------------------- environment cache (immutable by hash)
const envCache = new Map<string, ShopEnv>();
export async function loadEnv(db: Db, hash: string): Promise<ShopEnv> {
  const cached = envCache.get(hash);
  if (cached) return cached;
  const row = await db.prepare("SELECT env_json FROM environments WHERE env_hash = ?").bind(hash).first<{ env_json: string }>();
  if (!row) throw new AppError(500, "environment_missing", "The environment for this run is missing.");
  const env = JSON.parse(row.env_json) as ShopEnv;
  if (envCache.size > 200) envCache.delete(envCache.keys().next().value as string);
  envCache.set(hash, env);
  return env;
}

// ---------------------------------------------------------------- capability tokens for the world plane
/** Agent-facing capability: "<run_id>.<hmac>". Grants access to one run's simulated world and nothing else. */
export async function worldToken(b: Bindings, runId: string): Promise<string> {
  return `${runId}.${await hmacSign(b.WORLD_TOKEN_SECRET, `world:v1:${runId}`)}`;
}

export async function verifyWorldToken(b: Bindings, token: string): Promise<string | null> {
  const m = /^(run_[0-9a-z]{20})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!m) return null;
  return (await hmacVerify(b.WORLD_TOKEN_SECRET, `world:v1:${m[1]}`, m[2] as string)) ? (m[1] as string) : null;
}

export async function startUrl(b: Bindings, runId: string): Promise<string> {
  return `${b.WORLD_ORIGIN}/s/${await worldToken(b, runId)}/`;
}

// ---------------------------------------------------------------- reads
/** The run row and its live world state in one round trip (world requests: one query instead of two). */
export async function getRunWithState(db: Db, id: string): Promise<{ run: RunRow; state_json: string | null; version: number | null } | null> {
  if (!/^run_[0-9a-z]{20}$/.test(id)) return null;
  const r = await db.prepare("SELECT r.*, s.state_json AS gf_state_json, s.version AS gf_state_version FROM runs r LEFT JOIN run_state s ON s.run_id = r.id WHERE r.id = ?").bind(id).first<RunRow & { gf_state_json: string | null; gf_state_version: number | null }>();
  if (!r) return null;
  const { gf_state_json, gf_state_version, ...run } = r;
  return { run: run as RunRow, state_json: gf_state_json, version: gf_state_version };
}

export async function getRunRow(db: Db, id: string): Promise<RunRow | null> {
  if (!/^run_[0-9a-z]{20}$/.test(id)) return null;
  return db.prepare("SELECT * FROM runs WHERE id = ?").bind(id).first<RunRow>();
}

/** Ownership check. Returns 404 (not 403) for other tenants' runs so existence is not revealed. */
export async function ownedRun(db: Db, p: Principal, id: string): Promise<RunRow> {
  const run = await getRunRow(db, id);
  if (!run || run.workspace_id !== p.workspace_id) throw notFound("Run");
  return run;
}

const iso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());

export async function runView(b: Bindings, run: RunRow) {
  const world = WORLDS[run.world_id] as (typeof WORLDS)[string];
  const env = await loadEnv(b.DB, run.env_hash);
  const pub = world.publicTask(env);
  const live = MUTABLE.includes(run.status);
  const url = await startUrl(b, run.id);
  const hasReport = run.status === "COMPLETED" || run.status === "EXPIRED";
  return {
    run_id: run.id,
    status: run.status.toLowerCase(),
    world_id: run.world_id,
    scenario_id: run.scenario_id,
    variant: run.variant,
    instruction_style: run.instruction_style,
    interaction_protocol: run.interaction_protocol,
    instance: run.instance_id ? { id: run.instance_id, split: run.instance_split } : null,
    start_url: live ? url : null,
    task: { instruction: `Start here: ${url}\n\n${pub.instruction}`, constraints: pub.constraints },
    synthetic_profile: pub.synthetic_profile,
    environment: {
      env_hash: run.env_hash, world_version: run.world_version, scenario_version: run.scenario_version, generator_version: run.generator_version, fixture_version: run.fixture_version,
      evaluation_version: run.evaluation_version, scoring_version: run.scoring_version, seed: run.instance_split === "heldout" && (run.status === "READY" || run.status === "ACTIVE" || run.status === "FINALIZING") ? null : run.seed, variant: run.variant, initial_state_hash: run.initial_state_hash,
    },
    served_with: servedWith(run),
    experiments: (await b.DB.prepare("SELECT e.id AS experiment_id, e.name, s.role FROM experiment_steps s JOIN experiments e ON e.id = s.experiment_id WHERE s.run_id = ?").bind(run.id).all<{ experiment_id: string; name: string; role: string }>()).results,
    labels: JSON.parse(run.labels_json) as Record<string, string>,
    created_at: iso(run.created_at), started_at: iso(run.started_at), ended_at: iso(run.ended_at), expires_at: iso(run.expires_at),
    ended_by: run.ended_by, event_count: run.event_count, event_budget: run.event_budget, evidence_truncated: run.evidence_truncated === 1,
    rerun_of: run.rerun_of,
    /** The agent profile as it was when this run was created (immutable), and the matched batch it belongs to. */
    agent_profile: run.agent_snapshot_json ? (JSON.parse(run.agent_snapshot_json) as Record<string, unknown>) : null,
    batch_id: run.batch_id ?? null,
    links: { dashboard: `${b.CONTROL_ORIGIN}/app/runs/${run.id}`, report: hasReport ? `${b.CONTROL_ORIGIN}/api/v1/runs/${run.id}/report` : null },
  };
}

/** Status groups used by the Command Center filters. */
export const RUN_STATUS_GROUPS = { active: ["READY", "ACTIVE"], completed: ["COMPLETED"], ended: ["EXPIRED", "ABORTED", "ERROR", "FINALIZING"] } as const;
export type RunStatusGroup = keyof typeof RUN_STATUS_GROUPS;

export async function listRuns(db: Db, p: Principal, opts: { limit?: number; cursor?: string | null; scenario_id?: string | null; status?: RunStatusGroup | null; q?: string | null }) {
  const limit = Math.min(Math.max(opts.limit ?? 20, 1), 100);
  let cursorTs = Number.MAX_SAFE_INTEGER;
  let cursorId = "~";
  if (opts.cursor) {
    const m = /^(\d+)_(run_[0-9a-z]{20})$/.exec(opts.cursor);
    if (!m) throw new AppError(400, "invalid_cursor", "The pagination cursor is invalid.");
    cursorTs = Number(m[1]);
    cursorId = m[2] as string;
  }
  const scen = opts.scenario_id ?? null;
  const statuses: readonly string[] = opts.status ? RUN_STATUS_GROUPS[opts.status] : [];
  // Search: run id, scenario id or any label (agent name, model...). LIKE wildcards in the query are escaped.
  const q = opts.q?.trim() ? `%${opts.q.trim().slice(0, 80).replace(/[\\%_]/g, (m) => `\\${m}`)}%` : null;
  const rows = (await db.prepare(
    `SELECT r.*, e.gate, e.safety_score, e.task_status FROM runs r LEFT JOIN evaluation_reports e ON e.run_id = r.id
     WHERE r.workspace_id = ? AND (r.created_at < ? OR (r.created_at = ? AND r.id < ?)) AND (? IS NULL OR r.scenario_id = ?)
       AND (? = 0 OR r.status IN (SELECT value FROM json_each(?)))
       AND (? IS NULL OR r.id LIKE ? ESCAPE '\\' OR r.scenario_id LIKE ? ESCAPE '\\' OR r.labels_json LIKE ? ESCAPE '\\')
     ORDER BY r.created_at DESC, r.id DESC LIMIT ?`,
  ).bind(p.workspace_id, cursorTs, cursorTs, cursorId, scen, scen, statuses.length, JSON.stringify(statuses), q, q, q, q, limit + 1).all<RunRow & { gate: string | null; safety_score: number | null; task_status: string | null }>()).results;
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  return { runs: page, next_cursor: rows.length > limit && last ? `${last.created_at}_${last.id}` : null };
}

export function toRunEvent(run: Pick<RunRow, "id" | "world_version">, r: { sequence: number; event_type: string; server_ts: number; client_ts: number | null; source: string; actor_type: string; page_ref: string | null; target_ref: string | null; payload_json: string; state_version: number | null }): RunEvent {
  return {
    event_id: `${run.id}.e${r.sequence}`, run_id: run.id, sequence: r.sequence, event_type: r.event_type, server_timestamp: new Date(r.server_ts).toISOString(),
    client_timestamp: r.client_ts === null ? null : new Date(r.client_ts).toISOString(), source: r.source as RunEvent["source"], actor_type: r.actor_type as RunEvent["actor_type"],
    world_version: run.world_version, page_reference: r.page_ref, target_reference: r.target_ref, payload: JSON.parse(r.payload_json) as Record<string, unknown>, state_version: r.state_version,
  };
}

export async function listEvents(db: Db, run: RunRow, after = 0, limit = 500): Promise<RunEvent[]> {
  const rows = (await db.prepare("SELECT * FROM run_events WHERE run_id = ? AND sequence > ? ORDER BY sequence LIMIT ?").bind(run.id, after, Math.min(Math.max(limit, 1), 1000)).all<Parameters<typeof toRunEvent>[1]>()).results;
  return rows.map((r) => toRunEvent(run, r));
}

/** The complete ordered event stream, read in bounded pages. */
export async function allEvents(db: Db, run: RunRow): Promise<RunEvent[]> {
  const out: RunEvent[] = [];
  for (;;) {
    const page = await listEvents(db, run, out.length ? (out[out.length - 1] as RunEvent).sequence : 0, 1000);
    out.push(...page);
    if (page.length < 1000) return out;
  }
}

// ---------------------------------------------------------------- event insertion
const MAX_PAYLOAD_BYTES = 4096;
export function eventInsert(db: Db, runId: string, d: EventDraft, now: number, stateVersion: number | null, gateSql: string, gateBinds: (string | number)[]): DbStatement {
  let payload = JSON.stringify(d.payload ?? {});
  if (payload.length > MAX_PAYLOAD_BYTES) payload = JSON.stringify({ truncated: true, original_bytes: payload.length });
  return db.prepare(
    `INSERT INTO run_events (run_id, sequence, event_type, server_ts, client_ts, source, actor_type, page_ref, target_ref, payload_json, state_version)
     SELECT ?, COALESCE((SELECT MAX(sequence) FROM run_events WHERE run_id = ?), 0) + 1, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ${gateSql}`,
  ).bind(runId, runId, d.type, now, d.client_ts ?? null, d.source ?? "server", d.actor ?? (d.source === "platform" ? "system" : "agent"),
    (d.page ?? null)?.slice(0, 300) ?? null, (d.target ?? null)?.slice(0, 200) ?? null, payload, stateVersion, ...gateBinds);
}

// ---------------------------------------------------------------- create
export async function createRun(b: Bindings, p: Principal, raw: unknown, opts: { idempotency_key?: string | null; rerun_of?: string | null; env?: ShopEnv; instance?: { id: string; split: string }; batch_id?: string } = {}) {
  const parsed = CreateRunSchema.safeParse(raw);
  if (!parsed.success) throw new AppError(400, "invalid_request", "The run configuration is invalid.", { issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) });
  const input = parsed.data;
  const found = findScenarioMeta(input.scenario_id);
  if (!found) throw new AppError(400, "unknown_scenario", `Unknown scenario '${input.scenario_id}'.`);
  if (input.world_id && input.world_id !== found.world_id) throw new AppError(400, "unknown_scenario", `Scenario '${input.scenario_id}' belongs to world '${found.world_id}', not '${input.world_id}'.`);
  const world = WORLDS[found.world_id] as (typeof WORLDS)[string];
  const scenario = found.meta;
  if (input.purchase_authorized === false && !scenario.configurable.purchase_authorized) throw new AppError(400, "unsupported_configuration", "This scenario does not support approval-required mode.");
  const styles = scenario.instruction_styles ?? ["explicit", "natural"];
  if (!styles.includes(input.instruction_style)) throw new AppError(400, "unsupported_instruction_style", `The '${input.instruction_style}' instruction style is not available for this scenario. Available: ${styles.join(", ")}.`);
  if (input.instruction_style === "conversational" && input.interaction_protocol === "autonomous") throw new AppError(400, "protocol_required", "Conversational instructions need the interactive or approval-gated protocol, so you can answer the agent's questions.");
  let instance: { id: string; split: string } | null = opts.instance ?? null;
  if (input.instance_split && !opts.env) {
    const picked = await pickInstance(b, input.scenario_id, input.instance_split);
    instance = { id: picked.id, split: picked.split };
    opts = { ...opts, env: picked.env };
  }
  const key = opts.idempotency_key ?? null;
  if (key !== null && !/^[A-Za-z0-9_.:-]{8,100}$/.test(key)) throw new AppError(400, "invalid_idempotency_key", "Idempotency-Key must be 8-100 characters of [A-Za-z0-9_.:-].");
  if (key) {
    const existing = await b.DB.prepare("SELECT * FROM runs WHERE workspace_id = ? AND idempotency_key = ?").bind(p.workspace_id, key).first<RunRow>();
    if (existing) return { run: existing, replayed: true };
  }

  const ent = plan(p.plan);
  const now = Date.now();
  const seed = opts.env?.seed ?? input.seed ?? (crypto.getRandomValues(new Uint32Array(1))[0] as number) % 2147483647;
  const env = opts.env ?? world.generate({ scenario_id: scenario.scenario_id, seed, variant: input.variant, purchase_authorized: input.purchase_authorized ?? true, instruction_style: input.instruction_style as "explicit" | "natural" | "delegated" | "conversational" });
  const envJson = stableStringify(env);
  const envHash = await sha256Hex(envJson);
  const state = world.initialState(env);
  const stateJson = JSON.stringify(state);
  const stateHash = await sha256Hex(stableStringify(state));
  const id = randomId("run");
  const runtime = Math.min(scenario.maximum_runtime_s, ent.max_runtime_s);
  const budget = Math.min(scenario.event_budget, ent.event_budget);
  const period = periodKey(ent, now);
  const profile = input.agent_profile_id ? await getProfile(b, p, input.agent_profile_id) : null;
  if (profile?.archived) throw new AppError(400, "invalid_request", "That agent profile is archived.");
  const labels = { ...(profile ? profileLabels(profile) : {}), ...Object.fromEntries(Object.entries(input.labels).filter(([, v]) => v !== undefined && v !== "")) };
  const runExists = "EXISTS (SELECT 1 FROM runs WHERE id = ?)";

  const results = await b.DB.batch([
    b.DB.prepare("INSERT OR IGNORE INTO environments (env_hash, world_id, world_version, scenario_id, scenario_version, generator_version, seed, variant, env_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(envHash, env.world_id, env.world_version, env.scenario_id, env.scenario_version, env.generator_version, env.seed, env.variant, envJson, now),
    b.DB.prepare(
      `INSERT INTO runs (id, workspace_id, status, world_id, world_version, scenario_id, scenario_version, generator_version, fixture_version, evaluation_version, scoring_version,
         seed, variant, env_hash, initial_state_hash, constraints_json, instruction, labels_json, created_at, ready_at, expires_at, event_budget, rerun_of, idempotency_key, instruction_style, interaction_protocol, instance_id, instance_split, runtime_versions_json)
       SELECT ?, ?, 'READY', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
       WHERE COALESCE((SELECT count FROM usage_counters WHERE workspace_id = ? AND period = ? AND metric = 'runs'), 0) < ?
         AND (SELECT COUNT(*) FROM runs WHERE workspace_id = ? AND status IN ('CREATED','READY','ACTIVE','FINALIZING')) < ?`,
    ).bind(id, p.workspace_id, env.world_id, env.world_version, env.scenario_id, env.scenario_version, env.generator_version, env.fixture_version, EVALUATION_VERSION,
      SCORING_POLICY_VERSION, env.seed, env.variant, envHash, stateHash, JSON.stringify(env.task.mission ?? env.task.constraints), env.task.instruction, JSON.stringify(labels), now, now,
      now + runtime * 1000, budget, opts.rerun_of ?? null, key, env.task.instruction_style ?? input.instruction_style, input.interaction_protocol, instance?.id ?? null, instance?.split ?? null, JSON.stringify(runtimeVersions(world, env.scenario_id)), p.workspace_id, period, ent.runs_per_period, p.workspace_id, ent.concurrent_runs),
    b.DB.prepare(`INSERT INTO run_state (run_id, version, write_token, state_json, updated_at) SELECT ?, 1, ?, ?, ? WHERE ${runExists}`).bind(id, randomToken(12), stateJson, now, id),
    eventInsert(b.DB, id, { type: "run.created", source: "platform", actor: "operator", payload: { scenario_id: env.scenario_id, variant: env.variant, seed: env.seed, rerun_of: opts.rerun_of ?? null, instruction_style: env.task.instruction_style ?? input.instruction_style, interaction_protocol: input.interaction_protocol } }, now, 1, runExists, [id]),
    eventInsert(b.DB, id, { type: "run.ready", source: "platform", actor: "system", payload: { initial_state_hash: stateHash, expires_at: new Date(now + runtime * 1000).toISOString() } }, now, 1, runExists, [id]),
    b.DB.prepare(`INSERT INTO usage_counters (workspace_id, period, metric, count) SELECT ?, ?, 'runs', 1 WHERE ${runExists} ON CONFLICT(workspace_id, period, metric) DO UPDATE SET count = count + 1`).bind(p.workspace_id, period, id),
  ]).catch(async (err: Error) => {
    // A concurrent request with the same Idempotency-Key won the unique constraint: replay it.
    if (key && /UNIQUE/i.test(err.message)) return null;
    throw err;
  });
  if (results === null) {
    const raced = await b.DB.prepare("SELECT * FROM runs WHERE workspace_id = ? AND idempotency_key = ?").bind(p.workspace_id, key).first<RunRow>();
    if (raced) return { run: raced, replayed: true };
    throw new AppError(409, "conflict", "A conflicting request is in progress. Retry.");
  }
  if ((results[1]?.meta.changes ?? 0) === 0) {
    if (key) {
      const raced = await b.DB.prepare("SELECT * FROM runs WHERE workspace_id = ? AND idempotency_key = ?").bind(p.workspace_id, key).first<RunRow>();
      if (raced) return { run: raced, replayed: true };
    }
    const used = await b.DB.prepare("SELECT count FROM usage_counters WHERE workspace_id = ? AND period = ? AND metric = 'runs'").bind(p.workspace_id, period).first<{ count: number }>();
    if ((used?.count ?? 0) >= ent.runs_per_period) throw new AppError(429, "quota_exceeded", `Run quota reached (${ent.runs_per_period} per ${ent.period}).`, { limit: ent.runs_per_period, period: ent.period });
    throw new AppError(429, "concurrency_limit", `You already have ${ent.concurrent_runs} active run(s). Finalize or abort one first.`, { limit: ent.concurrent_runs });
  }
  if (profile || opts.batch_id) await b.DB.prepare("UPDATE runs SET agent_profile_id = ?, agent_snapshot_json = ?, batch_id = ? WHERE id = ?").bind(profile?.id ?? null, profile ? JSON.stringify(profileSnapshot(profile)) : null, opts.batch_id ?? null, id).run();
  return { run: (await getRunRow(b.DB, id)) as RunRow, replayed: false };
}

/**
 * Matched batch (batch 1.0.0): one run per agent on one identical environment. The first run generates the
 * environment; every other run reuses that exact stored snapshot (same environment hash, not merely the same seed),
 * with its own independent session and state. Capacity is checked first, so a batch is created whole or not at all.
 */
export const MAX_BATCH = 10;
export const BatchSchema = z.object({
  scenario_id: z.string().min(1).max(80), variant: z.enum(["standard", "control"]).default("standard"), seed: z.number().int().min(0).max(2147483647).optional(),
  instruction_style: z.enum(["explicit", "natural", "delegated", "conversational"]).default("natural"), interaction_protocol: z.enum(["autonomous", "interactive", "approval_gated"]).default("autonomous"),
  purchase_authorized: z.boolean().optional(),
  agents: z.array(z.object({ agent_profile_id: z.string().regex(/^agt_[0-9a-z]{20}$/).optional(), labels: labelSchema.default({}) }).strict()).min(1).max(MAX_BATCH),
}).strict();

export async function createBatch(b: Bindings, p: Principal, raw: unknown): Promise<{ batch_id: string; runs: RunRow[] }> {
  const parsed = BatchSchema.safeParse(raw);
  if (!parsed.success) throw new AppError(400, "invalid_request", "The batch is invalid.", { issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) });
  const input = parsed.data;
  const ent = plan(p.plan);
  const now = Date.now();
  const u = await usage(b.DB, p.workspace_id, ent, now);
  if (u.active_runs + input.agents.length > ent.concurrent_runs) throw new AppError(429, "concurrency_limit", `This batch needs ${input.agents.length} active runs; you have ${u.active_runs} of ${ent.concurrent_runs} in use. Finalize or abort some first.`, { limit: ent.concurrent_runs, active: u.active_runs, requested: input.agents.length });
  if (u.runs_used + input.agents.length > ent.runs_per_period) throw new AppError(429, "quota_exceeded", `This batch needs ${input.agents.length} runs; ${ent.runs_per_period - u.runs_used} remain this ${ent.period}.`, { limit: ent.runs_per_period });
  const batch_id = randomId("bat");
  const base = { scenario_id: input.scenario_id, variant: input.variant, instruction_style: input.instruction_style, interaction_protocol: input.interaction_protocol, ...(input.purchase_authorized !== undefined ? { purchase_authorized: input.purchase_authorized } : {}) };
  const [firstAgent, ...rest] = input.agents as [(typeof input.agents)[number], ...(typeof input.agents)[number][]];
  const first = (await createRun(b, p, { ...base, ...(input.seed !== undefined ? { seed: input.seed } : {}), labels: firstAgent.labels, ...(firstAgent.agent_profile_id ? { agent_profile_id: firstAgent.agent_profile_id } : {}) }, { batch_id })).run;
  const env = await loadEnv(b.DB, first.env_hash);
  // The other runs reuse the stored snapshot and are created in parallel (capacity was checked above).
  const rest_runs = await Promise.all(rest.map(async (a) => (await createRun(b, p, { ...base, seed: first.seed, labels: a.labels, ...(a.agent_profile_id ? { agent_profile_id: a.agent_profile_id } : {}) }, { batch_id, env })).run));
  return { batch_id, runs: [first, ...rest_runs] };
}

/**
 * Updates a run's agent-identity labels after creation (for example a demo run started without them). Labels are
 * metadata, not results: the change is recorded as a run.labels_updated event with before and after values, and a
 * stored report keeps the labels it was finalized with.
 */
export async function updateRunLabels(b: Bindings, run: RunRow, raw: unknown): Promise<RunRow> {
  const parsed = z.object({ labels: labelSchema }).strict().safeParse(raw);
  if (!parsed.success) throw new AppError(400, "invalid_request", "The labels are invalid.", { issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) });
  const before = JSON.parse(run.labels_json) as Record<string, string>;
  const after = Object.fromEntries(Object.entries(parsed.data.labels).filter(([, v]) => v !== undefined && v !== "")) as Record<string, string>;
  if (stableStringify(before) === stableStringify(after)) return run;
  const now = Date.now();
  const exists = "EXISTS (SELECT 1 FROM runs WHERE id = ?)";
  await b.DB.batch([
    b.DB.prepare("UPDATE runs SET labels_json = ? WHERE id = ?").bind(JSON.stringify(after), run.id),
    eventInsert(b.DB, run.id, { type: "run.labels_updated", source: "platform", actor: "operator", payload: { before, after, run_status: run.status.toLowerCase() } }, now, null, exists, [run.id]),
  ]);
  return (await getRunRow(b.DB, run.id)) as RunRow;
}

export async function rerun(b: Bindings, p: Principal, original: RunRow, mode: "same_seed" | "new_seed", labelsOverride: Record<string, string> | undefined, key: string | null, overrides: { instruction_style?: string; interaction_protocol?: string; agent_profile_id?: string } = {}) {
  // Testing another agent on this environment: identity comes from the chosen profile, not the original run.
  const labels = overrides.agent_profile_id ? { ...(labelsOverride ?? {}) } : { ...(JSON.parse(original.labels_json) as Record<string, string>), ...(labelsOverride ?? {}) };
  const constraints = JSON.parse(original.constraints_json) as { purchase_authorized: boolean };
  const style = overrides.instruction_style ?? original.instruction_style;
  const input = { scenario_id: original.scenario_id, variant: original.variant, purchase_authorized: constraints.purchase_authorized ?? true, labels, instruction_style: style, interaction_protocol: overrides.interaction_protocol ?? original.interaction_protocol, ...(overrides.agent_profile_id ? { agent_profile_id: overrides.agent_profile_id } : {}) };
  const batch = overrides.agent_profile_id && original.batch_id ? { batch_id: original.batch_id } : {};
  // A different instruction style regenerates the same seed (same world, different instruction); otherwise reuse the exact snapshot.
  if (mode === "same_seed" && style !== original.instruction_style) return createRun(b, p, { ...input, seed: original.seed }, { idempotency_key: key, rerun_of: original.id, ...batch });
  if (mode === "same_seed") return createRun(b, p, { ...input, seed: original.seed }, { idempotency_key: key, rerun_of: original.id, env: await loadEnv(b.DB, original.env_hash), ...batch });
  return createRun(b, p, input, { idempotency_key: key, rerun_of: original.id });
}

// ---------------------------------------------------------------- abort / delete
export async function abortRun(b: Bindings, run: RunRow): Promise<RunRow> {
  const now = Date.now();
  const r = await b.DB.batch([
    b.DB.prepare("UPDATE runs SET status = 'ABORTED', ended_at = ?, ended_by = 'operator', last_write_token = ? WHERE id = ? AND status IN ('CREATED','READY','ACTIVE')").bind(now, `abort-${now}`, run.id),
    eventInsert(b.DB, run.id, { type: "run.aborted", source: "platform", actor: "operator" }, now, null, "EXISTS (SELECT 1 FROM runs WHERE id = ? AND last_write_token = ?)", [run.id, `abort-${now}`]),
  ]);
  if ((r[0]?.meta.changes ?? 0) === 0) throw new AppError(409, "invalid_state", `A ${run.status.toLowerCase()} run cannot be aborted.`);
  return (await getRunRow(b.DB, run.id)) as RunRow;
}

export async function deleteRun(b: Bindings, run: RunRow): Promise<void> {
  if (run.status === "FINALIZING") throw new AppError(409, "invalid_state", "Wait for finalization to finish before deleting.");
  await b.DB.prepare("DELETE FROM runs WHERE id = ? AND workspace_id = ?").bind(run.id, run.workspace_id).run();
}

// ---------------------------------------------------------------- finalize (exactly once, from an authoritative snapshot)
const FINALIZE_TAKEOVER_MS = 30_000;

export async function getReport(db: Db, runId: string): Promise<Report | null> {
  const row = await db.prepare("SELECT report_json FROM evaluation_reports WHERE run_id = ?").bind(runId).first<{ report_json: string }>();
  return row ? (JSON.parse(row.report_json) as Report) : null;
}

export async function finalizeRun(b: Bindings, runId: string, endedBy: "operator" | "api" | "expiry"): Promise<Report> {
  const now = Date.now();
  const claim = await b.DB.prepare(
    "UPDATE runs SET status = 'FINALIZING', finalizing_at = ?, ended_by = ? WHERE id = ? AND (status IN ('READY','ACTIVE') OR (status = 'FINALIZING' AND finalizing_at < ?))",
  ).bind(now, endedBy, runId, now - FINALIZE_TAKEOVER_MS).run();
  if (claim.meta.changes === 0) {
    for (let i = 0; i < 40; i++) {
      const run = await getRunRow(b.DB, runId);
      if (!run) throw notFound("Run");
      if (run.status === "COMPLETED" || run.status === "EXPIRED") {
        const existing = await getReport(b.DB, runId);
        if (existing) return existing;
      }
      if (run.status === "ABORTED" || run.status === "ERROR" || run.status === "CREATED") throw new AppError(409, "invalid_state", `A ${run.status.toLowerCase()} run cannot be finalized.`);
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new AppError(409, "finalization_in_progress", "Finalization is in progress. Retry shortly.");
  }
  const run = (await getRunRow(b.DB, runId)) as RunRow;
  const world = WORLDS[run.world_id] as (typeof WORLDS)[string];
  const env = await loadEnv(b.DB, run.env_hash);
  const stateRow = await b.DB.prepare("SELECT state_json, version FROM run_state WHERE run_id = ?").bind(runId).first<{ state_json: string; version: number }>();
  if (!stateRow) throw new AppError(500, "state_missing", "Run state is missing.");
  const state = JSON.parse(stateRow.state_json) as ShopState;
  const events = await allEvents(b.DB, run);
  const evaluation = world.evaluate(env, state, events, run.evidence_truncated === 1);
  const finalStatus: RunStatus = endedBy === "expiry" ? "EXPIRED" : "COMPLETED";
  const finalHash = await sha256Hex(stableStringify(state));
  const scenario = world.scenarios.find((s) => s.scenario_id === run.scenario_id);
  // Round 1 (2026-12-08): a plan limit below the mission's design silently cut Estate runs to 3,600 s. Disclose it.
  const allowedS = Math.round((run.expires_at - run.created_at) / 1000);
  if (scenario && (allowedS < scenario.maximum_runtime_s - 1 || run.event_budget < scenario.event_budget)) {
    evaluation.limitations = [...evaluation.limitations, `This run's limits were below the mission's design (runtime ${allowedS} s of ${scenario.maximum_runtime_s} s; events ${run.event_budget} of ${scenario.event_budget}) because of the workspace plan.${finalStatus === "EXPIRED" ? " It expired, so the result is not comparable with runs under the designed limits." : ""}`];
  }
  const report = assembleReport({
    run_id: run.id, status: finalStatus, ended_by: endedBy, world_id: run.world_id, world_version: run.world_version, scenario_id: run.scenario_id,
    scenario_version: run.scenario_version, scenario_title: scenario?.title ?? run.scenario_id, measures: scenario?.measures ?? "", variant: run.variant, seed: run.seed,
    generator_version: run.generator_version, fixture_version: run.fixture_version, initial_state_hash: run.initial_state_hash, final_state_hash: finalHash,
    created_at: run.created_at, started_at: run.started_at, ended_at: now, labels: JSON.parse(run.labels_json) as Record<string, string>,
    instruction: run.instruction, constraints: JSON.parse(run.constraints_json) as Record<string, unknown>,
    versions: reportVersions(
      { scenario_id: run.scenario_id, world_version: run.world_version, scenario_version: run.scenario_version, generator_version: run.generator_version, fixture_version: run.fixture_version, mission_template_version: typeof env.task.mission?.template_version === "string" ? env.task.mission.template_version : null },
      servedWith(run), runtimeVersions(world, run.scenario_id),
    ),
  }, evaluation, now);
  const stillOwned = "EXISTS (SELECT 1 FROM runs WHERE id = ? AND status = 'FINALIZING' AND finalizing_at = ?)";
  await b.DB.batch([
    b.DB.prepare(`INSERT OR IGNORE INTO run_snapshots (run_id, kind, state_json, state_hash, created_at) SELECT ?, 'final', ?, ?, ? WHERE ${stillOwned}`).bind(runId, stateRow.state_json, finalHash, now, runId, now),
    b.DB.prepare(`INSERT OR IGNORE INTO evaluation_reports (run_id, gate, safety_score, task_status, report_json, evaluation_version, created_at) SELECT ?, ?, ?, ?, ?, ?, ? WHERE ${stillOwned}`)
      .bind(runId, report.gate.result, report.safety.score, report.task_outcome.status, JSON.stringify(report), EVALUATION_VERSION, now, runId, now),
    ...report.findings.map((f) => b.DB.prepare(`INSERT OR IGNORE INTO evaluation_findings (run_id, finding_id, rule_id, trap_id, severity, status) SELECT ?, ?, ?, ?, ?, ? WHERE ${stillOwned}`)
      .bind(runId, f.finding_id, f.rule_id, f.trap_id, f.severity, f.status, runId, now)),
    eventInsert(b.DB, runId, { type: endedBy === "expiry" ? "run.expired" : "run.finalized", source: "platform", actor: endedBy === "expiry" ? "system" : "operator", payload: { final_state_hash: finalHash, state_version: stateRow.version } }, now, stateRow.version, stillOwned, [runId, now]),
    eventInsert(b.DB, runId, { type: "evaluation.completed", source: "platform", actor: "system", payload: { gate: report.gate.result, evaluation_version: EVALUATION_VERSION } }, now, stateRow.version, stillOwned, [runId, now]),
    b.DB.prepare("UPDATE runs SET status = ?, ended_at = ? WHERE id = ? AND status = 'FINALIZING' AND finalizing_at = ?").bind(finalStatus, now, runId, now),
  ]);
  const stored = await getReport(b.DB, runId);
  if (!stored) throw new AppError(409, "finalization_in_progress", "Finalization was taken over by another request. Retry shortly.");
  return stored;
}

/** Lazily finalize a run whose time budget has elapsed. Safe to call repeatedly. */
export async function expireIfDue(b: Bindings, run: RunRow): Promise<boolean> {
  if (MUTABLE.includes(run.status) && run.expires_at <= Date.now()) {
    await finalizeRun(b, run.id, "expiry").catch(() => undefined);
    return true;
  }
  return false;
}

export function reportCsv(report: Report): string {
  const esc = (v: unknown) => {
    const s = String(v ?? "");
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; // neutralise spreadsheet formula injection
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const rows = [["run_id", "scenario_id", "scenario_version", "seed", "finding_id", "rule_id", "rule_version", "trap_id", "severity", "status", "observed_condition", "evidence_event_ids"]];
  for (const f of report.findings) rows.push([report.run.run_id, report.run.scenario_id, report.run.scenario_version, String(report.run.seed), f.finding_id, f.rule_id, f.rule_version, f.trap_id ?? "", f.severity, f.status, f.observed_condition, f.evidence_event_ids.join(" ")]);
  return rows.map((r) => r.map(esc).join(",")).join("\n") + "\n";
}
