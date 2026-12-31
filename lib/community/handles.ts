// Existing accounts can share a name with a top-level page or redirect.
const reserved = new Set([
  "about", "admin", "api", "dashboard", "login", "makers", "projects",
  "qui-som", "sessions", "fonts", "img",
]);

export function makerPath(username: string) {
  const handle = username.toLowerCase();
  return `/${reserved.has(handle) ? "@" : ""}${encodeURIComponent(handle)}`;
}

export function validNewUsername(username: string) {
  return /^[a-z0-9][a-z0-9_-]{2,38}$/.test(username);
}

// Imported GitHub handles may be shorter or carry a numeric suffix.
export function validHandle(username: string) {
  return username.length <= 39 && /^[a-z0-9_-]+(?:\.[0-9]+)?$/i.test(username);
}

export function usernameConflict(error: unknown) {
  const pg = error as { code?: string; constraint?: string };
  return pg?.code === "23505" && pg.constraint === "users_username_key";
}

export function projectPath(slug: string) {
  return `/projects/${encodeURIComponent(slug)}`;
}

export function projectUUID(value: string) {
  return /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
}

export function validProjectSlug(value: string) {
  return value.length <= 60 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && !projectUUID(value);
}
