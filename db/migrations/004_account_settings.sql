ALTER TABLE auth_sessions ADD COLUMN github_verified_at timestamptz;

-- Keep every profile URL with its original account, including across renames.
CREATE TABLE user_handles (
  username text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE
);
INSERT INTO user_handles SELECT username, id FROM users;

CREATE FUNCTION claim_user_handle() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO user_handles(username, user_id) VALUES (NEW.username, NEW.id)
  ON CONFLICT (username) DO UPDATE SET user_id = excluded.user_id
    WHERE user_handles.user_id = excluded.user_id;
  IF NOT FOUND THEN
    RAISE unique_violation USING CONSTRAINT = 'users_username_key', MESSAGE = 'Username already claimed';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER claim_user_handle AFTER INSERT OR UPDATE OF username ON users
  FOR EACH ROW EXECUTE FUNCTION claim_user_handle();

-- Prevent a disconnected identity from registering again (including as a
-- bootstrap admin). Keep no link to the former community account.
CREATE TABLE disconnected_github_ids (id_hash text PRIMARY KEY);
