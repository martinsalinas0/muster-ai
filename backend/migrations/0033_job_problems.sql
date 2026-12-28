-- 0033_job_problems
-- Something wrong that someone on a job tells the office about. It stays open
-- until staff mark it as sorted. Customers never learn that these exist. The
-- names are copied, so they stay when a login is deleted.

CREATE TABLE job_problems (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id           uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  job_id               uuid NOT NULL,
  body                 text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 2000),
  reported_by_user_id  uuid,
  reported_by_name     text NOT NULL,
  created_at           timestamptz NOT NULL DEFAULT now(),
  -- When the office was emailed about it, for the daily limit.
  notified_at          timestamptz,
  resolved_at          timestamptz,
  resolved_by_name     text,
  UNIQUE (company_id, id),
  CHECK ((resolved_at IS NULL) = (resolved_by_name IS NULL)),
  FOREIGN KEY (company_id, job_id) REFERENCES jobs (company_id, id) ON DELETE CASCADE,
  FOREIGN KEY (company_id, reported_by_user_id)
    REFERENCES users (company_id, id) ON DELETE SET NULL (reported_by_user_id)
);

CREATE INDEX job_problems_company_job_idx ON job_problems (company_id, job_id, created_at DESC, id);
CREATE INDEX job_problems_company_open_idx ON job_problems (company_id, job_id) WHERE resolved_at IS NULL;
CREATE INDEX job_problems_company_reporter_idx ON job_problems (company_id, reported_by_user_id);
CREATE INDEX job_problems_company_notified_idx ON job_problems (company_id, notified_at);
