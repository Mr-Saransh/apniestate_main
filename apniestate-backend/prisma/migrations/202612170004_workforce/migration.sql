ALTER TABLE hrm_attendances
  ADD COLUMN checked_in_at TIMESTAMP(3), ADD COLUMN checked_out_at TIMESTAMP(3),
  ADD COLUMN check_in_key TEXT, ADD COLUMN check_out_key TEXT;
CREATE TABLE field_requests (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL, project_id TEXT NOT NULL, site_id TEXT NOT NULL,
  supervisor_id TEXT NOT NULL, requester_id TEXT NOT NULL, request_id TEXT UNIQUE NOT NULL, response_id TEXT,
  status TEXT NOT NULL, created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, expires_at TIMESTAMP(3) NOT NULL,
  UNIQUE(company_id,site_id,supervisor_id)
);
CREATE TABLE field_events (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL, project_id TEXT NOT NULL, site_id TEXT NOT NULL,
  supervisor_id TEXT NOT NULL, attendance_id TEXT, submission_id TEXT NOT NULL, action TEXT NOT NULL,
  latitude DOUBLE PRECISION, longitude DOUBLE PRECISION, accuracy DOUBLE PRECISION,
  captured_at TIMESTAMP(3) NOT NULL, received_at TIMESTAMP(3) NOT NULL, distance_m DOUBLE PRECISION,
  result TEXT NOT NULL, review BOOLEAN NOT NULL, reason TEXT,
  UNIQUE(company_id,site_id,supervisor_id)
);
