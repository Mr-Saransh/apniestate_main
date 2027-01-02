ALTER TABLE "milestones" ADD COLUMN IF NOT EXISTS "work_details" TEXT;
ALTER TABLE "milestones" ADD COLUMN IF NOT EXISTS "pending_reason" TEXT;
ALTER TABLE "milestones" ADD COLUMN IF NOT EXISTS "problem_statement" TEXT;
ALTER TABLE "milestones" ADD COLUMN IF NOT EXISTS "supervisor_submitted_at" TIMESTAMP(3);
