// Read the resolved Compose config over stdin. Never echo interpolated values.
import { readFileSync } from "node:fs";

const fail = (message) => {
  console.error(message);
  process.exit(1);
};

let services;
try {
  services = JSON.parse(readFileSync(0, "utf8")).services;
} catch {
  fail("Cannot read the Compose configuration.");
}
const app = services.app.environment;
const db = services.db.environment;
const password = db.POSTGRES_PASSWORD;

function parseUrl(key) {
  try {
    return new URL(app[key]);
  } catch {
    fail(`Invalid ${key}.`);
  }
}
const origin = parseUrl("APP_URL");
if (
  origin.protocol !== "https:" ||
  ![origin.origin, origin.origin + "/"].includes(app.APP_URL) ||
  ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname)
)
  fail("Set APP_URL to the public HTTPS origin without a path.");

if (!password || password === "replace-with-a-long-random-password")
  fail("Replace the example database password before deployment.");
const url = parseUrl("DATABASE_URL");
if (
  app.DATABASE_URL !== services.migrate.environment.DATABASE_URL ||
  !["postgres:", "postgresql:"].includes(url.protocol) ||
  url.hostname !== "db" ||
  (url.port && url.port !== "5432") ||
  url.pathname !== "/" + db.POSTGRES_DB ||
  url.username !== db.POSTGRES_USER ||
  url.search ||
  url.hash
)
  fail("Point the app and migrations at the Compose database (db:5432/crea).");
try {
  if (decodeURIComponent(url.password) !== password) throw new Error();
} catch {
  fail("DATABASE_URL and POSTGRES_PASSWORD must use the same password.");
}

if (
  Boolean(app.GITHUB_CLIENT_ID?.trim()) !==
  Boolean(app.GITHUB_CLIENT_SECRET?.trim())
)
  fail("Set both GitHub OAuth credentials or leave both empty.");
if (
  app.ADMIN_GITHUB_IDS &&
  !/^\s*\d+(\s*,\s*\d+)*\s*$/.test(app.ADMIN_GITHUB_IDS)
)
  fail("Use comma-separated numeric IDs in ADMIN_GITHUB_IDS.");
console.log("Production configuration passed.");
