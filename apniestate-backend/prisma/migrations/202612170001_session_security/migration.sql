ALTER TABLE "refresh_tokens" ADD COLUMN "company_id" TEXT, ADD COLUMN "active_role" "Role";
CREATE TABLE "auth_rate_limits" (
  "key" TEXT PRIMARY KEY,
  "attempts" INTEGER NOT NULL,
  "reset_at" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "auth_rate_limits_reset_at_idx" ON "auth_rate_limits" ("reset_at");
