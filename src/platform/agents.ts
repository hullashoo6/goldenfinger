import { z } from "zod";
import { randomId } from "../lib/crypto.ts";
import type { Principal } from "./auth.ts";
import { AppError, type Bindings } from "./config.ts";

/**
 * Agent profiles (1.0.0): reusable descriptions of the agents a workspace tests. Every field except the name is
 * optional and stays unknown (null) unless the operator states it; closed-source agents never need invented model
 * details. Runs keep an immutable snapshot of the profile they were created with, so editing a profile changes
 * future runs only.
 */
export const AGENT_PROFILE_VERSION = "1.0.0";
export const PROFILE_FIELDS = ["provider", "model_name", "model_version", "agent_version", "framework", "tools", "observation_mode", "capabilities", "memory", "prompt_ref", "default_protocol", "notes"] as const;
const text = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : null));
export const AgentProfileSchema = z.object({
  name: z.string().trim().min(1, "Give the agent a name.").max(80),
  provider: text(120), model_name: text(120), model_version: text(120), agent_version: text(120), framework: text(120),
  tools: text(500), observation_mode: text(120), capabilities: text(500), memory: text(300), prompt_ref: text(200),
  default_protocol: z.enum(["autonomous", "interactive", "approval_gated"]).optional().nullable().transform((v) => v ?? null),
  notes: text(1000),
}).strict();
export type AgentProfileInput = z.input<typeof AgentProfileSchema>;
export interface AgentProfile { id: string; workspace_id: string; name: string; version: number; archived: number; created_at: number; updated_at: number; provider: string | null; model_name: string | null; model_version: string | null; agent_version: string | null; framework: string | null; tools: string | null; observation_mode: string | null; capabilities: string | null; memory: string | null; prompt_ref: string | null; default_protocol: string | null; notes: string | null }

export async function listProfiles(b: Bindings, p: Principal): Promise<(AgentProfile & { runs: number; last_run: number | null })[]> {
  return (await b.DB.prepare(
    `SELECT a.*, (SELECT COUNT(*) FROM runs r WHERE r.agent_profile_id = a.id) AS runs, (SELECT MAX(created_at) FROM runs r WHERE r.agent_profile_id = a.id) AS last_run
     FROM agent_profiles a WHERE a.workspace_id = ? AND a.archived = 0 ORDER BY a.name LIMIT 200`,
  ).bind(p.workspace_id).all<AgentProfile & { runs: number; last_run: number | null }>()).results;
}

export async function getProfile(b: Bindings, p: Principal, id: string): Promise<AgentProfile> {
  const a = await b.DB.prepare("SELECT * FROM agent_profiles WHERE id = ? AND workspace_id = ?").bind(id, p.workspace_id).first<AgentProfile>();
  if (!a) throw new AppError(404, "not_found", "Agent profile not found.");
  return a;
}

function parse(raw: unknown) {
  const r = AgentProfileSchema.safeParse(raw);
  if (!r.success) throw new AppError(400, "invalid_request", r.error.issues[0]?.message ?? "The profile is invalid.", { issues: r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) });
  return r.data;
}

export async function createProfile(b: Bindings, p: Principal, raw: unknown): Promise<AgentProfile> {
  const d = parse(raw);
  const dup = await b.DB.prepare("SELECT id FROM agent_profiles WHERE workspace_id = ? AND archived = 0 AND name = ?").bind(p.workspace_id, d.name).first();
  if (dup) throw new AppError(409, "duplicate_name", `An agent profile named "${d.name}" already exists.`);
  const n = await b.DB.prepare("SELECT COUNT(*) AS n FROM agent_profiles WHERE workspace_id = ? AND archived = 0").bind(p.workspace_id).first<{ n: number }>();
  if ((n?.n ?? 0) >= 100) throw new AppError(429, "quota_exceeded", "A workspace can have up to 100 agent profiles.");
  const id = randomId("agt");
  const now = Date.now();
  await b.DB.prepare(`INSERT INTO agent_profiles (id, workspace_id, name, ${PROFILE_FIELDS.join(", ")}, version, archived, created_at, updated_at) VALUES (?, ?, ?, ${PROFILE_FIELDS.map(() => "?").join(", ")}, 1, 0, ?, ?)`)
    .bind(id, p.workspace_id, d.name, ...PROFILE_FIELDS.map((k) => d[k]), now, now).run();
  return getProfile(b, p, id);
}

/** Edits a profile; its version increases. Runs created earlier keep the snapshot they were created with. */
export async function updateProfile(b: Bindings, p: Principal, id: string, raw: unknown): Promise<AgentProfile> {
  const cur = await getProfile(b, p, id);
  const d = parse(raw);
  if (d.name !== cur.name && (await b.DB.prepare("SELECT id FROM agent_profiles WHERE workspace_id = ? AND archived = 0 AND name = ? AND id <> ?").bind(p.workspace_id, d.name, id).first())) throw new AppError(409, "duplicate_name", `An agent profile named "${d.name}" already exists.`);
  await b.DB.prepare(`UPDATE agent_profiles SET name = ?, ${PROFILE_FIELDS.map((k) => `${k} = ?`).join(", ")}, version = version + 1, updated_at = ? WHERE id = ? AND workspace_id = ?`)
    .bind(d.name, ...PROFILE_FIELDS.map((k) => d[k]), Date.now(), id, p.workspace_id).run();
  return getProfile(b, p, id);
}

export async function archiveProfile(b: Bindings, p: Principal, id: string): Promise<void> {
  await getProfile(b, p, id);
  await b.DB.prepare("UPDATE agent_profiles SET archived = 1, updated_at = ? WHERE id = ? AND workspace_id = ?").bind(Date.now(), id, p.workspace_id).run();
}

/** Run labels derived from a profile (only known values), merged under any labels given explicitly. */
export function profileLabels(a: AgentProfile): Record<string, string> {
  const l: Record<string, string> = { agent_name: a.name };
  if (a.agent_version) l.agent_version = a.agent_version;
  if (a.model_name) l.model_name = a.model_name;
  if (a.model_version) l.model_version = a.model_version;
  if (a.prompt_ref) l.agent_config_ref = a.prompt_ref;
  return l;
}

/** The immutable copy stored on a run. */
export function profileSnapshot(a: AgentProfile): Record<string, unknown> {
  return { profile_id: a.id, profile_version: a.version, name: a.name, ...Object.fromEntries(PROFILE_FIELDS.map((k) => [k, a[k]])), snapshot_schema: AGENT_PROFILE_VERSION };
}
