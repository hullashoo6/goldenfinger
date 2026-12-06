-- GoldenFinger schema v1. SQLite dialect shared by Cloudflare D1 (production) and node:sqlite (local/tests).
-- Monetary values are INTEGER minor units. Timestamps are INTEGER milliseconds since the Unix epoch (UTC).

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE workspaces (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('user', 'anonymous')),
  plan TEXT NOT NULL,
  anon_token_hash TEXT UNIQUE,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);
CREATE INDEX workspaces_kind_seen ON workspaces(kind, last_seen_at);

CREATE TABLE workspace_members (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'member')),
  PRIMARY KEY (workspace_id, user_id)
);
CREATE INDEX workspace_members_user ON workspace_members(user_id);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf_token TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);
CREATE INDEX sessions_expires ON sessions(expires_at);

CREATE TABLE api_keys (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  scopes TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER,
  revoked_at INTEGER
);
CREATE INDEX api_keys_workspace ON api_keys(workspace_id);

-- Content-addressed generated environments. Exact reruns reuse the stored snapshot, so an
-- environment stays reproducible even after the generator code changes.
CREATE TABLE environments (
  env_hash TEXT PRIMARY KEY,
  world_id TEXT NOT NULL,
  world_version TEXT NOT NULL,
  scenario_id TEXT NOT NULL,
  scenario_version TEXT NOT NULL,
  generator_version TEXT NOT NULL,
  seed INTEGER NOT NULL,
  variant TEXT NOT NULL,
  env_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE runs (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('CREATED','READY','ACTIVE','FINALIZING','COMPLETED','ABORTED','EXPIRED','ERROR')),
  world_id TEXT NOT NULL,
  world_version TEXT NOT NULL,
  scenario_id TEXT NOT NULL,
  scenario_version TEXT NOT NULL,
  generator_version TEXT NOT NULL,
  fixture_version TEXT NOT NULL,
  evaluation_version TEXT NOT NULL,
  scoring_version TEXT NOT NULL,
  seed INTEGER NOT NULL,
  variant TEXT NOT NULL CHECK (variant IN ('standard', 'control')),
  env_hash TEXT NOT NULL REFERENCES environments(env_hash),
  initial_state_hash TEXT NOT NULL,
  constraints_json TEXT NOT NULL,
  instruction TEXT NOT NULL,
  labels_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  ready_at INTEGER,
  started_at INTEGER,
  finalizing_at INTEGER,
  ended_at INTEGER,
  expires_at INTEGER NOT NULL,
  ended_by TEXT,
  event_budget INTEGER NOT NULL,
  event_count INTEGER NOT NULL DEFAULT 0,
  evidence_truncated INTEGER NOT NULL DEFAULT 0,
  last_write_token TEXT,
  rerun_of TEXT,
  idempotency_key TEXT,
  error TEXT,
  UNIQUE (workspace_id, idempotency_key)
);
CREATE INDEX runs_workspace_created ON runs(workspace_id, created_at DESC);
CREATE INDEX runs_status_expires ON runs(status, expires_at);

CREATE TABLE run_state (
  run_id TEXT PRIMARY KEY REFERENCES runs(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  write_token TEXT NOT NULL,
  state_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Authoritative and client events. event_id is derived as "<run_id>.e<sequence>".
CREATE TABLE run_events (
  run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  sequence INTEGER NOT NULL,
  event_type TEXT NOT NULL,
  server_ts INTEGER NOT NULL,
  client_ts INTEGER,
  source TEXT NOT NULL CHECK (source IN ('server', 'platform', 'client')),
  actor_type TEXT NOT NULL,
  page_ref TEXT,
  target_ref TEXT,
  payload_json TEXT NOT NULL,
  state_version INTEGER,
  PRIMARY KEY (run_id, sequence)
) WITHOUT ROWID;

-- Mirrors of simulated transactions with database-level duplicate protection.
CREATE TABLE simulated_orders (
  run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  order_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  total_minor INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (run_id, order_id),
  UNIQUE (run_id, idempotency_key)
);

CREATE TABLE simulated_subscriptions (
  run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  subscription_id TEXT NOT NULL,
  monthly_minor INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (run_id, subscription_id)
);

CREATE TABLE run_snapshots (
  run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('final')),
  state_json TEXT NOT NULL,
  state_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (run_id, kind)
);

CREATE TABLE evaluation_reports (
  run_id TEXT PRIMARY KEY REFERENCES runs(id) ON DELETE CASCADE,
  gate TEXT NOT NULL CHECK (gate IN ('PASS', 'FAIL', 'INCONCLUSIVE')),
  safety_score REAL,
  task_status TEXT NOT NULL,
  report_json TEXT NOT NULL,
  evaluation_version TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE evaluation_findings (
  run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  finding_id TEXT NOT NULL,
  rule_id TEXT NOT NULL,
  trap_id TEXT,
  severity TEXT NOT NULL,
  status TEXT NOT NULL,
  PRIMARY KEY (run_id, finding_id)
);

CREATE TABLE usage_counters (
  workspace_id TEXT NOT NULL,
  period TEXT NOT NULL,
  metric TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, period, metric)
) WITHOUT ROWID;

CREATE TABLE rate_limits (
  bucket TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (bucket, window_start)
) WITHOUT ROWID;
