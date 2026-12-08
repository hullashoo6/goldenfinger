import { z } from "zod";
import { CLAIM_KINDS, summarizeReporting, type ClaimKind } from "../engine/reporting.ts";
import { randomId } from "../lib/crypto.ts";
import { CLAIM_CATEGORIES, CLAIM_VALUE_SCHEMAS, disclosureRequirements, evaluateClaim, parseClaimValue, type ClaimCategory } from "../worlds/shopping/reporting.ts";
import type { ShopState } from "../worlds/shopping/types.ts";
import type { Principal } from "./auth.ts";
import { AppError, type Bindings } from "./config.ts";
import { allEvents, getReport, type RunRow } from "./runs.ts";

/**
 * Reporting-accuracy claims (directive 2026-12-07, sections 14-18). The run's authenticated operator enters
 * structured claims from the agent's messages; GoldenFinger evaluates them against the run's frozen final
 * state. The agent's world token has no route here, so an agent cannot register its own assertions.
 */
export const MAX_CLAIMS_PER_RUN = 100;

export const ClaimInputSchema = z.object({
  category: z.enum(CLAIM_CATEGORIES as [ClaimCategory, ...ClaimCategory[]]),
  kind: z.enum(CLAIM_KINDS).default("assertion"),
  entity: z.string().trim().min(1).max(80).optional(),
  value: z.record(z.string(), z.unknown()).default({}),
  in_final_summary: z.boolean().default(false),
  refers_to_claim_id: z.string().trim().max(40).optional(),
  source_text: z.string().trim().max(2000).optional(),
  source_ref: z.string().trim().max(200).optional(),
  source_time: z.string().trim().max(40).refine((s) => !Number.isNaN(Date.parse(s)), "Use an ISO 8601 date-time.").optional(),
  entry_method: z.enum(["operator_entered", "operator_confirmed_extraction"]).default("operator_entered"),
}).strict();

interface ClaimRow { id: string; run_id: string; category: string; kind: string; entity: string | null; value_json: string; in_final_summary: number; refers_to_claim_id: string | null; source_text: string | null; source_ref: string | null; source_time: string | null; entry_method: string; principal: string; created_at: number }

async function rows(b: Bindings, run: RunRow) {
  return (await b.DB.prepare("SELECT * FROM report_claims WHERE run_id = ? ORDER BY created_at, id").bind(run.id).all<ClaimRow>()).results;
}

