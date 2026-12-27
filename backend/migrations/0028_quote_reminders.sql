-- 0028_quote_reminders
-- When the customer was last asked about a quote they have not answered. Sent only when someone asks for it.

ALTER TABLE quotes ADD COLUMN reminded_at timestamptz;
