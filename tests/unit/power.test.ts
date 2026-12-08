import { describe, expect, it } from "vitest";
import { detectableDifference, intervalHalfWidth, plan, runsPerArm, zQuantile } from "../../src/engine/power.ts";
import { wilson } from "../../src/engine/reliability.ts";

/** Power 1.0.0 against textbook values. */
describe("experiment planning", () => {
  it("normal quantiles match the standard table", () => {
    expect(zQuantile(0.975)).toBeCloseTo(1.959964, 5);
    expect(zQuantile(0.8)).toBeCloseTo(0.841621, 5);
    expect(zQuantile(0.9)).toBeCloseTo(1.281552, 5);
    expect(zQuantile(0.01)).toBeCloseTo(-2.326348, 5);
  });

  it("runs per agent: the textbook case 50% vs 70% at 5% and 80% power needs 93 per group", () => {
    expect(runsPerArm(0.5, 0.7)).toBe(93);
    expect(runsPerArm(0.7, 0.5)).toBe(93);
    expect(runsPerArm(0.5, 0.5)).toBeNull();
    expect(runsPerArm(0.5, 0.7, 0.05, 0.9)).toBeGreaterThan(93);
  });

  it("detectable difference is the inverse of runs per agent", () => {
    const d = detectableDifference(93, 0.5) as number;
    expect(d).toBeGreaterThan(0.19);
    expect(d).toBeLessThanOrEqual(0.2);
    expect(detectableDifference(20, 0.5) as number).toBeGreaterThan(d);
    // With 10 runs per agent even 50% against 100% is not reliably detectable (it needs 11).
    expect(detectableDifference(10, 0.5)).toBeNull();
    expect(detectableDifference(3, 0.95)).toBeNull();
  });

  it("interval half-width agrees with the Wilson interval used everywhere else", () => {
    const [lo, hi] = wilson(15, 30) as [number, number];
    // reliability.ts uses z = 1.96; the planner uses the exact quantile (1.959964), so they agree to about 1e-4.
    expect(intervalHalfWidth(30, 0.5) as number).toBeCloseTo((hi - lo) / 2, 3);
  });

  it("a plan for two agents doubles the runs", () => {
    const p = plan(0.6, 0.8);
    expect(p.total_runs).toBe((p.runs_per_agent as number) * 2);
    expect(p.detectable_at.map((x) => x.n)).toEqual([10, 20, 30, 50, 100]);
  });
});
