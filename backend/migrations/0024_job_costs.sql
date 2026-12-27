-- 0024_job_costs
-- What a job cost the company, such as parts and what the contractor charged.
-- Only owners and admins ever see these.

CREATE TABLE job_costs (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id       uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  job_id           uuid NOT NULL,
  kind             text NOT NULL CHECK (kind IN ('part', 'contractor', 'other')),
  description      text CHECK (length(description) <= 200),
  amount_cents     integer NOT NULL CHECK (amount_cents > 0),
  updated_by_name  text NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, job_id) REFERENCES jobs (company_id, id) ON DELETE CASCADE
);

CREATE INDEX job_costs_company_job_idx ON job_costs (company_id, job_id);

CREATE TRIGGER job_costs_set_updated_at BEFORE UPDATE ON job_costs
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
