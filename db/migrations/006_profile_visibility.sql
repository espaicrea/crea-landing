-- Preserve existing profile access. New accounts start private unless they opt in.
ALTER TABLE users ADD COLUMN profile_visibility text NOT NULL DEFAULT 'public'
  CHECK (profile_visibility IN ('public', 'private'));
ALTER TABLE users ALTER COLUMN profile_visibility SET DEFAULT 'private';
