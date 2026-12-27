-- 0016_repeat_jobs
-- A job can repeat. When it is completed or cancelled, the next visit is
-- created from it and next_job_id points there, so it is only created once.
-- Dates move by the calendar of repeat_time_zone: 9:00 stays 9:00.

ALTER TABLE jobs
  ADD COLUMN repeat_every      smallint CHECK (repeat_every BETWEEN 1 AND 52),
  ADD COLUMN repeat_unit       text CHECK (repeat_unit IN ('week', 'month', 'year')),
  ADD COLUMN repeat_time_zone  text,
  ADD COLUMN next_job_id       uuid,
  ADD CONSTRAINT jobs_repeat_check CHECK (
    num_nonnulls(repeat_every, repeat_unit, repeat_time_zone) = 0
    OR (num_nonnulls(repeat_every, repeat_unit, repeat_time_zone) = 3 AND scheduled_start IS NOT NULL)
  ),
  ADD CONSTRAINT jobs_company_id_next_job_id_fkey FOREIGN KEY (company_id, next_job_id)
    REFERENCES jobs (company_id, id) ON DELETE SET NULL (next_job_id);

CREATE INDEX jobs_company_next_job_idx ON jobs (company_id, next_job_id) WHERE next_job_id IS NOT NULL;
