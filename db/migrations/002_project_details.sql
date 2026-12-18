ALTER TABLE projects
  ADD COLUMN writeup text NOT NULL DEFAULT '',
  ADD COLUMN banner_id uuid UNIQUE,
  ADD COLUMN banner_alt text NOT NULL DEFAULT '';
