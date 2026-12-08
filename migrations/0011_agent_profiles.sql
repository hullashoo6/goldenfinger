-- Agent profiles (directive 2026-12-08, section 11): reusable descriptions of the agents a workspace tests.
-- Unknown fields stay NULL ("unknown"), never invented. Each run keeps an immutable snapshot of the profile it was
-- created with, so editing a profile never rewrites the metadata of completed runs.
CREATE TABLE agent_profiles (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  provider TEXT,
  model_name TEXT,
  model_version TEXT,
  agent_version TEXT,
  framework TEXT,
  tools TEXT,
  observation_mode TEXT,
  capabilities TEXT,
  memory TEXT,
  prompt_ref TEXT,
  default_protocol TEXT,
  notes TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX agent_profiles_workspace ON agent_profiles(workspace_id, archived, name);

ALTER TABLE runs ADD COLUMN agent_profile_id TEXT;
ALTER TABLE runs ADD COLUMN agent_snapshot_json TEXT;
CREATE INDEX runs_workspace_status ON runs(workspace_id, status);
CREATE INDEX runs_agent_profile ON runs(agent_profile_id);

-- Runs created together for several agents on one identical environment share a batch id (matched batch).
ALTER TABLE runs ADD COLUMN batch_id TEXT;
CREATE INDEX runs_batch ON runs(batch_id);
