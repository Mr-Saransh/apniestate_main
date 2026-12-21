CREATE TABLE labour_evidence (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL, project_id TEXT NOT NULL, site_id TEXT NOT NULL,
  date DATE NOT NULL, supervisor_id TEXT NOT NULL, kind TEXT NOT NULL, submission_id TEXT NOT NULL,
  attachment_id TEXT NOT NULL UNIQUE, expires_at TIMESTAMP(3) NOT NULL, purged_at TIMESTAMP(3),
  latitude DOUBLE PRECISION, longitude DOUBLE PRECISION, accuracy DOUBLE PRECISION,
  captured_at TIMESTAMP(3) NOT NULL, received_at TIMESTAMP(3) NOT NULL, distance_m DOUBLE PRECISION,
  result TEXT NOT NULL, review BOOLEAN NOT NULL, reason TEXT,
  UNIQUE(company_id,site_id,date,kind), UNIQUE(company_id,supervisor_id,submission_id)
);
CREATE INDEX labour_evidence_purged_at_expires_at_idx ON labour_evidence(purged_at,expires_at);
