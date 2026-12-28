-- 0036_job_supplies
-- What someone has to buy or bring for a job. A name picked from the price list
-- is copied and never linked. These are not costs: they have no price.

CREATE TABLE job_supplies (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  job_id       uuid NOT NULL,
  name         text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  quantity     integer NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 9999),
  got_at       timestamptz,
  -- Copied, so it stays when the login is deleted.
  got_by_name  text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  CHECK ((got_at IS NULL) = (got_by_name IS NULL)),
  FOREIGN KEY (company_id, job_id) REFERENCES jobs (company_id, id) ON DELETE CASCADE
);

CREATE INDEX job_supplies_company_job_idx ON job_supplies (company_id, job_id, created_at, id);
