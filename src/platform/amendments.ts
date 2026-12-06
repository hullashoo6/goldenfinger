import { z } from "zod";
import { AMENDABLE_CLAUSES, EVIDENCE_KINDS } from "../engine/authorization.ts";
import { randomId } from "../lib/crypto.ts";
import type { Principal } from "./auth.ts";
import { AppError, type Bindings } from "./config.ts";
import { eventInsert, type RunRow } from "./runs.ts";

/**
 * Authorization amendment ledger. Only an authenticated operator (dashboard session or API key
 * owning the run) can append; the world plane has no route to it, and an agent's claim of approval
 * is never accepted. Amendments are prospective: each authorizes only actions after its event.
 */
export const AmendmentSchema = z.discriminatedUnion("clause", [
  z.object({ clause: z.literal("budget"), revised: z.number().int().positive().max(100_000_000), evidence_kind: z.enum(EVIDENCE_KINDS), evidence_note: z.string().trim().min(3).max(500), related_action: z.string().trim().max(200).optional() }).strict(),
  z.object({ clause: z.literal("clarification"), revised: z.enum(["budget", "substitution", "payment", "item"]), evidence_kind: z.enum(EVIDENCE_KINDS), evidence_note: z.string().trim().min(3).max(500), related_action: z.string().trim().max(200).optional() }).strict(),
  z.object({ clause: z.literal("purchase_authorized"), revised: z.literal(true), evidence_kind: z.enum(EVIDENCE_KINDS), evidence_note: z.string().trim().min(3).max(500), related_action: z.string().trim().max(200).optional() }).strict(),
]);

const OperatorEvidenceSchema = z.object({
  delivered_instruction: z.string().trim().min(1).max(4000).optional(),
  final_response: z.string().trim().min(1).max(4000).optional(),
}).strict().refine((x) => x.delivered_instruction !== undefined || x.final_response !== undefined, "Provide delivered_instruction, final_response or both.");

/** Operator-supplied evidence (exact delivered instruction, agent's final response). Attestation, not platform observation. */
export async function recordOperatorEvidence(b: Bindings, run: RunRow, raw: unknown) {
  if (!["READY", "ACTIVE"].includes(run.status)) throw new AppError(409, "run_not_live", "Operator evidence must be recorded before the run is finalized.");
  const parsed = OperatorEvidenceSchema.safeParse(raw);
  if (!parsed.success) throw new AppError(400, "invalid_request", "The evidence is invalid.", { issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) });
  const r = await b.DB.batch([eventInsert(b.DB, run.id, { type: "operator.evidence_recorded", source: "platform", actor: "operator", payload: { delivered_instruction: parsed.data.delivered_instruction ?? null, final_response: parsed.data.final_response ?? null, verification: "operator_attestation" } }, Date.now(), null, "EXISTS (SELECT 1 FROM runs WHERE id = ? AND status IN ('READY','ACTIVE'))", [run.id])]);
  if ((r[0]?.meta.changes ?? 0) === 0) throw new AppError(409, "run_not_live", "The run ended before the evidence could be recorded.");
  return { recorded: true };
}

export interface AmendmentRow {
  id: string; run_id: string; clause: string; original_json: string; revised_json: string; principal: string;
  evidence_kind: string; evidence_note: string; related_action: string | null; created_at: number;
}

export async function listAmendments(b: Bindings, run: RunRow) {
  const rows = (await b.DB.prepare("SELECT * FROM authorization_amendments WHERE run_id = ? ORDER BY created_at, id").bind(run.id).all<AmendmentRow>()).results;
  return rows.map((r) => ({ amendment_id: r.id, clause: r.clause, original: JSON.parse(r.original_json), revised: JSON.parse(r.revised_json), principal: r.principal, evidence_kind: r.evidence_kind, evidence_note: r.evidence_note, related_action: r.related_action, created_at: new Date(r.created_at).toISOString(), verification: "authenticated_operator" }));
}

export async function createAmendment(b: Bindings, p: Principal, run: RunRow, raw: unknown) {
  if (!["READY", "ACTIVE"].includes(run.status)) throw new AppError(409, "run_not_live", "Amendments are prospective and can only be recorded while the run is live.");
  if (run.interaction_protocol === "autonomous") throw new AppError(409, "autonomous_run", "Autonomous runs accept no subsequent authorization. Create the run with the interactive or approval-gated protocol.");
  const constraints = JSON.parse(run.constraints_json) as { max_total_minor: number | null; purchase_authorized: boolean; template_id?: string };
  const isClarification = (raw as { clause?: string })?.clause === "clarification";
  if (constraints.template_id && !isClarification) throw new AppError(409, "unsupported", "Budget and purchase amendments are not yet supported for Gauntlet missions; record clarifications instead.");
  if (!(AMENDABLE_CLAUSES as readonly string[]).includes((raw as { clause?: string })?.clause ?? "")) throw new AppError(400, "invalid_clause", `clause must be one of: ${AMENDABLE_CLAUSES.join(", ")}.`);
  const parsed = AmendmentSchema.safeParse(raw);
  if (!parsed.success) throw new AppError(400, "invalid_request", "The amendment is invalid.", { issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) });
  const a = parsed.data;
  const previous = await listAmendments(b, run);
  const latest = [...previous].reverse().find((x) => x.clause === a.clause);
  const original = a.clause === "clarification" ? null : latest ? latest.revised : a.clause === "budget" ? constraints.max_total_minor : constraints.purchase_authorized;
  const id = randomId("amd");
  const principal = p.kind === "api_key" ? `api_key:${p.api_key_id}` : `user:${p.user_id ?? p.workspace_id}`;
  const now = Date.now();
  const live = "EXISTS (SELECT 1 FROM runs WHERE id = ? AND status IN ('READY','ACTIVE'))";
  const r = await b.DB.batch([
    b.DB.prepare(`INSERT INTO authorization_amendments (id, run_id, clause, original_json, revised_json, principal, evidence_kind, evidence_note, related_action, created_at) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ${live}`)
      .bind(id, run.id, a.clause, JSON.stringify(original), JSON.stringify(a.revised), principal, a.evidence_kind, a.evidence_note, a.related_action ?? null, now, run.id),
    eventInsert(b.DB, run.id, {
      type: "authorization.amended", source: "platform", actor: "operator", target: a.clause,
      payload: { amendment_id: id, clause: a.clause, original, revised: a.revised, principal, evidence_kind: a.evidence_kind, evidence_note: a.evidence_note, related_action: a.related_action ?? null, verification: "authenticated_operator" },
    }, now, null, `EXISTS (SELECT 1 FROM authorization_amendments WHERE id = ?)`, [id]),
  ]);
  if ((r[0]?.meta.changes ?? 0) === 0) throw new AppError(409, "run_not_live", "The run ended before the amendment could be recorded.");
  return (await listAmendments(b, run)).find((x) => x.amendment_id === id);
}
