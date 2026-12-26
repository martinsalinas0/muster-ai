-- 0009_payment_method
-- How each payment was made. Empty for payments recorded before this existed.
-- The reference is a check or receipt number, never a card or account number.

ALTER TABLE invoice_payments
  ADD COLUMN method text CHECK (method IN ('cash', 'check', 'card', 'bank_transfer', 'other')),
  ADD COLUMN reference text CHECK (length(reference) <= 100);
