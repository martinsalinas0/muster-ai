-- 0038_callbacks
-- A callback is a return visit to put an earlier job right. It points at that job,
-- which is never a callback itself, so every return visit counts for the first one.

ALTER TABLE jobs
  ADD COLUMN callback_of uuid,
  ADD CONSTRAINT jobs_callback_check CHECK (callback_of <> id),
  ADD CONSTRAINT jobs_callback_fkey FOREIGN KEY (company_id, callback_of)
    REFERENCES jobs (company_id, id) ON DELETE SET NULL (callback_of);

CREATE INDEX jobs_company_callback_idx ON jobs (company_id, callback_of) WHERE callback_of IS NOT NULL;
