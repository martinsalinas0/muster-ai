-- 0012_quote_answer_emails
-- Owners are always emailed when a customer answers a quote. This adds the
-- company's admins, when the owner turns it on.

ALTER TABLE companies ADD COLUMN email_admins_on_quote_answer boolean NOT NULL DEFAULT false;
