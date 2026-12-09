-- Dodo Payments billing (2026-12-09). Additive only: new tables, no change to existing ones.
-- Every webhook delivery is recorded once (idempotency); subscriptions set workspaces.plan; one-time purchases
-- (the checkout QA pilot) are listed for the operator.
CREATE TABLE billing_events (
  webhook_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  workspace_id TEXT,
  ref_id TEXT,
  received_at INTEGER NOT NULL
);

CREATE TABLE subscriptions (
  subscription_id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  customer_id TEXT,
  offer TEXT NOT NULL,
  status TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX subscriptions_workspace ON subscriptions(workspace_id);

CREATE TABLE purchases (
  payment_id TEXT PRIMARY KEY,
  workspace_id TEXT REFERENCES workspaces(id) ON DELETE SET NULL,
  customer_id TEXT,
  offer TEXT NOT NULL,
  amount_minor INTEGER,
  currency TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX purchases_workspace ON purchases(workspace_id);
