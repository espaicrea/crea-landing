ALTER TABLE projects ADD COLUMN slug text;

-- A name always belongs to the same project, even after a rename.
CREATE TABLE project_slugs (
  slug text PRIMARY KEY CHECK (
    length(slug) BETWEEN 1 AND 60 AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    AND slug !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
  ),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE
    DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX ON project_slugs(project_id);

-- Reserve the name atomically, including for two simultaneous creations.
CREATE FUNCTION claim_project_slug() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  base text;
  suffix integer := 1;
BEGIN
  IF NEW.slug IS NULL THEN
    base := regexp_replace(normalize(NEW.title, NFD), U&'[\0300-\036f]', '', 'g');
    base := trim(both '-' from left(regexp_replace(lower(base), '[^a-z0-9]+', '-', 'g'), 48));
    IF base = '' THEN base := 'project'; END IF;
    IF base ~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' THEN
      base := 'p-' || base;
    END IF;
    NEW.slug := base;
  END IF;

  LOOP
    INSERT INTO project_slugs(slug, project_id) VALUES (NEW.slug, NEW.id)
      ON CONFLICT (slug) DO UPDATE SET project_id = excluded.project_id
        WHERE project_slugs.project_id = excluded.project_id;
    IF FOUND THEN RETURN NEW; END IF;
    IF base IS NULL THEN
      RAISE unique_violation USING CONSTRAINT = 'project_slugs_pkey', MESSAGE = 'Project slug already claimed';
    END IF;
    suffix := suffix + 1;
    NEW.slug := base || '-' || suffix;
  END LOOP;
END;
$$;

CREATE TRIGGER claim_project_slug BEFORE INSERT OR UPDATE OF slug ON projects
  FOR EACH ROW EXECUTE FUNCTION claim_project_slug();

-- Give the oldest project first choice of each name.
DO $$
DECLARE
  project uuid;
BEGIN
  FOR project IN SELECT id FROM projects ORDER BY created_at, id LOOP
    UPDATE projects SET slug = NULL WHERE id = project;
  END LOOP;
END;
$$;
ALTER TABLE projects ALTER COLUMN slug SET NOT NULL;
