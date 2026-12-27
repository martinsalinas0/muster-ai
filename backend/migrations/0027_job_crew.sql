-- 0027_job_crew
-- Everyone on a job besides its main employee and main contractor, which stay
-- on the job itself. They see and do the same as the main ones.

CREATE TABLE job_crew (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id     uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  job_id         uuid NOT NULL,
  employee_id    uuid,
  contractor_id  uuid,
  position       integer NOT NULL,
  UNIQUE (company_id, id),
  UNIQUE (company_id, job_id, employee_id),
  UNIQUE (company_id, job_id, contractor_id),
  CHECK (num_nonnulls(employee_id, contractor_id) = 1),
  CONSTRAINT job_crew_job_fkey
    FOREIGN KEY (company_id, job_id) REFERENCES jobs (company_id, id) ON DELETE CASCADE,
  CONSTRAINT job_crew_employee_fkey
    FOREIGN KEY (company_id, employee_id) REFERENCES employees (company_id, id) ON DELETE CASCADE,
  CONSTRAINT job_crew_contractor_fkey
    FOREIGN KEY (company_id, contractor_id) REFERENCES contractors (company_id, id) ON DELETE CASCADE
);

CREATE INDEX job_crew_company_employee_idx ON job_crew (company_id, employee_id);
CREATE INDEX job_crew_company_contractor_idx ON job_crew (company_id, contractor_id);
