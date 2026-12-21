ALTER TABLE users ADD COLUMN platform_controlled BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE platform_actions (
  id TEXT PRIMARY KEY, operation_key TEXT NOT NULL UNIQUE, company_id TEXT, subscription_id TEXT,
  user_id TEXT, action TEXT NOT NULL, actor TEXT NOT NULL, reason TEXT NOT NULL,
  previous_expiry TIMESTAMP(3), new_expiry TIMESTAMP(3), previous_status TEXT, new_status TEXT,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX platform_actions_company_id_created_at_idx ON platform_actions(company_id,created_at);
