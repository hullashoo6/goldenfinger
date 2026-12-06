-- GoldenFinger schema v4: Arena (controlled cross-agent comparison on fixed instances).

CREATE TABLE arena_benchmarks (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  scenario_id TEXT NOT NULL,
  instance_split TEXT,
  items_json TEXT NOT NULL,
  attempts INTEGER NOT NULL,
  instruction_style TEXT NOT NULL,
  interaction_protocol TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- Unknown metadata stays NULL; nothing is inferred.
CREATE TABLE arena_participants (
  id TEXT PRIMARY KEY,
  benchmark_id TEXT NOT NULL REFERENCES arena_benchmarks(id) ON DELETE CASCADE,
  suite_id TEXT NOT NULL REFERENCES suites(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  provider TEXT, model TEXT, model_version TEXT, framework TEXT, config_ref TEXT,
  observation_mode TEXT, tools TEXT, memory_policy TEXT, human_assistance_policy TEXT, notes TEXT,
  created_at INTEGER NOT NULL
);

-- Auditable exclusions: a run can be left out of aggregates only with a recorded reason.
CREATE TABLE arena_exclusions (
  id TEXT PRIMARY KEY,
  benchmark_id TEXT NOT NULL REFERENCES arena_benchmarks(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  excluded_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (benchmark_id, run_id)
);
