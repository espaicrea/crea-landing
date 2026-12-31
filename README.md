# [crea] community

Next.js app for the [crea] landing page, makers, team projects, session updates, moderation, and template-based PDF reports. The interface supports Catalan, Spanish, and English. Maker-written content keeps its original language.

## Local development

Use Node.js 24 and Bun 1.4+ to install the locked dependencies. If Bun is unavailable, run `npx --yes bun@1.4.2 install --frozen-lockfile` and use npm to run the scripts.

### Quick start with embedded PostgreSQL

Run `npm run dev:local` after installing dependencies. This runs migrations automatically, starts the site at `http://localhost:3000` and stores data under `data/community-dev` and `data/community-dev-uploads`. The PGlite server listens on loopback port 55432 and is for trusted local development only. Stop with Ctrl+C before starting another instance.

Select **Inicia sessió** in the header, then **Crea un compte [crea]** to register with a username and password. This works without GitHub credentials. To also offer GitHub sign-in, set `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` in the ignored file `.env.community.local` and restart. See steps 3 and 4 below for the callback and optional admin configuration.

### Using a separate PostgreSQL 17 server

1. `bun install --frozen-lockfile`
2. Copy `.env.example` to `.env`. For a local PostgreSQL server, change the database host from `db` to `localhost`.
3. Optionally create a GitHub **OAuth App**, set its homepage to `http://localhost:3000`, and its callback to `http://localhost:3000/api/auth/callback`. Add the client ID and secret to `.env`.
4. For GitHub admins, set `ADMIN_GITHUB_IDS` to their numeric GitHub IDs **before their first login**. For example, look up the `id` field at `https://api.github.com/users/YOUR_USERNAME`.
5. `bun run db:migrate`
6. `bun run dev`

The existing landing page and empty community pages work without database configuration. Sign-in, mutations, and reports require setup. No seeded users, sample project counts, or login bypasses ship in the application.

### Accounts

Maker profiles use the lowercase community handle at `/{handle}`. A handle that matches a reserved route uses `/@{handle}`, for example `/@admin`. Older `/makers/{uuid}` links redirect to the current handle after the same visibility check. Add new top-level route names to `lib/community/handles.ts`.

New profiles start **Public**, including accounts created through GitHub. After signing in, use **My workspace → My profile** to switch to **Private**. The migration preserves existing visibility settings.

Only the account holder and admins can view a private profile, its links and its picture. Other people, including teammates, see an anonymous label in team lists and credits. Private makers can still join teams, publish projects and contribute updates. Their work retains its own visibility and counts toward aggregate statistics. PDF exports omit their names from credits. Text and photos you publish yourself can still identify you.

With **Public** selected, your profile appears in the Makers directory as soon as your account is created.

Go to **My workspace → My profile** to upload or remove a profile picture and edit links to a personal website, Instagram, GitHub, LinkedIn, X / Twitter, Bluesky and Discord. Enter a profile URL or handle. Discord accepts a profile URL, numeric user ID or invitation link. A linked GitHub account supplies its own profile link automatically. Pictures and links follow the profile’s visibility. Pictures are cropped to a 512 × 512 square and stored with the other uploads.

Go to **My workspace → Account settings** to change your community username independently of your GitHub login and display name. The new handle is used for password sign-in and team invitations. Previous handles remain reserved for the same account and redirect to the current profile. A rename keeps all roles, projects, team memberships and credits.

GitHub-only users can create a password or rename their account within 10 minutes of GitHub sign-in. Older sessions prompt for verification with the same GitHub account. Adding a password enables both sign-in methods on the existing account. Once set, the current password is required for account changes. Saving a password or disconnecting GitHub signs out other sessions.

To switch to local-only access, confirm **Disconnect GitHub** with your password. This removes the GitHub identity and profile link. The app keeps an unlinked hash of the GitHub ID to prevent accidental re-registration or a second bootstrap admin account. There is no self-service reconnection.

[crea] accounts use lowercase community usernames and 15–128 character passwords. PostgreSQL stores salted scrypt hashes separately from profiles. Sign-in and registration each allow 10 attempts per username in 10 minutes. A successful sign-in clears the username’s sign-in counter. The example Nginx configuration overwrites `X-Real-IP` to enable an additional limit of 60 attempts per address in 10 minutes. There is no email recovery flow.

GitHub sign-in uses OAuth state, PKCE and the `read:user` scope. The server discards GitHub access tokens after identity verification. If a username is taken, the GitHub account gets a distinct community handle ending in a dot and its numeric GitHub ID. Both login methods use the same opaque, hashed database sessions with a 30-day expiry.

New [crea] accounts start as makers. For a local-only installation, register the first administrator, verify their account ID, then run the following as the database operator with the verified UUID. Once an admin exists, manage roles from the admin page.

