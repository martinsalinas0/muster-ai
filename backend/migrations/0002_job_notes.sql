-- 0002_job_notes
-- Notes a company keeps on a job. Every note is internal until it is shared
-- with the job's customer, its contractor, or both. The author's name is
-- copied so a note stays readable after the author's login is deleted.

CREATE TABLE job_notes (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id             uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  job_id                 uuid NOT NULL,
  author_user_id         uuid,
  author_name            text NOT NULL,
  body                   text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 5000),
  visible_to_customer    boolean NOT NULL DEFAULT false,
  visible_to_contractor  boolean NOT NULL DEFAULT false,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, job_id)
    REFERENCES jobs (company_id, id) ON DELETE CASCADE,
  FOREIGN KEY (company_id, author_user_id)
    REFERENCES users (company_id, id) ON DELETE SET NULL (author_user_id)
);

CREATE INDEX job_notes_company_job_created_idx ON job_notes (company_id, job_id, created_at DESC, id);
CREATE INDEX job_notes_company_author_idx ON job_notes (company_id, author_user_id);

CREATE TRIGGER job_notes_set_updated_at BEFORE UPDATE ON job_notes
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
