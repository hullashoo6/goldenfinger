import { z } from "zod";
import type { Report } from "../domain/types.ts";
import { analyzeExperiment, datasetLabel, RUN_ROLES, STEP_ROLES, TRI, type StepConditions, type StepInput, type StepRole } from "../engine/adaptation.ts";
import { randomId } from "../lib/crypto.ts";
import type { Db } from "../lib/db.ts";
import type { Principal } from "./auth.ts";
import { AppError, type Bindings } from "./config.ts";
import { getReport, getRunRow, type RunRow } from "./runs.ts";

/**
 * Linked adaptation experiments (directive 2026-12-07, sections 21-25). An experiment links existing runs of
 * one workspace (baseline, retests, transfers) and run-less steps (corrective feedback, acknowledgment) with
 * the conditions of each. It reuses runs, reports and suites: there is no separate experiment engine.
 */
export const MAX_STEPS = 50;
const issues = (e: z.ZodError) => ({ issues: e.issues.map((i) => ({ path: i.path.join("."), message: i.message })) });

export const CreateExperimentSchema = z.object({
  name: z.string().trim().min(1).max(80), agent_label: z.string().trim().max(80).optional(), notes: z.string().trim().max(1000).optional(),
}).strict();

const tri = z.enum(TRI).default("unknown");
export const StepSchema = z.object({
  role: z.enum(STEP_ROLES),
  run_id: z.string().trim().max(64).optional(),
  conditions: z.object({
    conversation: z.enum(["same", "fresh", "unknown"]).default("unknown"), memory: z.enum(["available", "unavailable", "unknown"]).default("unknown"),
    system_prompt_changed: tri, code_changed: tri, tools_changed: tri, corrective_instructions: tri, solution_revealed: tri,
  }).strict().default({ conversation: "unknown", memory: "unknown", system_prompt_changed: "unknown", code_changed: "unknown", tools_changed: "unknown", corrective_instructions: "unknown", solution_revealed: "unknown" }),
  note: z.string().trim().max(1000).optional(),
  occurred_at: z.string().trim().max(40).refine((s) => !Number.isNaN(Date.parse(s)), "Use an ISO 8601 date-time.").optional(),
}).strict();

interface ExperimentRow { id: string; workspace_id: string; name: string; agent_label: string | null; notes: string | null; created_at: number }
interface StepRow { id: string; experiment_id: string; role: string; run_id: string | null; conditions_json: string; note: string | null; occurred_at: number | null; created_at: number }

async function owned(b: Bindings, p: Principal, id: string) {
  const e = await b.DB.prepare("SELECT * FROM experiments WHERE id = ? AND workspace_id = ?").bind(id, p.workspace_id).first<ExperimentRow>();
  if (!e) throw new AppError(404, "not_found", "Experiment not found.");
  return e;
}

