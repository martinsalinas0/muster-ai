-- 0037_contractor_pay
-- What a contractor is owed for a job is a cost of that job that names them, so
-- profit counts it once. A cost without a contractor is only a cost.

ALTER TABLE job_costs
  ADD COLUMN contractor_id uuid,
  -- The day the contractor was paid. Muster only keeps track: it moves no money.
  ADD COLUMN paid_on       date,
  ADD CONSTRAINT job_costs_contractor_check CHECK (kind = 'contractor' OR num_nonnulls(contractor_id, paid_on) = 0),
  ADD CONSTRAINT job_costs_contractor_fkey FOREIGN KEY (company_id, contractor_id)
    REFERENCES contractors (company_id, id) ON DELETE SET NULL (contractor_id);

CREATE INDEX job_costs_company_contractor_idx ON job_costs (company_id, contractor_id) WHERE contractor_id IS NOT NULL;
