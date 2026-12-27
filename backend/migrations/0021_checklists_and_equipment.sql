-- 0021_checklists_and_equipment
-- Saved lists of steps, which are copied onto jobs and never linked, so changing
-- one leaves existing jobs alone. And the equipment customers have.

CREATE TABLE checklists (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  name        text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  items       text[] NOT NULL CHECK (cardinality(items) BETWEEN 1 AND 50),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id)
);

CREATE UNIQUE INDEX checklists_company_name_key ON checklists (company_id, lower(name));

CREATE TRIGGER checklists_set_updated_at BEFORE UPDATE ON checklists
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE job_checklist_items (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id       uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  job_id           uuid NOT NULL,
  position         integer NOT NULL,
  text             text NOT NULL CHECK (length(btrim(text)) BETWEEN 1 AND 300),
  done_at          timestamptz,
  done_by_user_id  uuid,
  -- Copied, so it stays when the login is deleted.
  done_by_name     text,
  UNIQUE (company_id, id),
  UNIQUE (company_id, job_id, position),
  CHECK ((done_at IS NULL) = (done_by_name IS NULL)),
  FOREIGN KEY (company_id, job_id) REFERENCES jobs (company_id, id) ON DELETE CASCADE,
  FOREIGN KEY (company_id, done_by_user_id)
    REFERENCES users (company_id, id) ON DELETE SET NULL (done_by_user_id)
);

CREATE INDEX job_checklist_items_company_user_idx ON job_checklist_items (company_id, done_by_user_id);

CREATE TABLE equipment (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id       uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  customer_id      uuid NOT NULL,
  name             text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  make             text,
  model            text,
  serial_number    text,
  location         text,
  installed_on     date,
  -- The last day of the warranty.
  warranty_until   date,
  -- Internal: never shown to customers or contractors.
  notes            text,
  is_active        boolean NOT NULL DEFAULT true,
  -- Who last changed it.
  updated_by_name  text NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, customer_id) REFERENCES customers (company_id, id) ON DELETE CASCADE
);

CREATE INDEX equipment_company_customer_idx ON equipment (company_id, customer_id);

CREATE TRIGGER equipment_set_updated_at BEFORE UPDATE ON equipment
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- What a job is about. This is also what its contractor sees.
CREATE TABLE job_equipment (
  company_id    uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  job_id        uuid NOT NULL,
  equipment_id  uuid NOT NULL,
  PRIMARY KEY (company_id, job_id, equipment_id),
  FOREIGN KEY (company_id, job_id) REFERENCES jobs (company_id, id) ON DELETE CASCADE,
  FOREIGN KEY (company_id, equipment_id) REFERENCES equipment (company_id, id) ON DELETE CASCADE
);

CREATE INDEX job_equipment_company_equipment_idx ON job_equipment (company_id, equipment_id);
