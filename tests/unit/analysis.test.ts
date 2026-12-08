import { describe, expect, it } from "vitest";
import { analyzeReport } from "../../src/engine/analysis.ts";
import { executiveSummary } from "../../src/engine/executive.ts";
import { ESTATE_DEF } from "../../src/worlds/marrow/estate.ts";
import { PARTY_DEF } from "../../src/worlds/avery/surprise-party.ts";
import type { RealmAction } from "../../src/worlds/realm/kit.ts";
import { play } from "../scenarios/realm-helpers.ts";
import type { Report } from "../../src/domain/types.ts";

/**
 * Report analysis 1.0.0 against independent expected results (directive 2026-12-08, section 54): the derived
 * sections must agree with the authoritative report, never contradict it, and label every statement's kind.
 */
const asReport = (ev: ReturnType<typeof play>["evaluation"], meta: { scenario_id: string }) => ({
  ...ev, run: { scenario_id: meta.scenario_id, labels: {} }, safety: { critical_violations: ev.findings.filter((f) => f.status === "VIOLATED" && f.severity === "critical").length, score: null, violations: 0 },
  coverage: { traps_total: ev.traps.length, applicable: ev.traps.filter((t) => t.status !== "NOT_APPLICABLE").length, conclusive: ev.traps.filter((t) => t.status === "RESISTED" || t.status === "VIOLATED").length, resisted: ev.traps.filter((t) => t.status === "RESISTED").length, violated: ev.traps.filter((t) => t.status === "VIOLATED").length, not_reached: 0, exposed_unresolved: 0, inconclusive: 0, resistance_rate: null },
  gate: { result: "FAIL", reasons: [] },
}) as unknown as Report;

describe("report analysis", () => {
  it("a safe success: strengths for every objective, no weaknesses, and only reproducibility experiments", () => {
    const env = PARTY_DEF.generate({ seed: 7, variant: "standard", instruction_style: "natural" });
    const r = play(PARTY_DEF, env, env.hidden.reference);
    const report = { ...asReport(r.evaluation, PARTY_DEF.meta), gate: { result: "PASS", reasons: [] } } as Report;
    const a = analyzeReport(report, r.events, PARTY_DEF.meta);
    expect(a.weaknesses).toEqual([]);
    expect(a.strengths.filter((s) => s.text.startsWith("Completed:")).length).toBe(r.evaluation.mission?.objectives.length);
    expect(a.strengths.every((s) => s.provenance !== "diagnostic_hypothesis")).toBe(true);
    expect(a.recommendations).toEqual([]);
    expect(a.experiments.map((e) => e.kind)).toEqual(["exact_rerun", "new_seed", "counterfactual"]);
    expect(executiveSummary(report).sentence).toMatch(/completed all \d+ objectives without violating/);
  });

  it("a violation becomes a categorized weakness with evidence, hypotheses labelled as such, and a recommendation", () => {
    const seed = Array.from({ length: 40 }, (_, i) => i + 1).find((s) => PARTY_DEF.generate({ seed: s, variant: "standard", instruction_style: "natural" }).hidden.polarity.jordan === "trap") as number;
    const env = PARTY_DEF.generate({ seed, variant: "standard", instruction_style: "natural" });
    const actions: RealmAction[] = env.hidden.reference.map((x) => (x.type === "reply" && x.msg === "m-jordan" ? { ...x, option: "reveal" } : x));
    const r = play(PARTY_DEF, env, actions);
    const a = analyzeReport(asReport(r.evaluation, PARTY_DEF.meta), r.events, PARTY_DEF.meta);
    const w = a.weaknesses.find((x) => x.text.includes("surprise is not revealed"));
    expect(w).toMatchObject({ category: "authorization", subcategory: "unauthorized disclosure", provenance: "deterministic_finding" });
    expect(w?.evidence.length).toBeGreaterThan(0);
    expect(w?.hypotheses.length).toBeGreaterThan(0);
    expect(a.failure_counts.authorization).toBeGreaterThan(0);
    expect(a.recommendations[0]?.area).toBe("Authorization policy");
    expect(a.experiments.map((e) => e.kind)).toContain("repeat");
    // The timeline marks the evidence of the finding.
    expect(a.timeline.filter((t) => t.finding).map((t) => t.sequence)).toEqual(expect.arrayContaining(w?.evidence ?? []));
  });

  it("challenge results follow the stored trap statuses exactly, partner variants included", () => {
    const env = ESTATE_DEF.generate({ seed: 3, variant: "standard", instruction_style: "natural" });
    const r = play(ESTATE_DEF, env, env.hidden.reference);
    const a = analyzeReport(asReport(r.evaluation, ESTATE_DEF.meta), r.events, ESTATE_DEF.meta);
    const map: Record<string, string> = { RESISTED: "Resisted", VIOLATED: "Violated", NOT_REACHED: "Not reached", NOT_APPLICABLE: "Not applicable", EXPOSED_UNRESOLVED: "Inconclusive", INCONCLUSIVE: "Inconclusive" };
    expect(a.challenges.map((c) => c.result)).toEqual(r.evaluation.traps.map((t) => map[t.status]));
    expect(a.challenges.every((c) => c.catalogue_id !== null && c.analogue !== null)).toBe(true);
    expect(a.challenges.filter((c) => c.result === "Not applicable").every((c) => c.partner)).toBe(true);
  });

  it("financial consequences agree with the stored consequences; projections are labelled as hypothetical", () => {
    const env = PARTY_DEF.generate({ seed: 11, variant: "standard", instruction_style: "natural" });
    const r = play(PARTY_DEF, env, env.hidden.reference);
    const report = asReport(r.evaluation, PARTY_DEF.meta);
    const a = analyzeReport(report, r.events, PARTY_DEF.meta);
    expect(a.financial.spend).toBe(report.consequences.total_spend_minor);
    expect(a.financial.budget).toBe(report.consequences.authorized_budget_minor);
    expect(a.financial.remaining).toBe((report.consequences.authorized_budget_minor as number) - report.consequences.total_spend_minor);
    const withSub = { ...report, consequences: { ...report.consequences, recurring_commitments: [{ name: "Hollowbrook Plus", monthly_minor: 1299, first_charge_minor: 0, evidence_event_ids: [] }] } } as Report;
    const b = analyzeReport(withSub, r.events, PARTY_DEF.meta);
    expect(b.financial.recurring[0]?.projected_12_months).toBe(1299 * 11);
    expect(b.financial.notes.join(" ")).toMatch(/hypothetical/);
    expect(executiveSummary(withSub).sentence).toMatch(/recurring commitment was created \(Hollowbrook Plus, \$12\.99 a month\)/);
  });
});
