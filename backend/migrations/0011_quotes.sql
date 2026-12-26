-- 0011_quotes
-- Prices offered to customers before the work. Accepting one creates its job.
-- Being expired is not stored: it follows from the date.

-- The last number given out per company, as for invoices.
CREATE TABLE quote_counters (
  company_id   uuid PRIMARY KEY REFERENCES companies (id) ON DELETE CASCADE,
  last_number  integer NOT NULL
);

CREATE TABLE quotes (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  number            integer NOT NULL,
  customer_id       uuid NOT NULL,
  -- The job made when the quote was accepted.
  job_id            uuid,
  -- Becomes the title of the job.
  title             text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  status            text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'accepted', 'declined')),
  -- Goes up with every edit, so that nobody accepts a version they have not seen.
  revision          integer NOT NULL DEFAULT 1,
  issued_on         date NOT NULL,
  expires_on        date NOT NULL,
  message           text,
  tax_millipercent  integer NOT NULL DEFAULT 0 CHECK (tax_millipercent BETWEEN 0 AND 100000),
  subtotal_cents    integer NOT NULL CHECK (subtotal_cents >= 0),
  tax_cents         integer NOT NULL CHECK (tax_cents >= 0),
  total_cents       integer NOT NULL,
  deposit_cents     integer,
  sent_at           timestamptz,
  answered_at       timestamptz,
  -- Whether the customer answered, or the company did for them.
  answered_by       text CHECK (answered_by IN ('customer', 'company')),
  link_token_hash   text UNIQUE,
  emailed_at        timestamptz,
  emailed_to        text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  UNIQUE (company_id, number),
  UNIQUE (company_id, job_id),
  CHECK (expires_on >= issued_on),
  CHECK (total_cents = subtotal_cents + tax_cents),
  CHECK (deposit_cents > 0 AND deposit_cents <= total_cents),
  CHECK ((status IN ('accepted', 'declined')) = (answered_at IS NOT NULL)),
  CHECK ((answered_at IS NULL) = (answered_by IS NULL)),
  CHECK (job_id IS NULL OR status = 'accepted'),
  FOREIGN KEY (company_id, customer_id)
    REFERENCES customers (company_id, id),
  FOREIGN KEY (company_id, job_id)
    REFERENCES jobs (company_id, id) ON DELETE SET NULL (job_id)
);

CREATE INDEX quotes_company_status_expires_idx ON quotes (company_id, status, expires_on);
CREATE INDEX quotes_company_customer_idx ON quotes (company_id, customer_id);

CREATE TABLE quote_items (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  quote_id          uuid NOT NULL,
  position          integer NOT NULL,
  description       text NOT NULL CHECK (length(btrim(description)) BETWEEN 1 AND 500),
  quantity          numeric(6, 2) NOT NULL CHECK (quantity > 0),
  unit_price_cents  integer NOT NULL CHECK (unit_price_cents >= 0),
  amount_cents      integer NOT NULL CHECK (amount_cents >= 0),
  taxable           boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, id),
  UNIQUE (company_id, quote_id, position),
  FOREIGN KEY (company_id, quote_id)
    REFERENCES quotes (company_id, id) ON DELETE CASCADE
);

CREATE TRIGGER quotes_set_updated_at BEFORE UPDATE ON quotes
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
