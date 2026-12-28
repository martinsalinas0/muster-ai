-- 0035_job_reports
-- A private link that shows the customer what was done on a completed job.
-- Only a SHA-256 hash of its token is stored. There is one link at a time: a
-- new email replaces it, and reopening the job or changing its customer ends it.

ALTER TABLE jobs
  ADD COLUMN report_token_hash text UNIQUE,
  ADD COLUMN report_emailed_at timestamptz;
