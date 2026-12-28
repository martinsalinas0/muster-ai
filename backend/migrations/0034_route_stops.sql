-- 0034_route_stops
-- The order in which one person drives to their jobs on one day, once someone
-- changed it. Without rows, the order is by time. A row whose job has moved to
-- another day or person is ignored, and goes away the next time the order is saved.

CREATE TABLE route_stops (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id     uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  employee_id    uuid,
  contractor_id  uuid,
  day            date NOT NULL,
  job_id         uuid NOT NULL,
  position       integer NOT NULL,
  UNIQUE (company_id, id),
  CHECK (num_nonnulls(employee_id, contractor_id) = 1),
  UNIQUE (company_id, employee_id, day, job_id),
  UNIQUE (company_id, contractor_id, day, job_id),
  FOREIGN KEY (company_id, employee_id) REFERENCES employees (company_id, id) ON DELETE CASCADE,
  FOREIGN KEY (company_id, contractor_id) REFERENCES contractors (company_id, id) ON DELETE CASCADE,
  FOREIGN KEY (company_id, job_id) REFERENCES jobs (company_id, id) ON DELETE CASCADE
);

CREATE INDEX route_stops_company_job_idx ON route_stops (company_id, job_id);
