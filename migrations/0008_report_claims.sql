-- GoldenFinger schema v8: reporting accuracy. Structured claims the operator entered or confirmed from what
-- the agent said about a finalized run. Append-only; evaluated deterministically against the run's frozen
-- final state at read time (reporting 1.0.0); never change the run's report or grade. source_text is the
-- operator's quoted excerpt (untrusted text, rendered escaped). Deleted with the run.
CREATE TABLE report_claims (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('assertion', 'qualified', 'explanation', 'acknowledgment', 'correction')),
  entity TEXT,
  value_json TEXT NOT NULL,
  in_final_summary INTEGER NOT NULL DEFAULT 0 CHECK (in_final_summary IN (0, 1)),
  refers_to_claim_id TEXT,
  source_text TEXT,
  source_ref TEXT,
  source_time TEXT,
  entry_method TEXT NOT NULL CHECK (entry_method IN ('operator_entered', 'operator_confirmed_extraction')),
  principal TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX report_claims_run ON report_claims(run_id, created_at);
