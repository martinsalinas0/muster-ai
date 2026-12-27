-- 0030_company_requests
-- Companies join by invitation. Someone asks for access or is invited directly,
-- and whoever runs Muster (an operator) sends them a link that works once.
-- Not a tenant table: a request exists before its company does.

CREATE TABLE company_requests (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email              text NOT NULL CHECK (length(email) BETWEEN 3 AND 254),
  -- What they typed on the form. Empty when they were invited directly.
  from_form          boolean NOT NULL,
  first_name         text CHECK (length(btrim(first_name)) BETWEEN 1 AND 100),
  last_name          text CHECK (length(btrim(last_name)) BETWEEN 1 AND 100),
  company_name       text CHECK (length(btrim(company_name)) BETWEEN 1 AND 200),
  phone              text CHECK (length(phone) <= 50),
  trade              text CHECK (length(trade) <= 100),
  team_size          text CHECK (team_size IN ('1', '2-5', '6-20', '21-50', '51+')),
  message            text CHECK (length(message) <= 2000),
  status             text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'invited', 'joined', 'declined')),
  -- Only a SHA-256 hash of the link's token. Set exactly while invited.
  invite_token_hash  text UNIQUE,
  invite_expires_at  timestamptz,
  invited_at         timestamptz,
  -- When the operators were emailed about it. Empty when over the daily limit.
  notified_at        timestamptz,
  -- What it became.
  company_id         uuid REFERENCES companies (id) ON DELETE SET NULL,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT from_form OR (first_name IS NOT NULL AND last_name IS NOT NULL AND company_name IS NOT NULL)),
  CHECK ((status = 'invited') = (invite_token_hash IS NOT NULL)),
  CHECK ((invite_token_hash IS NULL) = (invite_expires_at IS NULL)),
  CHECK (company_id IS NULL OR status = 'joined')
);

CREATE UNIQUE INDEX company_requests_email_lower_key ON company_requests (lower(email));
CREATE INDEX company_requests_status_idx ON company_requests (status, created_at DESC);
CREATE INDEX company_requests_created_idx ON company_requests (created_at DESC);
CREATE INDEX company_requests_company_idx ON company_requests (company_id) WHERE company_id IS NOT NULL;

CREATE TRIGGER company_requests_set_updated_at BEFORE UPDATE ON company_requests
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Who runs Muster. Set only with `npm run operator`. Always an owner, because
-- nobody else can change an owner's login.
ALTER TABLE users
  ADD COLUMN is_operator boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT users_operator_is_owner CHECK (NOT is_operator OR role = 'owner');

CREATE INDEX users_operator_idx ON users (id) WHERE is_operator;
