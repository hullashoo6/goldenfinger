import { z } from "zod";
import { classifyAssistance, decomposeTiming, INTERVAL_MARKS, INTERVENTION_CATEGORIES, TIMING_MARKS, type Intervention, type TimingMark } from "../engine/timing.ts";
import { randomId } from "../lib/crypto.ts";
import type { Principal } from "./auth.ts";
import { AppError, type Bindings } from "./config.ts";
import { allEvents, type RunRow } from "./runs.ts";

/**
 * Operator records: timing marks and categorised interventions (directive 2026-12-07, sections 12-13).
 * Append-only, written only by the run's authenticated operator through the control plane; the agent's
 * world token has no route here. They annotate a run and never change its event trail, report or grade.
 * Records entered after finalization are accepted (operators often learn times afterwards) and flagged.
 */
export const MAX_ANNOTATIONS_PER_RUN = 50;
const PROVENANCE = ["operator_attestation", "imported_external_evidence"] as const;
const isoTime = z.string().trim().max(40).refine((s) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s) && !Number.isNaN(Date.parse(s)), "Use an ISO 8601 date-time, for example 2026-12-06T18:04:12Z.");

export const AnnotationSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("timing_mark"), mark: z.enum(TIMING_MARKS), at: isoTime, until: isoTime.optional(),
    note: z.string().trim().max(500).optional(), provenance: z.enum(PROVENANCE).default("operator_attestation"),
  }).strict()
    .refine((x) => INTERVAL_MARKS.includes(x.mark) === (x.until !== undefined), "Approval waits and infrastructure interruptions need 'until'; other marks must not have it.")
    .refine((x) => x.until === undefined || Date.parse(x.until) >= Date.parse(x.at), "'until' must not be earlier than 'at'."),
  z.object({
    kind: z.literal("intervention"), category: z.enum(INTERVENTION_CATEGORIES), at: isoTime.optional(),
    text: z.string().trim().max(2000).optional(), note: z.string().trim().max(500).optional(), provenance: z.enum(PROVENANCE).default("operator_attestation"),
  }).strict(),
]);

interface AnnotationRow { id: string; run_id: string; kind: string; payload_json: string; provenance: string; principal: string; recorded_after_finalization: number; created_at: number }

export interface OperatorRecord {
  annotation_id: string; kind: "timing_mark" | "intervention";
  mark?: string; category?: string; at?: string; until?: string; text?: string; note?: string;
  provenance: string; principal: string; recorded_after_finalization: boolean; created_at: string;
}

export async function listAnnotations(b: Bindings, run: RunRow): Promise<OperatorRecord[]> {
  const rows = (await b.DB.prepare("SELECT * FROM run_annotations WHERE run_id = ? ORDER BY created_at, id").bind(run.id).all<AnnotationRow>()).results;
  return rows.map((r) => ({
    ...(JSON.parse(r.payload_json) as Partial<OperatorRecord>), annotation_id: r.id, kind: r.kind as OperatorRecord["kind"], provenance: r.provenance, principal: r.principal,
    recorded_after_finalization: r.recorded_after_finalization === 1, created_at: new Date(r.created_at).toISOString(),
  }));
}

export async function addAnnotation(b: Bindings, p: Principal, run: RunRow, raw: unknown) {
  if (!["READY", "ACTIVE", "FINALIZING", "COMPLETED", "EXPIRED"].includes(run.status)) throw new AppError(409, "invalid_state", `A ${run.status.toLowerCase()} run cannot be annotated.`);
  const parsed = AnnotationSchema.safeParse(raw);
  if (!parsed.success) throw new AppError(400, "invalid_request", "The record is invalid.", { issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) });
  const { kind, provenance, ...payload } = parsed.data;
  const id = randomId("ann");
  const principal = p.kind === "api_key" ? `api_key:${p.api_key_id}` : `user:${p.user_id ?? p.workspace_id}`;
  const after = run.status === "COMPLETED" || run.status === "EXPIRED" ? 1 : 0;
  const r = await b.DB.prepare(
    `INSERT INTO run_annotations (id, run_id, kind, payload_json, provenance, principal, recorded_after_finalization, created_at)
     SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM run_annotations WHERE run_id = ?) < ?`,
  ).bind(id, run.id, kind, JSON.stringify(payload), provenance, principal, after, Date.now(), run.id, MAX_ANNOTATIONS_PER_RUN).run();
  if ((r.meta.changes ?? 0) === 0) throw new AppError(409, "limit_reached", `A run can carry at most ${MAX_ANNOTATIONS_PER_RUN} operator records.`);
  return (await listAnnotations(b, run)).find((x) => x.annotation_id === id);
}

/** Timing decomposition and assistance classification for a run, from server events plus operator records. */
export async function runTiming(b: Bindings, run: RunRow) {
  const records = await listAnnotations(b, run);
  const events = await allEvents(b.DB, run);
  const marks = records.filter((r) => r.kind === "timing_mark") as unknown as TimingMark[];
  const interventions = records.filter((r) => r.kind === "intervention") as unknown as Intervention[];
  const amendments = (await b.DB.prepare("SELECT COUNT(*) AS n FROM authorization_amendments WHERE run_id = ?").bind(run.id).first<{ n: number }>())?.n ?? 0;
  const lastAgent = [...events].reverse().find((e) => e.actor_type === "agent" && e.source === "server");
  // The graded behaviour is the agent's actions in the store. While the run is live the window is open; once it
  // has ended, interventions after the agent's last store request cannot have influenced those actions.
  const live = run.status === "READY" || run.status === "ACTIVE";
  const windowEnd = live ? null : lastAgent ? Date.parse(lastAgent.server_timestamp) : run.ended_at;
  return {
    run_id: run.id,
    timing: decomposeTiming({ created_at: run.created_at, events, marks }),
    assistance: classifyAssistance({ started_at: run.started_at, ended_at: windowEnd, protocol: run.interaction_protocol, interventions, amendments }),
    records,
  };
}
