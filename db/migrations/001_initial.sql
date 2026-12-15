CREATE TABLE users (
  id uuid PRIMARY KEY, github_id text UNIQUE NOT NULL, username text UNIQUE NOT NULL,
  name text NOT NULL, bio text NOT NULL DEFAULT '', role text NOT NULL DEFAULT 'maker' CHECK (role IN ('maker','admin')),
  featured boolean NOT NULL DEFAULT false, suspended boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE auth_sessions (
  token_hash text PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX ON auth_sessions(expires_at);
CREATE TABLE sessions (
  id uuid PRIMARY KEY, number integer UNIQUE NOT NULL CHECK (number > 0), title text NOT NULL,
  date date NOT NULL, description text NOT NULL DEFAULT '', luma_url text NOT NULL DEFAULT '',
  submissions_open boolean NOT NULL DEFAULT true,
  attendance integer CHECK (attendance >= 0), registrations integer CHECK (registrations >= 0),
  notes text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE projects (
  id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id), title text NOT NULL,
  description text NOT NULL, repo_url text NOT NULL DEFAULT '', visibility text NOT NULL CHECK (visibility IN ('public','private')),
  status text NOT NULL CHECK (status IN ('pending','approved','rejected')), review_note text NOT NULL DEFAULT '',
  featured boolean NOT NULL DEFAULT false, version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE project_members (
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id), PRIMARY KEY(project_id,user_id)
);
CREATE TABLE submissions (
  id uuid PRIMARY KEY, project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  session_id uuid NOT NULL REFERENCES sessions(id), author_id uuid NOT NULL REFERENCES users(id),
  title text NOT NULL, body text NOT NULL, visibility text NOT NULL CHECK (visibility IN ('public','private')),
  status text NOT NULL CHECK (status IN ('pending','approved','rejected')), review_note text NOT NULL DEFAULT '',
  version integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(project_id,session_id)
);
CREATE TABLE submission_credits (
  submission_id uuid NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id), PRIMARY KEY(submission_id,user_id)
);
CREATE TABLE media (
  id uuid PRIMARY KEY, submission_id uuid NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  alt text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON submissions(session_id);
CREATE INDEX ON submissions(author_id);
CREATE INDEX ON project_members(user_id);
CREATE TABLE audit_log (
  id bigserial PRIMARY KEY, actor_id uuid NOT NULL REFERENCES users(id),
  action text NOT NULL, target_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
