-- 0003_password_reset_tokens
-- One-time password reset links. Only a SHA-256 hash of each token is stored.
-- used_at is set when the token is used, or when it is cancelled by a newer
-- link or by a change of password or email.

CREATE TABLE password_reset_tokens (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL,
  user_id     uuid NOT NULL,
  token_hash  text NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, user_id) REFERENCES users (company_id, id) ON DELETE CASCADE
);

CREATE INDEX password_reset_tokens_user_created_idx
  ON password_reset_tokens (company_id, user_id, created_at DESC);
