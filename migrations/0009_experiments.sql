-- GoldenFinger schema v9: linked adaptation experiments (feedback, retest, transfer, retention). An experiment
-- links existing runs (and run-less steps such as corrective feedback) with their conditions. Steps are
-- append-only. A step's run may be deleted (the step then shows a deleted run); deleting the workspace
-- deletes its experiments.
CREATE TABLE experiments (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  agent_label TEXT,
  notes TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX experiments_ws ON experiments(workspace_id, created_at);
CREATE TABLE experiment_steps (
  id TEXT PRIMARY KEY,
  experiment_id TEXT NOT NULL REFERENCES experiments(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('baseline', 'corrective_feedback', 'acknowledgment', 'recovery_attempt', 'same_environment_retest', 'new_environment_transfer', 'structural_transfer', 'delayed_retention')),
  run_id TEXT REFERENCES runs(id) ON DELETE SET NULL,
  conditions_json TEXT NOT NULL,
  note TEXT,
  occurred_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX experiment_steps_exp ON experiment_steps(experiment_id, created_at);
CREATE INDEX experiment_steps_run ON experiment_steps(run_id);
