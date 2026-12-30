CREATE TABLE IF NOT EXISTS "employee_reports" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "project_id" TEXT,
    "reporter_id" TEXT NOT NULL,
    "reporter_role" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'OTHER',
    "priority" TEXT NOT NULL DEFAULT 'NORMAL',
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "attachment_url" TEXT,
    "is_anonymous" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "builder_reply" TEXT,
    "reviewed_by" TEXT,
    "reviewed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employee_reports_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "idx_emp_report_company_status" ON "employee_reports"("company_id", "status", "created_at");
CREATE INDEX IF NOT EXISTS "idx_emp_report_reporter" ON "employee_reports"("company_id", "reporter_id");

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'employee_reports_company_id_fkey') THEN
        ALTER TABLE "employee_reports" ADD CONSTRAINT "employee_reports_company_id_fkey"
            FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'employee_reports_project_id_fkey') THEN
        ALTER TABLE "employee_reports" ADD CONSTRAINT "employee_reports_project_id_fkey"
            FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'employee_reports_reporter_id_fkey') THEN
        ALTER TABLE "employee_reports" ADD CONSTRAINT "employee_reports_reporter_id_fkey"
            FOREIGN KEY ("reporter_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'employee_reports_reviewed_by_fkey') THEN
        ALTER TABLE "employee_reports" ADD CONSTRAINT "employee_reports_reviewed_by_fkey"
            FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;
