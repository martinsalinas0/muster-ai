-- 0013_customer_access
-- Which parts of a customer the employee and contractor roles may see, besides
-- the name. A company without a row for a role gets the defaults in
-- src/modules/customer-access. Notes are internal: never for contractors.

CREATE TABLE customer_access (
  company_id  uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  role        text NOT NULL CHECK (role IN ('employee', 'contractor')),
  phone       boolean NOT NULL,
  email       boolean NOT NULL,
  address     boolean NOT NULL,
  notes       boolean NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, role),
  CHECK (role <> 'contractor' OR NOT notes)
);

CREATE TRIGGER customer_access_set_updated_at BEFORE UPDATE ON customer_access
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
