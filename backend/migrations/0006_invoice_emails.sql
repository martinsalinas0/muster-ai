-- 0006_invoice_emails
-- An emailed invoice carries a private link that opens it without a login.
-- Only a SHA-256 hash of the link's token is stored, and there is one link at
-- a time: a new email replaces it, and voiding the invoice removes it.

ALTER TABLE invoices
  ADD COLUMN link_token_hash text UNIQUE,
  ADD COLUMN emailed_at timestamptz,
  ADD COLUMN emailed_to text;

-- Every email sent to a customer, to limit how many a company can send.
CREATE TABLE customer_emails (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  -- The invoice or quote. Not a foreign key: deleting one must not free up the limit.
  document_id  uuid NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id)
);

CREATE INDEX customer_emails_company_created_idx ON customer_emails (company_id, created_at);
