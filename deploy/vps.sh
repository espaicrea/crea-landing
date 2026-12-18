#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077

case "${1:-}" in
  init)
    if [[ ! ${2:-} =~ ^https://[a-z0-9.-]+$ ]]; then
      echo "Usage: bash deploy/vps.sh init https://your.domain" >&2
      exit 1
    fi
    # Never replace an existing database password.
    set -C
    password=$(openssl rand -hex 32)
    cat > .env <<ENV
APP_URL=$2
POSTGRES_PASSWORD=$password
DATABASE_URL=postgresql://crea:$password@db:5432/crea
GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=
ADMIN_GITHUB_IDS=
ENV
    echo "Created .env. Set optional GitHub credentials before deployment."
    exit 0
    ;;
  check|deploy) ;;
  *) echo "Usage: bash deploy/vps.sh {init https://your.domain|check|deploy}" >&2; exit 1 ;;
esac

docker compose config --quiet
docker compose build migrate
docker compose config --format json | docker run --rm -i --network none crea-app:local node deploy/check.mjs
if [[ $1 == check ]]; then exit 0; fi

docker compose up -d --wait --wait-timeout 120 --no-recreate db
# Check credentials against the persisted database and permissions as the app user.
docker compose run --rm -T --no-deps app node --input-type=module <<'JS'
import pg from "pg";
import { access, constants } from "node:fs/promises";
await access(process.env.UPLOAD_DIR, constants.R_OK | constants.W_OK | constants.X_OK);
const db = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 10000 });
await db.connect();
await db.end();
JS
backup="backups/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p backups
mkdir "$backup.partial"
running=$(docker compose ps -q --status running app)
# Restart the previous container if taking the snapshot fails before any migration.
if [[ -n $running ]]; then
  docker compose stop app
  trap 'docker start "$running"' EXIT
fi
docker compose exec -T db pg_dump -U crea -d crea -Fc > "$backup.partial/crea.dump"
docker compose exec -T db pg_restore --list < "$backup.partial/crea.dump" > /dev/null
docker compose run --rm -T --no-deps --user root --entrypoint tar app \
  -C /app/data/uploads -czf - . > "$backup.partial/uploads.tar.gz"
tar -tzf "$backup.partial/uploads.tar.gz" > /dev/null
mv "$backup.partial" "$backup"
echo "Snapshot saved in $backup"
trap - EXIT

# Keep writes paused if an upgrade fails after a migration has committed.
docker compose run --rm -T --no-deps migrate
docker compose up -d --no-deps --no-build --force-recreate --wait --wait-timeout 120 app
docker compose ps
