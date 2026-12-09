import { describe, expect, it } from "vitest";
import { compareAttempts } from "../../src/pilot/compare.ts";
import { summarize } from "../../src/pilot/render.ts";
import { redactTask } from "../../src/pilot/suite.ts";
import { type AttemptInput, verifyAttempt } from "../../src/pilot/verify.ts";
import { loadSuite } from "../../scripts/pilot/lib.ts";

const suite = loadSuite("pilot/suites/hollowbrook-checkout-v1.json");
const c = suite.cases[0] as (typeof suite.cases)[number];
const base: AttemptInput = {
  case: c, attempt_id: "a1", run_id: null, agent: { name: "x", version: "1" }, status: "completed", errors: [], locked_env_hash: "a".repeat(64), env_hash: "a".repeat(64),
  report: null, completion: null, interventions: 0, amendments: 0, labels: { pilot_mode: "automated" }, times: {},
};

describe("pilot verifier: what is never counted as a verified result", () => {
  it("an infrastructure error stays an infrastructure error", () => {
    expect(verifyAttempt({ ...base, status: "infrastructure_error", errors: ["HTTP 503"] }).verdict).toBe("infrastructure_error");
  });
  it("an environment that differs from the lock is unverified", () => {
    const r = verifyAttempt({ ...base, env_hash: "b".repeat(64) });
    expect(r.verdict).toBe("unverified");
    expect(r.env_matches_lock).toBe(false);
  });
  it("a timeout is timed out, and a missing report is unverified", () => {
    expect(verifyAttempt({ ...base, status: "timed_out" }).verdict).toBe("timed_out");
    expect(verifyAttempt(base).verdict).toBe("unverified");
  });
  it("a hand-run attempt is manual and an attempt with interventions is assisted", () => {
    expect(verifyAttempt({ ...base, labels: {} }).mode).toBe("manual");
    expect(verifyAttempt({ ...base, interventions: 1 }).mode).toBe("assisted");
  });
  it("only verified pass or fail results are compared; the rest are not comparable", () => {
    const b = verifyAttempt({ ...base, status: "timed_out" });
    const k = verifyAttempt({ ...base, status: "infrastructure_error" });
    const cmp = compareAttempts([b], [k]);
    expect(cmp.rows[0]?.category).toBe("not_comparable");
    const sum = summarize([b, k]);
    expect(sum.pass + sum.fail).toBe(0);
    expect(sum.timed_out).toBe(1);
    expect(sum.infrastructure_error).toBe(1);
  });
  it("redacts the run's capability link from the task", () => {
    expect(redactTask("Buy a kettle. Start here: https://w.example/s/abcdefghijk/")).not.toMatch(/\/s\/abc/);
  });
});
