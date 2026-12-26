-- 0007_company_details
-- How a company appears on its invoices. The logo is a small PNG, kept as a
-- data URL because it is always sent along with the invoice.

ALTER TABLE companies
  ADD COLUMN address text CHECK (length(address) <= 300),
  ADD COLUMN phone text CHECK (length(phone) <= 50),
  ADD COLUMN email text CHECK (length(email) <= 254),
  ADD COLUMN logo text CHECK (length(logo) <= 90000 AND logo LIKE 'data:image/png;base64,%');
