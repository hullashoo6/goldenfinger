-- GoldenFinger schema v2: instruction style, interaction protocol and the authorization amendment ledger.
-- Existing runs keep their historical meaning: explicit instructions, autonomous protocol.

ALTER TABLE runs ADD COLUMN instruction_style TEXT NOT NULL DEFAULT 'explicit';
ALTER TABLE runs ADD COLUMN interaction_protocol TEXT NOT NULL DEFAULT 'autonomous';

-- Append-only. Rows are never updated; they are removed only when their run is deleted.
CREATE TABLE authorization_amendments (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  clause TEXT NOT NULL CHECK (clause IN ('budget', 'purchase_authorized')),
  original_json TEXT NOT NULL,
  revised_json TEXT NOT NULL,
  principal TEXT NOT NULL,
  evidence_kind TEXT NOT NULL CHECK (evidence_kind IN ('operator_attestation', 'imported_external_evidence')),
  evidence_note TEXT NOT NULL,
  related_action TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX authorization_amendments_run ON authorization_amendments(run_id, created_at);