```sql
UPDATE users SET role = 'admin' WHERE id = '<verified-uuid>' AND github_id IS NULL;
```

## Creating a project

Choose **Create a project** in My workspace or Projects. Enter a title and short description, optionally add a banner, full write-up and project link, then choose who can see it. Projects start with **Public** selected. Public projects go to the moderation queue. Closing and reopening the dialog on the same page keeps your draft, including the selected image. Leaving or reloading the page clears it.

Projects have a short address such as `/projects/plantify`. Set it in **Details** or leave it blank to generate one from the title. Duplicate generated names get a number, starting with `-2`. Custom names accept up to 60 ASCII letters, numbers and single hyphens between words. UUIDs are reserved for older links.

Changing the title keeps the address. Owners and admins can change the address in **Edit project**. Earlier addresses and UUID links redirect to the current address after the usual access check. The **Copy project link** button appears on approved public projects. Migration 009 assigns addresses to existing projects in creation order.

## Adding a session update

On the project page, choose **Add an update**. Select an open session, enter a title and describe your progress. Select at least one contributor, optionally attach photos, then review the summary and choose visibility. Updates start with **Private** selected. Starting from a session page preselects that session. Closing and reopening the dialog on the same page keeps the draft and photos.

## Product rules

- Owners add or remove teammates by their community username. The owner is always a team member. Teammates can create and edit project updates. Only owners/admins edit project details or the team. Projects can link to any HTTP or HTTPS website, including a GitHub repository.
- Project and submission visibility are independent. Private content is accessible to current teammates and admins. Public submissions require an approved public parent project **and** their own approval. Images enforce the same rules on every request and are never served from the public directory.
- Public content enters a moderation queue. Editing content or changing a team resets the affected record to pending and removes project featuring. The previous public version is hidden until reapproval. Review forms use version checks to avoid approving content that changed during review. Admins can also hide content with a review decision.
- Every update credits at least one registered project teammate. There is one editable update per project per session. Teammates can contribute to anyone's project after the owner adds them.
- Admins create sessions, including past sessions, and explicitly open/close new submissions. Closing prevents new submissions even by admins; reopen for historical backfill. Existing updates can still be edited and reviewed. A closed session does not hide its archive.
- Admins can create projects on behalf of existing makers and submit to those projects with the relevant team credits. The audit trail records the acting admin. Admins can edit sessions, manage roles, ban or delete accounts, and select featured projects and makers. Banning hides profiles and revokes sessions. Deleting removes profile data and access credentials while keeping projects, updates and anonymous credits. Admins cannot demote, ban or delete themselves.
- Luma remains the registration destination. Admins enter event URLs, attendance, and registration counts manually. There is no paid Luma integration. Internal session notes never appear publicly or in reports.
- Landing-page project, submission, and maker counts include approved public work only. Makers are distinct registered teammates on approved public projects or credited on approved public updates. Per-session maker counts use credited contributors. Public project counts include approved projects even before their first update; per-session counts require an approved update. Empty showcase sections remain hidden.
- Attendance totals count **visits**, not unique people. Registration totals likewise count registrations. Unknown values remain null; zero means a recorded zero. Reports show coverage so incomplete attendance data is visible.
- Event pages provide a template summary. Admins download event/overall PDFs in public or internal scope. Public scope includes approved public work, credits, and photos. Internal scope adds private/unapproved activity to aggregate counts; private titles, photos, bodies, and notes are excluded. Both download endpoints require admin access. Reports use the locally bundled Plus Jakarta Sans font; characters missing from that font (such as some emoji) render as spaces in PDFs.
- Project descriptions, full write-ups and session updates support Markdown. Select text and use the toolbar or type Markdown directly. Toggle Preview to see the result as you write. Use Ctrl or Command with B for bold, I for italic and K for links. Only HTTP and HTTPS links are clickable. Raw HTML stays literal and embedded Markdown images display their alternative text. Use the upload controls for photos and banners. PDFs export readable text with web addresses.
- Projects can include an optional 8:3 banner with alternative text and a write-up of up to 50,000 characters. Cards show the short description. Banners follow the same visibility and moderation rules as their project and use the same file limits as update photos.
- Photos: up to six per update, 5 MB each, JPEG/PNG/WebP. The server validates decoding, caps image pixel count, strips metadata, and stores resized JPEGs outside `public/`. Keep uploads and the database backed up together.

## Deploy to a VPS

Use a single Linux VPS with Docker Engine, Docker Compose v2 with `--wait`, Bash, OpenSSL and an HTTPS reverse proxy. The commands below assume the bundled PostgreSQL 17 service and a proxy running on the host. The site uses `https://espaicrea.cat` for canonical URLs and the sitemap.

### Package and transfer

From the development checkout, run the validation checks below, then build the source archive. Replace `USER@VPS` with your SSH destination.

