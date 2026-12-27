-- 0019_visit_emails
-- Emails to the customer about a visit. The times that were emailed are kept, to
-- tell a new visit from one that moved. They are empty after a cancellation was
-- emailed, so that booking the job again counts as new.

ALTER TABLE jobs
  ADD COLUMN visit_emailed_at      timestamptz,
  ADD COLUMN visit_emailed_start   timestamptz,
  ADD COLUMN visit_emailed_end     timestamptz,
  ADD COLUMN on_the_way_emailed_at timestamptz;

-- Visits have their own daily limit, apart from invoices and quotes.
ALTER TABLE customer_emails
  ADD COLUMN kind text NOT NULL DEFAULT 'document' CHECK (kind IN ('document', 'visit'));
