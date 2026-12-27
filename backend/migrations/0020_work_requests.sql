-- 0020_work_requests
-- People ask for work through the company's public link, or from their customer
-- login. What they typed stays as it is, even after they become a customer.

ALTER TABLE companies
  -- Public on purpose, and shown again to the company, so it is not hashed.
  ADD COLUMN request_code     text UNIQUE,
  ADD COLUMN request_link_on  boolean NOT NULL DEFAULT false,
  ADD CHECK (NOT request_link_on OR request_code IS NOT NULL);

CREATE TABLE work_requests (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id      uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  -- Empty for a request from the link until the company says who it is.
  customer_id     uuid,
  -- Whether a customer sent it from their login. Then it stays theirs.
  from_customer   boolean NOT NULL DEFAULT false,
  first_name      text CHECK (length(btrim(first_name)) BETWEEN 1 AND 200),
  last_name       text CHECK (length(btrim(last_name)) BETWEEN 1 AND 200),
  business_name   text CHECK (length(btrim(business_name)) BETWEEN 1 AND 200),
  name            text NOT NULL
    GENERATED ALWAYS AS (COALESCE(business_name, first_name || COALESCE(' ' || last_name, ''))) STORED,
  email           text,
  phone           text,
  address_line1   text,
  address_line2   text,
  city            text,
  state           text,
  postal_code     text,
  description     text NOT NULL CHECK (length(btrim(description)) BETWEEN 1 AND 2000),
  preferred_time  text,
  status          text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'accepted', 'declined')),
  -- What it became.
  job_id          uuid,
  quote_id        uuid,
  -- When the company was emailed about it. Empty when over the daily limit.
  notified_at     timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  CHECK (first_name IS NOT NULL OR business_name IS NOT NULL),
  CHECK (job_id IS NULL OR quote_id IS NULL),
  CHECK ((job_id IS NULL AND quote_id IS NULL) OR status = 'accepted'),
  FOREIGN KEY (company_id, customer_id)
    REFERENCES customers (company_id, id) ON DELETE SET NULL (customer_id),
  FOREIGN KEY (company_id, job_id)
    REFERENCES jobs (company_id, id) ON DELETE SET NULL (job_id),
  FOREIGN KEY (company_id, quote_id)
    REFERENCES quotes (company_id, id) ON DELETE SET NULL (quote_id)
);

CREATE INDEX work_requests_company_status_idx ON work_requests (company_id, status, created_at DESC);
CREATE INDEX work_requests_company_created_idx ON work_requests (company_id, created_at DESC);
CREATE INDEX work_requests_company_customer_idx ON work_requests (company_id, customer_id);
-- For the foreign keys, when a job or quote is deleted.
CREATE INDEX work_requests_company_job_idx ON work_requests (company_id, job_id) WHERE job_id IS NOT NULL;
CREATE INDEX work_requests_company_quote_idx ON work_requests (company_id, quote_id) WHERE quote_id IS NOT NULL;

CREATE TRIGGER work_requests_set_updated_at BEFORE UPDATE ON work_requests
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
