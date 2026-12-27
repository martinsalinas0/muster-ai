-- 0015_price_list
-- Services and parts a company sells, with their usual prices. Invoices and
-- quotes copy from this list, so changing it never changes one already made.
-- Entries are taken off the list (is_active) but never deleted.

CREATE TABLE price_list_items (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  kind              text NOT NULL CHECK (kind IN ('service', 'part')),
  name              text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  unit_price_cents  integer NOT NULL CHECK (unit_price_cents >= 0),
  taxable           boolean NOT NULL DEFAULT true,
  is_active         boolean NOT NULL DEFAULT true,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id)
);

CREATE UNIQUE INDEX price_list_items_company_kind_name_key ON price_list_items (company_id, kind, lower(name));

CREATE TRIGGER price_list_items_set_updated_at BEFORE UPDATE ON price_list_items
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
