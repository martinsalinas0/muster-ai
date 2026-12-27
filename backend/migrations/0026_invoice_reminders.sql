-- 0026_invoice_reminders
-- When the customer was last reminded to pay. Sent only when someone asks for it.

ALTER TABLE invoices ADD COLUMN reminded_at timestamptz;