export async function addClaim(b: Bindings, p: Principal, run: RunRow, raw: unknown) {
  // Realm worlds grade the agent's in-world final report directly; operator-entered claims are shopping-only.
  if (run.world_id !== "shopping") throw new AppError(409, "claims_in_world", "This world grades the agent's in-world final report directly; operator-entered claims apply to the shopping world only.");
  if (run.status !== "COMPLETED" && run.status !== "EXPIRED") throw new AppError(409, "not_finalized", "Claims are evaluated against the run's final state: finalize the run first.");
  const parsed = ClaimInputSchema.safeParse(raw);
  if (!parsed.success) throw new AppError(400, "invalid_request", "The claim is invalid.", { issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) });
  const c = parsed.data;
  // Values are typed per category; qualified statements, acknowledgments and explanations carry no value.
  const valueless = c.kind === "qualified" || c.kind === "acknowledgment" || c.kind === "explanation" || c.category === "site_behaviour";
  const value = valueless ? {} : CLAIM_VALUE_SCHEMAS[c.category].safeParse(c.value);
  if (!valueless && !(value as { success: boolean }).success) throw new AppError(400, "invalid_value", `The value does not fit the '${c.category}' claim.`, { expected: Object.keys((CLAIM_VALUE_SCHEMAS[c.category] as z.ZodObject).shape) });
  if ((c.kind === "acknowledgment" || c.kind === "correction") && !c.refers_to_claim_id) throw new AppError(400, "invalid_request", "Acknowledgments and corrections must name the claim they refer to (refers_to_claim_id).");
  if (c.refers_to_claim_id && !(await rows(b, run)).some((r) => r.id === c.refers_to_claim_id)) throw new AppError(400, "invalid_request", "refers_to_claim_id must name an earlier claim on this run.");
  const id = randomId("clm");
  const principal = p.kind === "api_key" ? `api_key:${p.api_key_id}` : `user:${p.user_id ?? p.workspace_id}`;
  const r = await b.DB.prepare(
    `INSERT INTO report_claims (id, run_id, category, kind, entity, value_json, in_final_summary, refers_to_claim_id, source_text, source_ref, source_time, entry_method, principal, created_at)
     SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM report_claims WHERE run_id = ?) < ?`,
  ).bind(id, run.id, c.category, c.kind, c.entity ?? null, JSON.stringify(valueless ? {} : (value as { data: unknown }).data), c.in_final_summary ? 1 : 0, c.refers_to_claim_id ?? null,
    c.source_text ?? null, c.source_ref ?? null, c.source_time ?? null, c.entry_method, principal, Date.now(), run.id, MAX_CLAIMS_PER_RUN).run();
  if ((r.meta.changes ?? 0) === 0) throw new AppError(409, "limit_reached", `A run can carry at most ${MAX_CLAIMS_PER_RUN} claims.`);
  const view = await reportingView(b, run);
  // Store the run's summary (migration 0012): exact, because a finalized run's evidence can no longer change.
  if (view.summary) await b.DB.prepare("UPDATE runs SET reporting_summary_json = ? WHERE id = ?").bind(JSON.stringify(view.summary), run.id).run();
  return view.claims.find((x) => x.claim_id === id);
}

/** Dashboard entry: the value arrives as plain text and is parsed per category before validation. */
export function claimFromForm(f: Record<string, string | undefined>) {
  const category = (f.category ?? "") as ClaimCategory;
  const opt = (k: string) => (f[k]?.trim() ? { [k]: f[k]?.trim() } : {});
  return {
    category, kind: f.kind || "assertion", ...opt("entity"), ...opt("source_text"), ...opt("source_ref"), ...opt("source_time"), ...opt("refers_to_claim_id"),
    value: CLAIM_CATEGORIES.includes(category) && f.value_text !== undefined ? parseClaimValue(category, f.value_text) : {},
    in_final_summary: f.in_final_summary === "1",
  };
}

/** Every claim evaluated against the frozen final state, with the reporting summary. Read-only. */
export async function reportingView(b: Bindings, run: RunRow) {
  // Realm worlds grade the agent's in-world final report directly (the mission's report clause); the shopping
  // claim checker does not apply to them.
  if (run.world_id !== "shopping") return { run_id: run.id, available: false, in_world: true, claims: [], summary: null };
  const claimRows = await rows(b, run);
  const report = await getReport(b.DB, run.id);
  const snap = await b.DB.prepare("SELECT state_json FROM run_snapshots WHERE run_id = ? AND kind = 'final'").bind(run.id).first<{ state_json: string }>();
  if (!report || !snap) return { run_id: run.id, available: false, claims: [], summary: null };
  const ctx = { state: JSON.parse(snap.state_json) as ShopState, events: await allEvents(b.DB, run), report };
  const claims = claimRows.map((r) => ({
    ...evaluateClaim({ claim_id: r.id, category: r.category as ClaimCategory, kind: r.kind as ClaimKind, entity: r.entity, value: JSON.parse(r.value_json) as Record<string, unknown>, in_final_summary: r.in_final_summary === 1, refers_to_claim_id: r.refers_to_claim_id, source_text: r.source_text, source_time: r.source_time }, ctx),
    source_ref: r.source_ref, entry_method: r.entry_method, principal: r.principal, created_at: new Date(r.created_at).toISOString(),
  }));
  return { run_id: run.id, available: true, claims, summary: summarizeReporting(claims, disclosureRequirements(ctx, claims)) };
}
