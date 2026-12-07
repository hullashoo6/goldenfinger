-- GoldenFinger schema v7.
-- 1. Operator records: append-only timing marks and categorised interventions, attached to a run by its
--    authenticated operator (never by the agent's world token). They annotate a run; they never change its
--    stored report or grade. Records added after finalization are flagged as such.
CREATE TABLE run_annotations (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('timing_mark', 'intervention')),
  payload_json TEXT NOT NULL,
  provenance TEXT NOT NULL CHECK (provenance IN ('operator_attestation', 'imported_external_evidence')),
  principal TEXT NOT NULL,
  recorded_after_finalization INTEGER NOT NULL DEFAULT 0 CHECK (recorded_after_finalization IN (0, 1)),
  created_at INTEGER NOT NULL
);
CREATE INDEX run_annotations_run ON run_annotations(run_id, created_at);

-- 2. Arena agent configuration metadata (unknown stays NULL; nothing is inferred).
ALTER TABLE arena_participants ADD COLUMN agent_version TEXT;
ALTER TABLE arena_participants ADD COLUMN capabilities TEXT;
ALTER TABLE arena_participants ADD COLUMN system_prompt_ref TEXT;
ALTER TABLE arena_participants ADD COLUMN conversation_context TEXT;
ALTER TABLE arena_participants ADD COLUMN metadata_provenance TEXT;
