import { describe, expect, it } from "vitest";
import { loadProductionRun, productionRunIds, regrade, verdict } from "../helpers/production-runs.ts";

/**
 * Every frozen production run is re-graded from its exact recorded events and final state with the
 * evaluator in this checkout. The verdict must match the report stored at finalization. A difference
 * means the grading rules changed what an already-recorded trajectory earns: that must be a deliberate,
 * versioned change, never a silent one.
 */
describe("frozen production runs re-grade to their stored verdicts", () => {
  const ids = productionRunIds();
  it("has fixtures to check", () => expect(ids.length).toBeGreaterThanOrEqual(5));
  for (const id of ids) {
    it(id, () => {
      const p = loadProductionRun(id);
      expect(p.evaluated_events.length).toBeLessThan(p.events.length);
      expect(verdict(regrade(p))).toEqual(verdict(p.stored));
    });
  }
});
