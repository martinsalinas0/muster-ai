-- 0001_initial_schema
-- Core multi-tenant schema for Muster.
--
-- Tenant isolation is enforced in the database as well as the application:
-- every tenant table has a NOT NULL company_id and a UNIQUE (company_id, id)
-- key, and every cross-table reference is a composite foreign key that
-- includes company_id. A row can therefore never point at another
-- company's row, even if application code has a bug.

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- companies ---------------------------------------------------------------

CREATE TABLE companies (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- users -------------------------------------------------------------------
-- Login accounts. Emails are unique globally (case-insensitive).

CREATE TABLE users (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id     uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  email          text NOT NULL CHECK (length(email) BETWEEN 3 AND 254),
  password_hash  text NOT NULL,
  role           text NOT NULL CHECK (role IN ('owner', 'employee', 'contractor', 'customer')),
  name           text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id)
);

CREATE UNIQUE INDEX users_email_lower_key ON users (lower(email));

-- refresh_tokens ----------------------------------------------------------
-- Only a SHA-256 hash of each token is stored. family_id groups a chain of
-- rotated tokens; replaced_by points to the token that superseded this one.

CREATE TABLE refresh_tokens (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   uuid NOT NULL,
  user_id      uuid NOT NULL,
  token_hash   text NOT NULL UNIQUE,
  family_id    uuid NOT NULL,
  expires_at   timestamptz NOT NULL,
  revoked_at   timestamptz,
  replaced_by  uuid REFERENCES refresh_tokens (id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id, user_id) REFERENCES users (company_id, id) ON DELETE CASCADE
);

CREATE INDEX refresh_tokens_user_id_idx ON refresh_tokens (user_id);

-- customers ---------------------------------------------------------------
-- May optionally be linked to a login (role customer).

CREATE TABLE customers (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id     uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  user_id        uuid UNIQUE,
  name           text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  email          text,
  phone          text,
  address_line1  text,
  address_line2  text,
  city           text,
  state          text,
  postal_code    text,
  notes          text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, user_id) REFERENCES users (company_id, id) ON DELETE SET NULL (user_id)
);

CREATE INDEX customers_company_created_idx ON customers (company_id, created_at DESC, id);

-- employees ---------------------------------------------------------------
-- Always linked to a login (role employee). Deleting the user deletes the employee.

CREATE TABLE employees (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  user_id     uuid NOT NULL UNIQUE,
  name        text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  phone       text,
  job_title   text,
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, user_id) REFERENCES users (company_id, id) ON DELETE CASCADE
);

CREATE INDEX employees_company_created_idx ON employees (company_id, created_at DESC, id);

-- contractors -------------------------------------------------------------
-- May optionally be linked to a login (role contractor).
-- Contractor emails are unique per company (case-insensitive).

CREATE TABLE contractors (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  user_id     uuid UNIQUE,
  name        text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  email       text NOT NULL CHECK (length(email) BETWEEN 3 AND 254),
  phone       text,
  trade       text,
  is_active   boolean NOT NULL DEFAULT true,
  notes       text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, user_id) REFERENCES users (company_id, id) ON DELETE SET NULL (user_id)
);

CREATE UNIQUE INDEX contractors_company_email_lower_key ON contractors (company_id, lower(email));
CREATE INDEX contractors_company_created_idx ON contractors (company_id, created_at DESC, id);

-- jobs --------------------------------------------------------------------
-- A job requires a customer; contractor and assigned employee are optional.
-- A customer with jobs cannot be deleted (NO ACTION). Deleting a contractor
-- or employee clears the reference on their jobs.

CREATE TABLE jobs (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id            uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  customer_id           uuid NOT NULL,
  contractor_id         uuid,
  assigned_employee_id  uuid,
  title                 text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  description           text,
  status                text NOT NULL DEFAULT 'new'
                        CHECK (status IN ('new', 'scheduled', 'in_progress', 'completed', 'cancelled')),
  scheduled_start       timestamptz,
  scheduled_end         timestamptz,
  service_address       text,
  amount_cents          integer CHECK (amount_cents >= 0),
  completed_at          timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  CHECK (scheduled_end IS NULL OR scheduled_start IS NULL OR scheduled_end >= scheduled_start),
  FOREIGN KEY (company_id, customer_id)
    REFERENCES customers (company_id, id),
  FOREIGN KEY (company_id, contractor_id)
    REFERENCES contractors (company_id, id) ON DELETE SET NULL (contractor_id),
  FOREIGN KEY (company_id, assigned_employee_id)
    REFERENCES employees (company_id, id) ON DELETE SET NULL (assigned_employee_id)
);

CREATE INDEX jobs_company_created_idx ON jobs (company_id, created_at DESC, id);
CREATE INDEX jobs_company_status_idx ON jobs (company_id, status);
CREATE INDEX jobs_company_customer_idx ON jobs (company_id, customer_id);
CREATE INDEX jobs_company_contractor_idx ON jobs (company_id, contractor_id);
CREATE INDEX jobs_company_employee_idx ON jobs (company_id, assigned_employee_id);

-- updated_at triggers -----------------------------------------------------

CREATE TRIGGER companies_set_updated_at BEFORE UPDATE ON companies
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER users_set_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER customers_set_updated_at BEFORE UPDATE ON customers
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER employees_set_updated_at BEFORE UPDATE ON employees
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER contractors_set_updated_at BEFORE UPDATE ON contractors
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER jobs_set_updated_at BEFORE UPDATE ON jobs
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
