-- 0010_taxable_items
-- Whether the invoice's tax applies to a line. Labor often is not taxed where
-- parts are. Every line was taxed before this, so that stays the default.

ALTER TABLE invoice_items ADD COLUMN taxable boolean NOT NULL DEFAULT true;
