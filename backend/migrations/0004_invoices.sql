-- 0004_invoices
-- Bills to customers. Being past due is not stored: it follows from the due
-- date. Totals are computed by the server from the items and kept here.

-- The last number given out per company. Kept apart from the invoices so that
-- the number of a deleted draft is never used again.
CREATE TABLE invoice_counters (
  company_id   uuid PRIMARY KEY REFERENCES companies (id) ON DELETE CASCADE,
  last_number  integer NOT NULL
);

CREATE TABLE invoices (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  number            integer NOT NULL,
  customer_id       uuid NOT NULL,
  job_id            uuid,
  status            text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'paid', 'void')),
  issued_on         date NOT NULL,
  due_on            date NOT NULL,
  message           text,
  -- Thousandths of a percent: 8875 is 8.875%.
  tax_millipercent  integer NOT NULL DEFAULT 0 CHECK (tax_millipercent BETWEEN 0 AND 100000),
  subtotal_cents    integer NOT NULL CHECK (subtotal_cents >= 0),
  tax_cents         integer NOT NULL CHECK (tax_cents >= 0),
  total_cents       integer NOT NULL,
  sent_at           timestamptz,
  paid_at           timestamptz,
  voided_at         timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  UNIQUE (company_id, number),
  CHECK (due_on >= issued_on),
  CHECK (total_cents = subtotal_cents + tax_cents),
  CHECK ((status = 'paid') = (paid_at IS NOT NULL)),
  CHECK ((status = 'void') = (voided_at IS NOT NULL)),
  FOREIGN KEY (company_id, customer_id)
    REFERENCES customers (company_id, id),
  FOREIGN KEY (company_id, job_id)
    REFERENCES jobs (company_id, id) ON DELETE SET NULL (job_id)
);

CREATE INDEX invoices_company_status_due_idx ON invoices (company_id, status, due_on);
CREATE INDEX invoices_company_customer_idx ON invoices (company_id, customer_id);
CREATE INDEX invoices_company_job_idx ON invoices (company_id, job_id);

CREATE TABLE invoice_items (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  invoice_id        uuid NOT NULL,
  position          integer NOT NULL,
  description       text NOT NULL CHECK (length(btrim(description)) BETWEEN 1 AND 500),
  quantity          numeric(6, 2) NOT NULL CHECK (quantity > 0),
  unit_price_cents  integer NOT NULL CHECK (unit_price_cents >= 0),
  amount_cents      integer NOT NULL CHECK (amount_cents >= 0),
  UNIQUE (company_id, id),
  UNIQUE (company_id, invoice_id, position),
  FOREIGN KEY (company_id, invoice_id)
    REFERENCES invoices (company_id, id) ON DELETE CASCADE
);

CREATE TRIGGER invoices_set_updated_at BEFORE UPDATE ON invoices
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
