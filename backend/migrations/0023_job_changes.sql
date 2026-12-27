-- 0023_job_changes
-- Who changed what on a job, and when. Kept as it was then: names are copied, so
-- they stay after a person is renamed or deleted. Goes away with the job.

CREATE TABLE job_changes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  job_id      uuid NOT NULL,
  -- Empty when a customer accepted the quote through a private link.
  by_name     text,
  action      text NOT NULL CHECK (action IN ('created', 'repeated', 'changed', 'emailed')),
  -- A list of { field, from, to }.
  changes     jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(changes) = 'array'),
  created_at  timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, job_id) REFERENCES jobs (company_id, id) ON DELETE CASCADE
);

CREATE INDEX job_changes_company_job_idx ON job_changes (company_id, job_id, created_at DESC);
