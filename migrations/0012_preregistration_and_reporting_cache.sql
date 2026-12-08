-- 0012 (2026-12-08, owner-approved): experiment pre-registration and stored reporting summaries.
-- Both columns are nullable additions; no existing row or column changes.
-- arena_benchmarks.preregistration_json: the hypothesis and analysis plan, written once when the benchmark is
--   created and never updated (immutable by design: there is no route that changes it).
-- runs.reporting_summary_json: the run's reporting-accuracy summary, recomputed whenever a claim is added. Claims
--   are only accepted after finalization, when the events, final state and report can no longer change, so the
--   stored summary is exact. Pages that aggregate many runs read it instead of re-evaluating every claim.
ALTER TABLE arena_benchmarks ADD COLUMN preregistration_json TEXT;
ALTER TABLE runs ADD COLUMN reporting_summary_json TEXT;
