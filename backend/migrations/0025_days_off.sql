-- 0025_days_off
-- Days when an employee or contractor is away, to warn before giving them a job.
-- There is no reason on purpose: why someone is away is private.

CREATE TABLE days_off (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id     uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  employee_id    uuid,
  contractor_id  uuid,
  -- Both days are included.
  starts_on      date NOT NULL,
  ends_on        date NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  CHECK (num_nonnulls(employee_id, contractor_id) = 1),
  CHECK (ends_on >= starts_on),
  CONSTRAINT days_off_employee_fkey
    FOREIGN KEY (company_id, employee_id) REFERENCES employees (company_id, id) ON DELETE CASCADE,
  CONSTRAINT days_off_contractor_fkey
    FOREIGN KEY (company_id, contractor_id) REFERENCES contractors (company_id, id) ON DELETE CASCADE
);

CREATE INDEX days_off_company_ends_idx ON days_off (company_id, ends_on);
CREATE INDEX days_off_company_employee_idx ON days_off (company_id, employee_id);
CREATE INDEX days_off_company_contractor_idx ON days_off (company_id, contractor_id);
