-- 0008_invoice_payments
-- Money received for an invoice, in one or more parts. An invoice is paid once
-- its payments reach the total. paid_cents is their sum, kept by the server.

CREATE TABLE invoice_payments (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  invoice_id    uuid NOT NULL,
  amount_cents  integer NOT NULL CHECK (amount_cents > 0),
  received_on   date NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, invoice_id)
    REFERENCES invoices (company_id, id) ON DELETE CASCADE
);

CREATE INDEX invoice_payments_company_invoice_idx ON invoice_payments (company_id, invoice_id);
CREATE INDEX invoice_payments_company_received_idx ON invoice_payments (company_id, received_on);

ALTER TABLE invoices
  ADD COLUMN paid_cents integer NOT NULL DEFAULT 0,
  -- What the customer is asked to pay before the work starts.
  ADD COLUMN deposit_cents integer;

-- Invoices marked as paid before now were paid in full, in one go.
INSERT INTO invoice_payments (company_id, invoice_id, amount_cents, received_on)
  SELECT company_id, id, total_cents, (paid_at AT TIME ZONE 'UTC')::date
  FROM invoices WHERE status = 'paid' AND total_cents > 0;
UPDATE invoices SET paid_cents = total_cents WHERE status = 'paid';

ALTER TABLE invoices
  ADD CHECK (paid_cents BETWEEN 0 AND total_cents),
  ADD CHECK (deposit_cents > 0 AND deposit_cents <= total_cents);
