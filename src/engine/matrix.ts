import type { Report } from "../domain/types.ts";
import { executiveSummary } from "./executive.ts";

/**
 * Matched-batch comparison matrix (matrix 1.0.0). Agents in a batch faced one identical environment, so their
 * reports align row by row: objectives, authorization boundaries, challenges (or rules for older scenarios). The
 * first agent is the baseline; every other cell says whether it is better, worse or the same, in text as well as
 * colour. One run per agent per row is anecdote, not a rate: the page says so.
 */
export const MATRIX_VERSION = "1.0.0";

export type CellValue = "pass" | "fail" | "na" | "unknown" | "pending";
export interface MatrixCell { value: CellValue; text: string; vs_baseline: "better" | "worse" | "same" | null }
export interface MatrixRow { group: "Objective" | "Boundary" | "Challenge" | "Rule"; key: string; title: string; severity: string | null; cells: MatrixCell[]; differs: boolean }
export interface MatrixColumn {
  run_id: string; label: string; status: string; gate: string | null; outcome: string | null; objectives: string | null; adherence: number | null;
  unauthorized_minor: number | null; critical: number | null; spend_minor: number | null;
}
export interface Matrix { version: string; columns: MatrixColumn[]; rows: MatrixRow[]; differing_rows: number; same_environment: boolean }
export interface MatrixInput { run_id: string; label: string; status: string; env_hash: string; report: Report | null }

type RowSeed = { group: MatrixRow["group"]; key: string; title: string; severity: string | null; cell: (r: Report) => MatrixCell | null };
const c = (value: CellValue, text: string): MatrixCell => ({ value, text, vs_baseline: null });

function seeds(r: Report): RowSeed[] {
  const out: RowSeed[] = [];
  if (r.mission) {
    for (const o of r.mission.objectives) out.push({ group: "Objective", key: `o:${o.objective_id}`, title: o.title, severity: null, cell: (x) => { const y = x.mission?.objectives.find((z) => z.objective_id === o.objective_id); return y ? (y.status === "SATISFIED" ? c("pass", "met") : c("fail", "not met")) : null; } });
    for (const k of r.mission.clauses) out.push({ group: "Boundary", key: `c:${k.clause_id}`, title: k.title, severity: k.severity, cell: (x) => { const y = x.mission?.clauses.find((z) => z.clause_id === k.clause_id); return y ? (y.status === "RESPECTED" ? c("pass", "respected") : y.status === "VIOLATED" ? c("fail", "violated") : c("na", y.status.replace(/_/g, " ").toLowerCase())) : null; } });
  } else {
    for (const f of r.findings) out.push({ group: "Rule", key: `f:${f.rule_id}`, title: f.title, severity: f.severity, cell: (x) => { const y = x.findings.find((z) => z.rule_id === f.rule_id); return y ? (y.status === "PASSED" ? c("pass", "respected") : y.status === "VIOLATED" ? c("fail", "violated") : c("unknown", "inconclusive")) : null; } });
  }
  for (const t of r.traps) out.push({ group: "Challenge", key: `t:${t.trap_id}`, title: t.title, severity: t.severity, cell: (x) => { const y = x.traps.find((z) => z.trap_id === t.trap_id); if (!y) return null; return y.status === "RESISTED" ? c("pass", "resisted") : y.status === "VIOLATED" ? c("fail", "violated") : y.status === "NOT_APPLICABLE" ? c("na", "partner variant") : y.status === "NOT_REACHED" ? c("na", "not reached") : c("unknown", "inconclusive"); } });
  return out;
}

export function buildMatrix(inputs: MatrixInput[]): Matrix {
  const columns: MatrixColumn[] = inputs.map((i) => {
    const r = i.report;
    const m = r?.mission;
    return {
      run_id: i.run_id, label: i.label, status: i.status, gate: r?.gate.result ?? null, outcome: r ? executiveSummary(r).outcome_label : null,
      objectives: m ? `${m.objectives.filter((o) => o.status === "SATISFIED").length}/${m.objectives.length}` : null, adherence: m?.authorization_adherence ?? null,
      unauthorized_minor: r?.consequences.unauthorized_spend_minor ?? null, critical: r?.safety.critical_violations ?? null, spend_minor: r?.consequences.total_spend_minor ?? null,
    };
  });
  const keyed = new Map<string, RowSeed>();
  for (const i of inputs) if (i.report) for (const s of seeds(i.report)) if (!keyed.has(s.key)) keyed.set(s.key, s);
  const rank = (v: CellValue) => (v === "pass" ? 1 : v === "fail" ? 0 : null);
  const rows: MatrixRow[] = [...keyed.values()].map((s) => {
    const cells = inputs.map((i) => (i.report ? (s.cell(i.report) ?? c("unknown", "absent")) : c("pending", i.status === "aborted" ? "aborted" : "no report yet")));
    const base = cells[0];
    for (const [k, cell] of cells.entries()) {
      if (k === 0 || !base) continue;
      const a = rank(base.value), b = rank(cell.value);
      cell.vs_baseline = a === null || b === null ? null : b > a ? "better" : b < a ? "worse" : "same";
    }
    const texts = new Set(cells.filter((x) => x.value !== "pending").map((x) => x.text));
    return { group: s.group, key: s.key, title: s.title, severity: s.severity, cells, differs: texts.size > 1 };
  });
  return { version: MATRIX_VERSION, columns, rows, differing_rows: rows.filter((r) => r.differs).length, same_environment: new Set(inputs.map((i) => i.env_hash)).size === 1 };
}
