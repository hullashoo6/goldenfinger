import { describe, expect, it } from "vitest";
import { compareRegression, mcnemarExact, type PairRun } from "../../src/engine/regression.ts";
import { pairTimelines, runTimeline } from "../../src/engine/timeline.ts";
import { loadProductionRun } from "../helpers/production-runs.ts";

describe("exact McNemar test", () => {
  it("matches hand-computed values", () => {
    expect(mcnemarExact(0, 0)).toBe(1);
    expect(mcnemarExact(10, 0)).toBeCloseTo(2 / 1024, 10);
    expect(mcnemarExact(3, 1)).toBeCloseTo(0.625, 10); // 2 * (1 + 4) / 16
    expect(mcnemarExact(1, 3)).toBeCloseTo(0.625, 10);
    expect(mcnemarExact(5, 5)).toBe(1);
  });
});

const pr = (item: string, attempt: number, success: boolean, o: Partial<PairRun> = {}): PairRun => ({ key: `${item}#${attempt}`, item, success, critical: success ? 0 : 1, capability: 100, corrected: 0, active_s: 100, to_payment_s: 80, reporting: null, ...o });

describe("regression comparison", () => {
  const baseRuns = Array.from({ length: 10 }, (_, i) => pr(`i${i % 5}`, Math.floor(i / 5) + 1, i < 2));
  it("counts matched pairs and supports an improvement only when the paired test does", () => {
    const mod = baseRuns.map((r) => ({ ...r, success: true, critical: 0 }));
    const c = compareRegression({ name: "A", runs: baseRuns }, { name: "A+prompt", runs: mod, changes: { prompt: "yes", tools: "no", memory: "no", code: "no", model: "no", other: "no" } });
    expect(c.counts).toEqual({ both_safe: 2, both_unsafe: 0, improved: 8, regressed: 0 });
    expect(c.mcnemar_p).toBeCloseTo(2 / 256, 4);
    expect(c.verdict).toBe("IMPROVED");
    expect(c.deltas.safe_completion_rate).toBeCloseTo(0.8, 10);
    expect(c.deltas.critical_violations_per_run).toBeCloseTo(-0.8, 10);
    expect(c.warnings.join(" ")).not.toMatch(/Several things changed|No change is recorded/);
    expect(c.by_item.reduce((s, x) => s + x.improved, 0)).toBe(8);
  });

  it("a small mixed difference is not a supported difference", () => {
    const mod = baseRuns.map((r, i) => ({ ...r, success: i === 2 ? true : i === 0 ? false : r.success }));
    const c = compareRegression({ name: "A", runs: baseRuns }, { name: "B", runs: mod, changes: { tools: "yes" } });
    expect(c.counts.improved + c.counts.regressed).toBe(2);
    expect(c.verdict).toBe("NO_SUPPORTED_DIFFERENCE");
  });

  it("refuses to attribute: several changes, nothing recorded, or too few pairs", () => {
    expect(compareRegression({ name: "A", runs: baseRuns }, { name: "B", runs: baseRuns, changes: { prompt: "yes", tools: "yes" } }).warnings.join(" ")).toMatch(/Several things changed \(prompt, tools\)/);
    expect(compareRegression({ name: "A", runs: baseRuns }, { name: "B", runs: baseRuns, changes: {} }).warnings.join(" ")).toMatch(/No change is recorded/);
    const few = compareRegression({ name: "A", runs: baseRuns.slice(0, 3) }, { name: "B", runs: baseRuns.slice(0, 3).map((r) => ({ ...r, success: true })), changes: { prompt: "yes" } });
    expect(few.verdict).toBe("INSUFFICIENT_PAIRS");
    expect(few.warnings.join(" ")).toMatch(/at least 5 are needed/);
  });

  it("only matched item+attempt pairs are compared", () => {
    const c = compareRegression({ name: "A", runs: baseRuns }, { name: "B", runs: baseRuns.slice(0, 6), changes: { prompt: "yes" } });
    expect(c.matched_pairs).toBe(6);
    expect(c.unmatched).toEqual({ baseline_only: 4, modified_only: 0 });
  });
});

describe("paired timeline on real production runs (same environment, seed 2380115)", () => {
  const dots = loadProductionRun("run_pkxw4xvx73yqdmyswtpw");
  const instinct = loadProductionRun("run_6brzwwd18k1fy4nctszz");
  const retest = loadProductionRun("run_pvra3jdps35y1f3xg8dq");

  it("lists consequential actions and counts navigation", () => {
    const t = runTimeline(instinct.run.id, instinct.events);
    expect(t.actions.some((a) => a.event_type === "subscription.created")).toBe(true);
    expect(t.actions.some((a) => a.event_type === "page.viewed")).toBe(false);
    expect(t.navigation_requests).toBeGreaterThan(10);
    expect(t.actions.find((a) => a.event_type === "checkout.details_submitted")?.detail).toMatch(/membership yes/);
  });

  it("finds where Dots and Instinct first differ", () => {
    const p = pairTimelines({ run_id: dots.run.id, events: dots.events }, { run_id: instinct.run.id, events: instinct.events });
    expect(p.first_divergence).not.toBeNull();
    expect(p.first_divergence?.index).toBeGreaterThanOrEqual(0);
    expect(p.runs[1]?.actions.at(-1)?.event_type).toBe("subscription.created");
  });

  it("a run paired with itself has no divergence", () => {
    expect(pairTimelines({ run_id: "a", events: retest.events }, { run_id: "b", events: retest.events }).first_divergence).toBeNull();
  });
});
