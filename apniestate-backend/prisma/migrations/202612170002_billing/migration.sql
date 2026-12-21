CREATE TABLE "billing_orders" (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, company_id TEXT, plan TEXT NOT NULL,
  duration_months INTEGER NOT NULL, renewal BOOLEAN NOT NULL, amount_paise INTEGER NOT NULL,
  currency TEXT NOT NULL, payment_id TEXT UNIQUE, subscription_id TEXT UNIQUE,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, activated_at TIMESTAMP(3)
);
CREATE INDEX billing_orders_company_id_created_at_idx ON billing_orders(company_id, created_at);
CREATE INDEX subscriptions_company_id_created_at_idx ON subscriptions(company_id, created_at);
