-- 0029_customer_places
-- Where a customer has work done. Everyone has a main place, which is the address
-- on the customer itself, and a landlord may have many more.

CREATE TABLE customer_places (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id     uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  customer_id    uuid NOT NULL,
  -- Its address is read from the customer, so the two can never disagree.
  is_main        boolean NOT NULL DEFAULT false,
  name           text CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  address_line1  text,
  address_line2  text,
  city           text,
  state          text,
  postal_code    text,
  -- Who to call there, such as a tenant, and how to get in. Never shown to the customer.
  contact_name   text,
  contact_phone  text,
  entry_note     text,
  is_active      boolean NOT NULL DEFAULT true,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  -- What the references below use, so that a job never gets another customer's place.
  UNIQUE (company_id, customer_id, id),
  CHECK (is_main = (address_line1 IS NULL)),
  CHECK (NOT is_main OR num_nonnulls(address_line2, city, state, postal_code) = 0),
  CHECK (NOT is_main OR is_active),
  FOREIGN KEY (company_id, customer_id) REFERENCES customers (company_id, id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX customer_places_main_key ON customer_places (company_id, customer_id) WHERE is_main;

CREATE TRIGGER customer_places_set_updated_at BEFORE UPDATE ON customer_places
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- However a customer is added, their main place comes with them.
CREATE FUNCTION add_main_place() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO customer_places (company_id, customer_id, is_main) VALUES (NEW.company_id, NEW.id, true);
  RETURN NULL;
END $$;

CREATE TRIGGER customers_add_main_place AFTER INSERT ON customers
  FOR EACH ROW EXECUTE FUNCTION add_main_place();

INSERT INTO customer_places (company_id, customer_id, is_main) SELECT company_id, id, true FROM customers;

-- With an empty place_id these check nothing.
ALTER TABLE jobs ADD COLUMN place_id uuid,
  ADD CONSTRAINT jobs_place_fkey FOREIGN KEY (company_id, customer_id, place_id)
    REFERENCES customer_places (company_id, customer_id, id) ON DELETE SET NULL (place_id);
ALTER TABLE quotes ADD COLUMN place_id uuid,
  ADD CONSTRAINT quotes_place_fkey FOREIGN KEY (company_id, customer_id, place_id)
    REFERENCES customer_places (company_id, customer_id, id) ON DELETE SET NULL (place_id);
ALTER TABLE equipment ADD COLUMN place_id uuid,
  ADD CONSTRAINT equipment_place_fkey FOREIGN KEY (company_id, customer_id, place_id)
    REFERENCES customer_places (company_id, customer_id, id) ON DELETE SET NULL (place_id);
ALTER TABLE work_requests ADD COLUMN place_id uuid,
  ADD CONSTRAINT work_requests_place_fkey FOREIGN KEY (company_id, customer_id, place_id)
    REFERENCES customer_places (company_id, customer_id, id) ON DELETE SET NULL (place_id);

CREATE INDEX jobs_company_place_idx ON jobs (company_id, place_id);
CREATE INDEX quotes_company_place_idx ON quotes (company_id, place_id);
CREATE INDEX equipment_company_place_idx ON equipment (company_id, place_id);
CREATE INDEX work_requests_company_place_idx ON work_requests (company_id, place_id);

-- Jobs at the customer's own address were at their main place. Others keep only what was typed.
UPDATE jobs j SET place_id = p.id
  FROM customer_places p JOIN customers c ON c.company_id = p.company_id AND c.id = p.customer_id
 WHERE p.company_id = j.company_id AND p.customer_id = j.customer_id AND p.is_main
   AND lower(btrim(j.service_address)) = lower(concat_ws(', ', c.address_line1, c.address_line2, c.city,
         NULLIF(concat_ws(' ', c.state, c.postal_code), '')));

UPDATE equipment e SET place_id = p.id
  FROM customer_places p
 WHERE p.company_id = e.company_id AND p.customer_id = e.customer_id AND p.is_main;