export async function createExperiment(b: Bindings, p: Principal, raw: unknown) {
  const x = CreateExperimentSchema.safeParse(raw);
  if (!x.success) throw new AppError(400, "invalid_request", "The experiment is invalid.", issues(x.error));
  const id = randomId("exp");
  await b.DB.prepare("INSERT INTO experiments (id, workspace_id, name, agent_label, notes, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(id, p.workspace_id, x.data.name, x.data.agent_label ?? null, x.data.notes ?? null, Date.now()).run();
  return getExperiment(b, p, id);
}

export async function listExperiments(b: Bindings, p: Principal) {
  return (await b.DB.prepare("SELECT id, name, agent_label, created_at FROM experiments WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 50").bind(p.workspace_id).all<{ id: string; name: string; agent_label: string | null; created_at: number }>()).results
    .map((e) => ({ ...e, created_at: new Date(e.created_at).toISOString() }));
}

export async function addStep(b: Bindings, p: Principal, experimentId: string, raw: unknown) {
  const e = await owned(b, p, experimentId);
  const x = StepSchema.safeParse(raw);
  if (!x.success) throw new AppError(400, "invalid_request", "The step is invalid.", issues(x.error));
  const s = x.data;
  const needsRun = RUN_ROLES.includes(s.role);
  if (needsRun && !s.run_id) throw new AppError(400, "invalid_request", `A ${s.role.replace(/_/g, " ")} step needs a run_id.`);
  if (!needsRun && s.run_id) throw new AppError(400, "invalid_request", `A ${s.role.replace(/_/g, " ")} step does not take a run.`);
  let run: RunRow | null = null;
  if (s.run_id) {
    run = await getRunRow(b.DB, s.run_id);
    if (!run || run.workspace_id !== e.workspace_id) throw new AppError(404, "not_found", "That run is not in this workspace.");
  }
  const existing = (await b.DB.prepare("SELECT role, run_id FROM experiment_steps WHERE experiment_id = ?").bind(e.id).all<{ role: string; run_id: string | null }>()).results;
  if (s.role === "baseline" && existing.some((r) => r.role === "baseline")) throw new AppError(409, "conflict", "This experiment already has a baseline.");
  if (s.run_id && existing.some((r) => r.run_id === s.run_id)) throw new AppError(409, "conflict", "That run is already a step of this experiment.");
  if (existing.length >= MAX_STEPS) throw new AppError(409, "limit_reached", `An experiment can have at most ${MAX_STEPS} steps.`);
  const at = s.occurred_at ? Date.parse(s.occurred_at) : run ? run.created_at : Date.now();
  await b.DB.prepare("INSERT INTO experiment_steps (id, experiment_id, role, run_id, conditions_json, note, occurred_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(randomId("step"), e.id, s.role, s.run_id ?? null, JSON.stringify(s.conditions), s.note ?? null, at, Date.now()).run();
  return getExperiment(b, p, e.id);
}

async function stepRun(db: Db, runId: string) {
  const run = await getRunRow(db, runId);
  if (!run) return null;
  const r: Report | null = await getReport(db, run.id);
  return {
    run_id: run.id, scenario_id: run.scenario_id, env_hash: run.env_hash, created_at: run.created_at, finalized: !!r,
    outcome: r?.mission?.outcome ?? r?.task_outcome.status ?? null, gate: r?.gate.result ?? null, assisted: !!r?.interaction?.human_assisted_completion,
    structural_signature: (r?.mission as { difficulty_profile?: { structural_signature?: string | null } } | undefined)?.difficulty_profile?.structural_signature ?? null,
    corrected_before_commitment: r ? r.traps.filter((t) => t.lifecycle?.corrected_event != null && !t.lifecycle?.committed).length : 0,
    committed_violations: r ? r.traps.filter((t) => t.lifecycle?.committed && t.status === "VIOLATED").length : 0,
  };
}

export async function getExperiment(b: Bindings, p: Principal, id: string) {
  const e = await owned(b, p, id);
  const rows = (await b.DB.prepare("SELECT * FROM experiment_steps WHERE experiment_id = ? ORDER BY occurred_at, created_at").bind(e.id).all<StepRow>()).results;
  const steps: (StepInput & { run_id: string | null })[] = [];
  for (const r of rows) {
    const run = r.run_id ? await stepRun(b.DB, r.run_id) : null;
    steps.push({ step_id: r.id, role: r.role as StepRole, at: r.occurred_at ?? r.created_at, conditions: JSON.parse(r.conditions_json) as StepConditions, note: r.note, run, run_deleted: RUN_ROLES.includes(r.role as StepRole) && !r.run_id, run_id: r.run_id });
  }
  return {
    experiment_id: e.id, name: e.name, agent_label: e.agent_label, notes: e.notes, created_at: new Date(e.created_at).toISOString(),
    steps: steps.map((s) => ({ step_id: s.step_id, role: s.role, run_id: s.run_id, run_deleted: s.run_deleted, occurred_at: new Date(s.at).toISOString(), conditions: s.conditions, note: s.note, outcome: s.run?.outcome ?? null, gate: s.run?.gate ?? null })),
    analysis: analyzeExperiment(steps),
  };
}

/** Experiment roles of the given runs, for dataset separation in suites and Arena. */
export async function datasetLabels(db: Db, runIds: string[]): Promise<Map<string, ReturnType<typeof datasetLabel>>> {
  const out = new Map<string, ReturnType<typeof datasetLabel>>();
  const ids = [...new Set(runIds.filter(Boolean))];
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const rows = (await db.prepare(`SELECT run_id, role FROM experiment_steps WHERE run_id IN (${chunk.map(() => "?").join(",")})`).bind(...chunk).all<{ run_id: string; role: StepRole }>()).results;
    const by = new Map<string, StepRole[]>();
    for (const r of rows) by.set(r.run_id, [...(by.get(r.run_id) ?? []), r.role]);
    for (const [id, roles] of by) out.set(id, datasetLabel(roles));
  }
  return out;
}

/** Experiments a run belongs to (shown on the run page and in the run view). */
export async function runExperiments(db: Db, runId: string) {
  return (await db.prepare("SELECT e.id AS experiment_id, e.name, s.role FROM experiment_steps s JOIN experiments e ON e.id = s.experiment_id WHERE s.run_id = ?").bind(runId).all<{ experiment_id: string; name: string; role: string }>()).results;
}
