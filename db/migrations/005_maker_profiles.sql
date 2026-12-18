ALTER TABLE users
  ADD COLUMN avatar_id uuid UNIQUE,
  ADD COLUMN social_links jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(social_links) = 'object');
