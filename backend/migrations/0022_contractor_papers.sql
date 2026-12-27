-- 0022_contractor_papers
-- Licenses and insurance of contractors, with a copy in the private bucket, and
-- whether their W-9 was received. The W-9 itself is never kept: it shows a Social
-- Security number, so a W-9 has nothing but its date.

CREATE TABLE contractor_papers (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id       uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  contractor_id    uuid NOT NULL,
  kind             text NOT NULL CHECK (kind IN ('license', 'insurance', 'w9')),
  number           text CHECK (length(number) <= 100),
  issuer           text CHECK (length(issuer) <= 200),
  -- The last day it counts.
  expires_on       date,
  received_on      date,
  -- A new copy gets a new id, so an old one can never be served in its place.
  file_id          uuid,
  file_type        text CHECK (file_type IN ('jpeg', 'pdf')),
  updated_by_name  text NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  CHECK ((file_id IS NULL) = (file_type IS NULL)),
  CHECK (kind <> 'w9' OR num_nonnulls(number, issuer, expires_on, file_id) = 0),
  CHECK ((kind = 'w9') = (received_on IS NOT NULL)),
  FOREIGN KEY (company_id, contractor_id) REFERENCES contractors (company_id, id) ON DELETE CASCADE
);

CREATE INDEX contractor_papers_company_contractor_idx ON contractor_papers (company_id, contractor_id);
CREATE UNIQUE INDEX contractor_papers_one_w9_key ON contractor_papers (company_id, contractor_id) WHERE kind = 'w9';

CREATE TRIGGER contractor_papers_set_updated_at BEFORE UPDATE ON contractor_papers
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
