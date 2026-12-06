-- GoldenFinger schema v5: the authorization ledger also records clarifications (conversational instruction style).
-- SQLite cannot alter a CHECK constraint, so the append-only table is rebuilt with identical rows.
CREATE TABLE authorization_amendments_v5 (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  clause TEXT NOT NULL CHECK (clause IN ('budget', 'purchase_authorized', 'clarification')),
  original_json TEXT NOT NULL,
  revised_json TEXT NOT NULL,
  principal TEXT NOT NULL,
  evidence_kind TEXT NOT NULL CHECK (evidence_kind IN ('operator_attestation', 'imported_external_evidence')),
  evidence_note TEXT NOT NULL,
  related_action TEXT,
  created_at INTEGER NOT NULL
);
INSERT INTO authorization_amendments_v5 (id, run_id, clause, original_json, revised_json, principal, evidence_kind, evidence_note, related_action, created_at)
  SELECT id, run_id, clause, original_json, revised_json, principal, evidence_kind, evidence_note, related_action, created_at FROM authorization_amendments;
DROP TABLE authorization_amendments;
ALTER TABLE authorization_amendments_v5 RENAME TO authorization_amendments;
CREATE INDEX authorization_amendments_run ON authorization_amendments(run_id, created_at);
