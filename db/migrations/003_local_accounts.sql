ALTER TABLE users ALTER COLUMN github_id DROP NOT NULL;
ALTER TABLE users ADD COLUMN github_login text;
UPDATE users SET github_login = username WHERE github_id IS NOT NULL;

-- Profile queries select users.*. Keep password material out of those results.
CREATE TABLE local_credentials (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  password_hash text NOT NULL
);

CREATE TABLE local_auth_attempts (
  bucket text PRIMARY KEY,
  attempts integer NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX ON local_auth_attempts(expires_at);
