# [crea] community

Next.js app for the [crea] landing page, makers, team projects, session updates, moderation, and template-based PDF reports. The interface supports Catalan, Spanish, and English. Maker-written content keeps its original language.

## Local development

Use Node.js 24 and Bun 1.4+ to install the locked dependencies. If Bun is unavailable, run `npx --yes bun@1.4.2 install --frozen-lockfile` and use npm to run the scripts.

### Quick start with embedded PostgreSQL

Run `npm run dev:local` after installing dependencies. This runs migrations automatically, starts the site at `http://localhost:3000` and stores data under `data/community-dev` and `data/community-dev-uploads`. The PGlite server listens on loopback port 55432 and is for trusted local development only. Stop with Ctrl+C before starting another instance.

For sign-in, set `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, and `ADMIN_GITHUB_IDS` in the ignored file `.env.community.local`. Use the callback and administrator settings in steps 3 and 4 below.

### Using a separate PostgreSQL 17 server

1. `bun install --frozen-lockfile`
2. Copy `.env.example` to `.env`. For a local PostgreSQL server, change the database host from `db` to `localhost`.
3. Create a GitHub **OAuth App**, set its homepage to `http://localhost:3000`, and its callback to `http://localhost:3000/api/auth/callback`. Add the client ID and secret to `.env`.
4. Set `ADMIN_GITHUB_IDS` to the numeric GitHub IDs of the initial admins **before their first login**. For example, look up the `id` field at `https://api.github.com/users/YOUR_USERNAME`. No account becomes admin simply for signing up first. After bootstrap, admins manage roles in the app.
5. `bun run db:migrate`
6. `bun run dev`

The existing landing page and empty community pages work without database configuration. Sign-in, mutations, and reports require setup. No seeded users, sample project counts, or login bypasses ship in the application.

GitHub sign-in uses OAuth state, PKCE, and opaque, hashed database sessions with a 30-day expiry. Only `read:user` is requested. GitHub access tokens are used for identity verification and are not stored. Repository links are optional GitHub URLs; the app does not read private repositories or their code.

## Product rules

- Owners add or remove teammates by the GitHub username of an existing account. The owner is always a team member. Teammates can create and edit project updates. Only owners/admins edit project details or the team.
- Project and submission visibility are independent. Private content is accessible to current teammates and admins. Public submissions require an approved public parent project **and** their own approval. Images enforce the same rules on every request and are never served from the public directory.
- Public content enters a moderation queue. Editing content or changing a team resets the affected record to pending and removes project featuring. The previous public version is hidden until reapproval. Review forms use version checks to avoid approving content that changed during review. Admins can also hide content with a review decision.
- Every update credits at least one registered project teammate. There is one editable update per project per session. Teammates can contribute to anyone's project after the owner adds them.
- Admins create sessions, including past sessions, and explicitly open/close new submissions. Closing prevents new submissions even by admins; reopen for historical backfill. Existing updates can still be edited and reviewed. A closed session does not hide its archive.
- Admins can create projects on behalf of existing makers and submit to those projects with the relevant team credits. The audit trail records the acting admin. Admins can edit sessions, manage roles, suspend accounts, and select featured projects/makers. Users cannot demote or suspend themselves.
- Luma remains the registration destination. Admins enter event URLs, attendance, and registration counts manually. There is no paid Luma integration. Internal session notes never appear publicly or in reports.
- Landing-page project, submission, and maker counts include approved public work only. Makers are distinct registered teammates on approved public projects or credited on approved public updates. Per-session maker counts use credited contributors. Public project counts include approved projects even before their first update; per-session counts require an approved update. Empty showcase sections remain hidden.
- Attendance totals count **visits**, not unique people. Registration totals likewise count registrations. Unknown values remain null; zero means a recorded zero. Reports show coverage so incomplete attendance data is visible.
- Event pages provide a template summary. Admins download event/overall PDFs in public or internal scope. Public scope includes approved public work, credits, and photos. Internal scope adds private/unapproved activity to aggregate counts; private titles, photos, bodies, and notes are excluded. Both download endpoints require admin access. Reports use the locally bundled Plus Jakarta Sans font; characters missing from that font (such as some emoji) render as spaces in PDFs.
- Photos: up to six per update, 5 MB each, JPEG/PNG/WebP. The server validates decoding, caps image pixel count, strips metadata, and stores resized JPEGs outside `public/`. Keep uploads and the database backed up together.

## Debian / Azure VM deployment

The app uses PostgreSQL and local image storage, suitable for one VM with persistent Docker volumes. No cloud storage or paid auth service is required.

1. Install Docker Engine and the Compose plugin on Debian.
2. Copy `.env.example` to `.env`, use a strong URL-safe database password in both database settings, set `APP_URL=https://YOUR_DOMAIN`, and configure the GitHub OAuth App callback to `https://YOUR_DOMAIN/api/auth/callback`.
3. Run `docker compose up -d --build`. The migration service acquires a database advisory lock and applies unapplied SQL migrations before the app starts.
4. Proxy your HTTPS domain to `127.0.0.1:3000`. An Nginx location example is in `deploy/nginx.conf`. Preserve the original host and protocol; do not expose the database publicly. Production auth cookies require HTTPS.
5. Sign in with a configured bootstrap admin account. Create sessions, add attendance values, and open any historical sessions for backfill.

On each update run `docker compose up -d --build --force-recreate migrate app`. SQL migrations run before the updated app. Check `docker compose ps` and `docker compose logs migrate app`. Back up before applying schema changes.

The app health endpoint is `/api/health`; it verifies database connectivity. Ports bind to loopback for use behind your reverse proxy. The image runs as a non-root user. `postgres_data` and `uploads` named volumes persist across container rebuilds. **Do not run `docker compose down -v` on a live installation**: it removes those volumes.

### Backups

For a consistent snapshot, briefly stop the app to prevent uploads/edits, leaving PostgreSQL running:

```sh
docker compose stop app
docker compose exec -T db pg_dump -U crea -d crea > crea-database.sql
docker compose run --rm --no-deps --user root --entrypoint tar app -C /app/data/uploads -czf - . > crea-uploads.tar.gz
docker compose start app
```

Store both outputs securely off the VM. To restore, stop the app, restore the SQL dump into a fresh `crea` database, restore the image archive into the uploads volume, restore file ownership to UID/GID 1001, then start the app. Rehearse restoration before relying on these backups.

## Validation

- `bun run typecheck`
- `bun run test`
- `bun run build`
- `bun run test:http` (builds separately in `.next-test` and starts an isolated production server and test database)
- `bunx playwright install chromium`, then `bun run test:browser` (builds separately and exercises approval and rejection in a hydrated browser)

Tests execute the actual SQL schema and domain services against PGlite (embedded PostgreSQL). They cover permissions, public/private visibility, moderation races, historical session windows, credits, count semantics, image validation, and PDF generation. Runtime HTTP checks also cover real server-action posts, protected routes, image permissions, and PDF downloads. The HTTP tests exercise sign-in against simulated GitHub responses, including the callback, account creation and dashboard session. Live GitHub OAuth requires a registered app and credentials. Docker deployment requires a Docker host.
