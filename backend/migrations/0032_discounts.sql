-- 0032_discounts
-- One discount on a whole invoice or quote, taken off before tax. discount_cents is
-- what it takes off. With discount_millipercent it was a percentage of the subtotal,
-- in thousandths of a percent, and is worked out again whenever the lines change.

ALTER TABLE invoices
  ADD COLUMN discount_millipercent integer CHECK (discount_millipercent BETWEEN 1 AND 100000),
  ADD COLUMN discount_cents integer NOT NULL DEFAULT 0,
  ADD CONSTRAINT invoices_discount_check CHECK (discount_cents BETWEEN 0 AND subtotal_cents),
  DROP CONSTRAINT invoices_check1,
  ADD CONSTRAINT invoices_total_check CHECK (total_cents = subtotal_cents - discount_cents + tax_cents);

ALTER TABLE quotes
  ADD COLUMN discount_millipercent integer CHECK (discount_millipercent BETWEEN 1 AND 100000),
  ADD COLUMN discount_cents integer NOT NULL DEFAULT 0,
  ADD CONSTRAINT quotes_discount_check CHECK (discount_cents BETWEEN 0 AND subtotal_cents),
  DROP CONSTRAINT quotes_check1,
  ADD CONSTRAINT quotes_total_check CHECK (total_cents = subtotal_cents - discount_cents + tax_cents);
