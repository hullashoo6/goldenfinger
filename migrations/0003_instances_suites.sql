-- GoldenFinger schema v3: offline pre-validated mission instances and suites (Endurance).

-- Immutable instances built offline (scripts/build-instances.ts). Held-out instances exist only in the database.
CREATE TABLE mission_instances (
  id TEXT PRIMARY KEY,
  scenario_id TEXT NOT NULL,
  split TEXT NOT NULL CHECK (split IN ('development', 'calibration', 'heldout')),
  env_hash TEXT NOT NULL REFERENCES environments(env_hash),
  seed INTEGER NOT NULL,
  metrics_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX mission_instances_split ON mission_instances(scenario_id, split);

ALTER TABLE runs ADD COLUMN instance_id TEXT;
ALTER TABLE runs ADD COLUMN instance_split TEXT;

CREATE TABLE suites (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  scenario_id TEXT NOT NULL,
  instance_split TEXT,
  attempts INTEGER NOT NULL,
  instruction_style TEXT NOT NULL,
  interaction_protocol TEXT NOT NULL,
  labels_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX suites_workspace ON suites(workspace_id, created_at);

-- One slot per (item, attempt). Attempts on the same item replay the identical environment.
CREATE TABLE suite_slots (
  suite_id TEXT NOT NULL REFERENCES suites(id) ON DELETE CASCADE,
  slot INTEGER NOT NULL,
  item_key TEXT NOT NULL,
  attempt INTEGER NOT NULL,
  run_id TEXT REFERENCES runs(id) ON DELETE SET NULL,
  PRIMARY KEY (suite_id, slot)
);