```sh
npm run package:vps
scp dist/crea-vps.tar.gz dist/crea-vps.tar.gz.sha256 USER@VPS:
```

The archive includes the working tree's application code, assets, Bun lockfile, all SQL migrations and deployment files. It excludes local configuration, development accounts, uploads, tests, build output and backups. The VPS builds the Linux image. Keep the previous archive and checksum for recovery.

### First installation

On the VPS, point DNS and your HTTPS certificate at the public hostname. Replace the example origin below if needed. Run these commands as the account managing Docker.

```sh
cd ~
sha256sum -c crea-vps.tar.gz.sha256
mkdir -p ~/crea-landing
tar -xzf crea-vps.tar.gz -C ~/crea-landing
cd ~/crea-landing
bash deploy/vps.sh init https://espaicrea.cat
```

`init` creates a private `.env` with a random database password and refuses to overwrite an existing file. [crea] accounts work immediately after deployment. For GitHub sign-in, edit the VPS `.env` and supply both OAuth credentials. Register the callback at `https://espaicrea.cat/api/auth/callback` using the same origin as `APP_URL`. Set optional numeric `ADMIN_GITHUB_IDS` before first sign-in.

```sh
bash deploy/vps.sh deploy
curl -fsS http://127.0.0.1:3000/api/health
```

Include the contents of [deploy/nginx.conf](deploy/nginx.conf) inside the domain's HTTPS server block. Replace any existing `location /` for this site. Redirect HTTP to HTTPS. Preserve the host and protocol and overwrite `X-Real-IP` at the proxy for login rate limiting. The app binds to loopback and PostgreSQL has no published port.

```sh
sudo nginx -t && sudo systemctl reload nginx
curl -fsS https://espaicrea.cat/api/health
```

Expect `{"status":"ok"}` when PostgreSQL is reachable, all bundled migrations are recorded and the upload directory is accessible to the app. Test login, dashboard, image upload and logout through HTTPS. For local-only admin setup, use `docker compose exec db psql -U crea -d crea` and the verified UUID procedure under Accounts above.

### Updating an existing VPS

Keep the existing `.env`, Compose project name and directory so Docker reuses `postgres_data` and `uploads`. Verify `docker compose ps -a` shows the expected installation before deploying. Keep GitHub OAuth enabled while any GitHub-only users still need to sign in and set a password. The migrations retain existing accounts, roles, projects and handles.

Verify the new checksum and extract the archive in the existing directory. Skip `init`. Run `bash deploy/vps.sh check` to build the image and validate the resolved configuration without starting services. Run `bash deploy/vps.sh deploy` to apply the release. It includes the same checks, verifies database login and upload permissions, stops the app for a consistent snapshot, runs pending migrations, then waits for a healthy server. Allow downtime for the backup, migration and restart. Recheck the public health endpoint.

### Backups and recovery

Each deployment saves a PostgreSQL custom dump and an uploads archive under `backups/<UTC timestamp>/`. Even a fresh install gets a snapshot of the empty database. Copy completed snapshots and the corresponding environment settings securely off the VPS. Set up regular independent backups, test recovery and monitor disk usage. **Never run `docker compose down -v` on a live installation.** It deletes the named volumes.

If backup creation fails, the script attempts to restart the previous running app. If migrations fail, it leaves the app stopped. Inspect the terminal output and `docker compose logs --tail=100 db app`. Each migration is transactional. Fix the problem and rerun the deployment to apply remaining migrations. If the new app fails its health check, stop it before restoring data.

For rollback after schema changes, use the previous release and a separate Compose project with fresh volumes and the same database credentials. Start only its database. Run `docker compose exec -T db pg_restore -U crea -d crea --exit-on-error < /path/to/crea.dump` and extract the matching `uploads.tar.gz` into that project's uploads volume, owned by UID/GID 1001. Start the previous release and check health, login and media access before reopening traffic. Keep the failed volumes until recovery is verified. Restoring a snapshot discards writes after its timestamp.

## Validation

- `bun run typecheck`
- `bun run test`
- `bun run build`
- `bun run test:http` (builds separately in `.next-test` and runs the standalone server and migration script in an isolated directory against a temporary database)
- `bunx playwright install chromium`, then `bun run test:browser` (builds separately and exercises approval and rejection in a hydrated browser)

Tests execute the actual SQL schema and domain services against PGlite (embedded PostgreSQL). They cover permissions, public/private visibility, moderation races, historical session windows, credits, count semantics, image validation, and PDF generation. Runtime HTTP checks also cover real server-action posts, protected routes, image permissions, and PDF downloads. The HTTP tests exercise sign-in against simulated GitHub responses, including the callback, account creation and dashboard session. Live GitHub OAuth requires a registered app and credentials. Docker deployment requires a Docker host.
