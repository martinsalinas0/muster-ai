-- 0039_email_changes
-- A new login email that its owner still has to confirm, with the link sent to
-- it. Only a SHA-256 hash of each token is stored. used_at is set when the link
-- is used, or when a newer link or a change of password or email cancels it.

CREATE TABLE email_changes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL,
  user_id     uuid NOT NULL,
  email       text NOT NULL,
  token_hash  text NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, user_id) REFERENCES users (company_id, id) ON DELETE CASCADE
);

CREATE INDEX email_changes_user_created_idx ON email_changes (company_id, user_id, created_at DESC);
