// Isolated runtime checks: real HTTP requests, Next server actions and the pg wire protocol.
// This fixture database is never used by the application outside this test process.
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { createServer } from "node:net";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { randomUUID, createHash } from "node:crypto";
import { cp, mkdir, readFile, mkdtemp, rename, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import sharp from "sharp";
import { checkProjectDialog } from "./project-dialog";
async function freePort(): Promise<number> {
  const s = createServer();
  await new Promise<void>((r) => s.listen(0, "127.0.0.1", r));
  const p = (s.address() as { port: number }).port;
  await new Promise<void>((r) => s.close(() => r()));
  return p;
}
const db = new PGlite(),
  port = await freePort(),
  dbPort = await freePort();
const socket = new PGLiteSocketServer({
  db,
  port: dbPort,
  host: "127.0.0.1",
  maxConnections: 20,
});
const root = await mkdtemp(path.join(tmpdir(), "crea-http-"));
const runtime = path.join(root, "app");
const uploads = path.join(root, "uploads");
const databaseUrl = `postgresql://postgres:postgres@127.0.0.1:${dbPort}/postgres`;
const base = `http://127.0.0.1:${port}`;
let child: ReturnType<typeof spawn> | undefined;
let logs = "";
const owner = randomUUID(),
  admin = randomUUID(),
  project = randomUUID(),
  session = randomUUID(),
  submission = randomUUID(),
  image = randomUUID();
const tokens = {
  owner: "test-owner-session-token",
  admin: "test-admin-session-token",
};
async function startServer(githubEnabled: boolean) {
  child = spawn(
    process.execPath,
    ["--import", new URL("./github-fixture.mjs", import.meta.url).href, "server.js"],
    {
      cwd: runtime,
      env: {
        ...process.env,
        HOSTNAME: "127.0.0.1",
        PORT: String(port),
        NODE_ENV: "production",
        CREA_EMBEDDED_DB: "1",
        APP_URL: "https://crea.example",
        ADMIN_GITHUB_IDS: "",
        GITHUB_CLIENT_ID: githubEnabled ? "fixture-client" : "",
        GITHUB_CLIENT_SECRET: githubEnabled ? "fixture-secret" : "",
        DATABASE_URL: databaseUrl,
        UPLOAD_DIR: uploads,
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  child.stdout?.on("data", (d) => {
    logs += d;
  });
  child.stderr?.on("data", (d) => {
    logs += d;
  });
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`${base}/login`);
      if (r.ok) break;
    } catch {}
    if (child.exitCode !== null) throw new Error(logs);
    await new Promise((r) => setTimeout(r, 100));
    if (i === 99) throw new Error(`Server did not start: ${logs}`);
  }
}

async function stopServer() {
  if (child && child.exitCode === null) {
    child.kill("SIGTERM");
    await new Promise<void>((r) => child!.once("exit", () => r()));
  }
}

try {
  // Match the Docker runner without access to the checkout's node_modules.
  const dist = process.env.NEXT_DIST_DIR || ".next";
  await cp(path.join(dist, "standalone"), runtime, { recursive: true });
  for (const file of [path.join(dist, "static"), "public", "scripts/migrate.mjs", "deploy/check.mjs", "db"])
    await cp(file, path.join(runtime, file), { recursive: true });
  await mkdir(uploads);
  await socket.start();
  const migrate = () => promisify(execFile)(process.execPath, ["scripts/migrate.mjs"], {
    cwd: runtime,
    env: { ...process.env, DATABASE_URL: databaseUrl },
  });
  // Upgrade a GitHub-only installation and keep its existing accounts.
  await db.exec(await readFile("db/migrations/001_initial.sql", "utf8"));
  await db.exec(`CREATE TABLE schema_migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now());
    INSERT INTO schema_migrations(name) VALUES ('001_initial.sql')`);
  for (const [id, username, role] of [
    [owner, "owner", "maker"],
    [admin, "admin", "admin"],
  ])
    await db.query(
      "INSERT INTO users(id,github_id,username,name,role) VALUES($1,$2,$3,$4,$5)",
      [id, id, username, username, role],
    );
  // Migrate a project created before readable addresses existed.
  await db.query(
    "INSERT INTO projects(id,owner_id,title,description,visibility,status,featured) VALUES($1,$2,'PUBLIC PROJECT','A real public project','public','approved',true)",
    [project, owner],
  );
  await migrate();
  assert.equal((await migrate()).stdout, "");
  const legacy = await db.query(
    "SELECT github_login, role, profile_visibility FROM users JOIN user_handles ON users.id = user_handles.user_id WHERE user_handles.username = 'admin'",
  );
  assert.deepEqual(legacy.rows, [{ github_login: "admin", role: "admin", profile_visibility: "public" }]);
  for (const [who, token] of Object.entries(tokens))
    await db.query(
      "INSERT INTO auth_sessions VALUES($1,$2,now()+interval '1 day')",
      [
        createHash("sha256").update(token).digest("hex"),
        who === "admin" ? admin : owner,
      ],
    );
  await db.query("INSERT INTO project_members VALUES($1,$2)", [project, owner]);
  await db.query(
    "INSERT INTO sessions(id,number,title,date,notes) VALUES($1,14,'CREA SESSION','2026-11-20','INTERNAL NOTE NEVER PUBLIC')",
    [session],
  );
  await db.query(
    "INSERT INTO submissions(id,project_id,session_id,author_id,title,body,visibility,status) VALUES($1,$2,$3,$4,'PRIVATE UPDATE','PRIVATE BODY','private','pending')",
    [submission, project, session, owner],
  );
  await db.query("INSERT INTO submission_credits VALUES($1,$2)", [
    submission,
    owner,
  ]);
  await db.query(
    "INSERT INTO media(id,submission_id,alt) VALUES($1,$2,'Private photo')",
    [image, submission],
  );
  await writeFile(
    path.join(uploads, `${image}.jpg`),
    await sharp({
      create: { width: 100, height: 100, channels: 3, background: "blue" },
    })
      .jpeg()
      .toBuffer(),
  );
  await startServer(false);
  const get = (url: string, who?: keyof typeof tokens) =>
    fetch(base + url, {
      headers: {
        Cookie: `crea-locale=en${who ? `; crea-session=${tokens[who]}` : ""}`,
      },
      redirect: "manual",
    });
  const text = async (url: string, who?: keyof typeof tokens) =>
    (await get(url, who)).text();
  assert.equal((await get("/api/health")).status, 200);
  await db.exec("UPDATE schema_migrations SET name = 'missing' WHERE name = '004_account_settings.sql'");
  assert.equal((await get("/api/health")).status, 503);
  await db.exec("UPDATE schema_migrations SET name = '004_account_settings.sql' WHERE name = 'missing'");
  await rename(uploads, path.join(root, "saved-uploads"));
  await writeFile(uploads, "Not a directory");
  assert.equal((await get("/api/health")).status, 503);
  await rename(uploads, path.join(root, "blocked-uploads"));
  await rename(path.join(root, "saved-uploads"), uploads);
  assert.equal((await get("/api/health")).status, 200);
  const legacyAbout = await get("/qui-som");
  assert.equal(legacyAbout.status, 308);
  assert.equal(new URL(legacyAbout.headers.get("location")!, base).pathname, "/about");
  for (const route of ["/about", "/projects", "/sessions", "/makers"]) {
    const response = await get(route);
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.ok(html.includes(`rel="canonical" href="https://espaicrea.cat${route}"`), route);
    assert.doesNotMatch(html.match(/<footer[\s\S]*?<\/footer>/)?.[0] ?? "", /Registered organization|Jordi Girona|G88904081/);
  }
  const decode = (s: string) =>
    s
      .replaceAll("&quot;", '"')
      .replaceAll("&#x27;", "'")
      .replaceAll("&amp;", "&")
      .replaceAll("&lt;", "<")
      .replaceAll("&gt;", ">");
  function formData(markup: string) {
    const body = new FormData();
    for (const input of markup.matchAll(/<input\b[^>]*>/g)) {
      const name = /name="([^"]+)"/.exec(input[0])?.[1],
        value = /value="([^"]*)"/.exec(input[0])?.[1];
      if (name && input[0].includes('type="hidden"'))
        body.append(decode(name), decode(value || ""));
    }
    return body;
  }
  const join = await text("/login?mode=register");
  const registration = join.match(/<form\b[^>]*>([\s\S]*?)<\/form>/)?.[1];
  assert.ok(registration);
  assert.doesNotMatch(join, /href="\/api\/auth\/github"/);
  const credentials = formData(registration);
  credentials.set("username", "FixtureMaker");
  credentials.set("password", "example test passphrase");
  credentials.set("confirmPassword", "example test passphrase");
  const local = await fetch(base + "/login?mode=register", {
    method: "POST",
    body: credentials,
    headers: { Origin: base },
    redirect: "manual",
  });
  assert.equal(local.status, 303, logs);
  const localCookie = local.headers.getSetCookie().find((c) => c.startsWith("crea-session="));
  assert.ok(localCookie && localCookie.includes("HttpOnly") && localCookie.includes("Secure"));
  const localUser = (await db.query<{ id: string; profile_visibility: string }>(
    "SELECT id, profile_visibility FROM users WHERE username='fixturemaker' AND github_id IS NULL",
  )).rows[0];
  assert.equal(localUser.profile_visibility, "public");
  assert.equal((await get("/fixturemaker")).status, 200);
  assert.ok((await text("/makers")).includes('href="/fixturemaker"'));
  assert.equal((await get("/makers/" + localUser.id)).headers.get("location"), "/fixturemaker");
  const localProfile = await fetch(base + "/fixturemaker", {
    headers: { Cookie: localCookie.split(";")[0] },
    redirect: "manual",
  });
  assert.equal(localProfile.status, 200);
  assert.doesNotMatch(await localProfile.text(), /href="https:\/\/github.com\//);
  await stopServer();
  await startServer(true);
  assert.match(await text("/login"), /href="\/api\/auth\/github"/);
  // A GitHub user with the same handle must get their own account and session.
  const authorization = await get("/api/auth/github");
  const github = new URL(authorization.headers.get("location")!);
  assert.equal(github.origin, "https://github.com");
  assert.equal(github.searchParams.get("redirect_uri"), "https://crea.example/api/auth/callback");
  assert.equal(github.searchParams.get("code_challenge_method"), "S256");
  assert.equal(github.searchParams.get("scope"), "read:user");
  assert.ok(github.searchParams.get("state"));
  const invalid = await get("/api/auth/callback?state=invalid&code=invalid");
  assert.equal(invalid.headers.get("location"), "https://crea.example/login?error=auth");
  const callback = new URL("/api/auth/callback", base);
  callback.searchParams.set("state", github.searchParams.get("state")!);
  callback.searchParams.set("code", github.searchParams.get("code_challenge")!);
  const signedIn = await fetch(callback, {
    redirect: "manual",
    headers: {
      Cookie: authorization.headers.getSetCookie().map((c) => c.split(";")[0]).join("; "),
    },
  });
  assert.equal(signedIn.headers.get("location"), "https://crea.example/dashboard");
  const sessionCookie = signedIn.headers.getSetCookie().find((c) => c.startsWith("crea-session="));
  assert.ok(sessionCookie);
  async function githubSignIn(session?: string) {
    const cookie = session ? [session] : [];
    const start = await fetch(base + "/api/auth/github", {
      headers: { Cookie: cookie.join("; ") }, redirect: "manual",
    });
    const params = new URL(start.headers.get("location")!).searchParams;
    const finish = new URL("/api/auth/callback", base);
    finish.searchParams.set("state", params.get("state")!);
    finish.searchParams.set("code", params.get("code_challenge")!);
    return fetch(finish, {
      redirect: "manual",
      headers: { Cookie: [...cookie, ...start.headers.getSetCookie().map((c) => c.split(";")[0])].join("; ") },
    });
  }
  const mismatch = await githubSignIn("crea-session=" + tokens.owner);
  assert.equal(mismatch.headers.get("location"), "https://crea.example/dashboard?error=verify#account");
  assert.ok((await text("/dashboard", "owner")).includes("Verify with GitHub"));
  const dashboard = await fetch(base + "/dashboard", {
    headers: { Cookie: sessionCookie.split(";")[0] },
    redirect: "manual",
  });
  assert.equal(dashboard.status, 200);
  assert.ok((await dashboard.text()).includes('href="/fixturemaker.123456"'));
  const ghUser = (await db.query<{ id: string; profile_visibility: string }>(
    "SELECT id, profile_visibility FROM users WHERE github_id='123456'",
  )).rows[0];
  assert.equal(ghUser.profile_visibility, "public");
  assert.notEqual(ghUser.id, localUser.id);
  const githubProfile = await fetch(base + "/fixturemaker.123456", {
    headers: { Cookie: sessionCookie.split(";")[0] },
    redirect: "manual",
  });
  assert.equal(githubProfile.status, 200);
  assert.ok((await githubProfile.text()).includes('href="https://github.com/fixturemaker"'));
  assert.equal((await get("/dashboard")).status, 307);
  assert.equal((await get("/admin", "owner")).status, 307);
  assert.equal((await get("/api/reports?scope=internal", "owner")).status, 403);
  assert.equal((await get(`/api/media/${image}`)).status, 404);
  assert.equal((await get(`/api/media/${image}`, "owner")).status, 200);
  assert.equal(
    (await get(`/api/media/${image}`, "owner")).headers.get("cache-control"),
    "private, no-store",
  );
  const showcase = await text("/");
  assert.ok(showcase.includes("Featured projects"));
  assert.ok(showcase.includes('href="/owner">owner</a>'));
  assert.ok((await text("/makers")).includes('href="/owner"'));
  const profile = await text("/owner");
  assert.ok(profile.includes('rel="canonical" href="https://espaicrea.cat/owner"'));
  assert.ok(profile.includes("PUBLIC PROJECT"));
  assert.ok(!profile.includes("PRIVATE BODY"));
  for (const oldPath of [`/makers/${owner}`, "/Owner"]) {
    const response = await get(oldPath);
    assert.equal(response.status, 307);
    assert.equal(response.headers.get("location"), "/owner");
  }
  assert.equal((await get("/unknown-maker")).status, 404);
  assert.equal((await get("/makers/not-a-uuid")).status, 404);
  assert.equal((await get("/@admin", "admin")).status, 200);
  assert.ok((await text("/admin", "admin")).includes('href="/@admin"'));
  assert.ok(!showcase.includes(">Featured</p>"));
  const oldProject = await get(`/projects/${project}?session=${session}`);
  assert.equal(oldProject.status, 307);
  assert.equal(oldProject.headers.get("location"), `/projects/public-project?session=${session}`);
  assert.equal((await get("/projects/PUBLIC-PROJECT")).headers.get("location"), "/projects/public-project");
  assert.equal((await get("/projects/bad--slug")).status, 404);
  const publicProject = await text("/projects/public-project");
  assert.ok(publicProject.includes('href="https://espaicrea.cat/projects/public-project"'));
  assert.ok(publicProject.includes("Copy project link"));
  assert.ok((await text("/projects")).includes('href="/projects/public-project"'));
  assert.ok(publicProject.includes('href="/owner"'));
  assert.ok(publicProject.includes("PUBLIC PROJECT"));
  assert.ok(!publicProject.includes("PRIVATE BODY"));
  assert.ok(!publicProject.includes(image));
  assert.ok(
    (await text("/projects/public-project", "owner")).includes("PRIVATE BODY"),
  );
  assert.ok(
    !(await text(`/sessions/${session}`)).includes(
      "INTERNAL NOTE NEVER PUBLIC",
    ),
  );
  assert.ok((await text("/admin", "admin")).includes("PRIVATE BODY"));
  const pdf = await get(
    `/api/reports?session=${session}&scope=internal`,
    "admin",
  );
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers.get("content-type"), "application/pdf");
  assert.equal(
    Buffer.from(await pdf.arrayBuffer())
      .subarray(0, 4)
      .toString(),
    "%PDF",
  );
  // Exercise the rendered progressive-enhancement form, including React's bound action metadata.
  const html = await text("/dashboard", "owner");
  const forms = [...html.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/g)].map(
    (m) => m[1],
  );
  const projectForm = forms.find((f) =>
    /name="action" value="project"/.test(f),
  );
  assert.ok(projectForm, "Project form is server rendered");
  const body = formData(projectForm);
  body.set("title", "Created over HTTP");
  body.set("description", "Runtime **action** verification");
  body.set("repo_url", "https://example.org/demo");
  body.set("writeup", "## Long-form project story.\n\n*Second paragraph.*");
  body.set("banner_alt", "Blue prototype");
  body.set("banner", new Blob([new Uint8Array(await readFile(path.join(uploads, `${image}.jpg`)))],
    { type: "image/jpeg" }), "cover.jpg");
  body.set("visibility", "public");
  const saved = await fetch(`${base}/dashboard`, {
    method: "POST",
    body,
    headers: {
      Cookie: `crea-session=${tokens.owner}; crea-locale=en`,
      Origin: base,
    },
    redirect: "manual",
  });
  assert.equal(
    saved.status,
    303,
    `Form POST failed (${saved.status}): ${(await saved.text()).slice(0, 300)}\n${logs}`,
  );
  const created = (
    await db.query<{ id: string; status: string; owner_id: string; banner_id: string }>(
      "SELECT id,status,owner_id,banner_id FROM projects WHERE title='Created over HTTP'",
    )
  ).rows[0];
  assert.equal(created.status, "pending");
  assert.equal(created.owner_id, owner);
  assert.ok(created.banner_id);
  const bannerUrl = `/api/media/${created.banner_id}`;
  assert.equal((await get(bannerUrl)).status, 404);
  assert.equal((await get(bannerUrl, "owner")).status, 200);
  assert.equal((await get(bannerUrl, "admin")).status, 200);
  assert.equal(saved.headers.get("location"), "/projects/created-over-http");
  assert.equal((await get(`/projects/${created.id}`)).status, 404);
  assert.equal((await get("/projects/created-over-http")).status, 404);
  const detail = await text("/projects/created-over-http", "owner");
  assert.ok(!detail.includes("Copy project link"));
  assert.ok(detail.includes("Runtime <strong>action</strong> verification"));
  assert.ok(detail.includes("<h4>Long-form project story.</h4>"));
  assert.ok(detail.includes('alt="Blue prototype"'));
  assert.ok((await text("/admin", "admin")).includes("<em>Second paragraph.</em>"));
  if (process.env.BROWSER_SMOKE === "1") {
    const { chromium } = await import("playwright");
    const browser = await chromium.launch();
    try {
      const account = await browser.newPage({ viewport: { width: 390, height: 844 } });
      const signOut = account.locator("#main-header").getByRole("button", { name: "Sign out" });
      await account.goto(base + "/");
      const caBorder = () => account.getByRole("button", { name: "CA", exact: true })
        .evaluate((button) => getComputedStyle(button.parentElement!).borderLeftWidth);
      assert.equal(await caBorder(), "0px"); // Mobile uses the outer page border.
      assert.equal(await account.locator('.community-nav a[href="/login"]').count(), 0);
      await account.getByRole("link", { name: "Inicia sessió", exact: true }).click();
      await account.waitForURL(base + "/login");
      await account.getByRole("heading", { name: "Compte [crea]", exact: true }).waitFor();
      await account.getByRole("button", { name: "EN", exact: true }).click();
      await account.getByRole("link", { name: "Create a [crea] account" }).click();
      await account.locator('[name="confirmPassword"]').waitFor();
      assert.equal(await account.locator('[name="profile_visibility"]').count(), 0);
      const password = "another local test passphrase";
      await account.locator('[name="username"]').fill("BrowserUser");
      await account.locator('[name="password"]').fill(password);
      await account.locator('[name="confirmPassword"]').fill(password);
      assert.ok(await account.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await account.getByRole("button", { name: "Create a [crea] account" }).click();
      await account.waitForURL(base + "/dashboard");
      const profileEditor = account.locator("#profile");
      const privacy = profileEditor.locator('[name="profile_visibility"]');
      assert.equal(await privacy.inputValue(), "public");
      await privacy.selectOption("private");
      const links = {
        instagram: ["@craft", "https://instagram.com/craft"],
        github: ["craft", "https://github.com/craft"],
        website: ["example.org/work", "https://example.org/work"],
        linkedin: ["https://linkedin.com/in/craft", "https://www.linkedin.com/in/craft"],
        twitter: ["https://twitter.com/craft", "https://x.com/craft"],
        bluesky: ["@craft.bsky.social", "https://bsky.app/profile/craft.bsky.social"],
        discord: ["https://discord.gg/example", "https://discord.gg/example"],
      };
      for (const [network, [input]] of Object.entries(links))
        await profileEditor.locator(`[name="${network}"]`).fill(input);
      const uploadAvatar = async () => {
        await profileEditor.locator('[name="avatar"]').setInputFiles(path.join(uploads, `${image}.jpg`));
        await profileEditor.locator('img[src^="blob:"]').waitFor();
        await profileEditor.getByRole("button", { name: "Save", exact: true }).click();
        const saved = profileEditor.locator('img[src^="/api/media/"]');
        await saved.waitFor();
        assert.equal(await profileEditor.locator('[name="avatar"]').count(), 1);
        assert.equal(await profileEditor.locator('[name="github"]').count(), 1);
        return (await saved.getAttribute("src"))!;
      };
      const avatar = await uploadAvatar();
      assert.equal((await get(avatar)).status, 404);
      assert.equal((await get(avatar, "admin")).status, 200);
      const bytes = await (await account.request.get(base + avatar)).body();
      const meta = await sharp(bytes).metadata();
      assert.deepEqual([meta.format, meta.width, meta.height], ["jpeg", 512, 512]);
      assert.ok(await account.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await account.getByRole("link", { name: /^@browseruser$/i }).click();
      await account.waitForURL(base + "/browseruser");
      assert.equal(await account.locator("img.maker-avatar").getAttribute("src"), avatar);
      for (const [, href] of Object.values(links))
        assert.equal(await account.locator(`.profile-links a[href="${href}"]`).count(), 1);
      assert.ok(await account.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const browserUser = (await db.query<{ id: string }>("SELECT id FROM users WHERE username='browseruser'")).rows[0];
      await db.query("INSERT INTO project_members VALUES($1,$2)", [project, browserUser.id]);
      await db.query("INSERT INTO submission_credits VALUES($1,$2)", [submission, browserUser.id]);
      await db.query("UPDATE submissions SET visibility='public',status='approved' WHERE id=$1", [submission]);
      await db.query("UPDATE users SET featured=true WHERE id=$1", [browserUser.id]);
      for (const route of [avatar, "/browseruser", "/makers/" + browserUser.id]) {
        assert.equal((await get(route)).status, 404);
        assert.equal((await get(route, "owner")).status, 404);
      }
      assert.equal((await get("/browseruser", "admin")).status, 200);
      for (const route of ["/", "/makers", "/owner", "/projects/public-project", `/sessions/${session}`]) {
        for (const viewer of [undefined, "owner"] as const) {
          const html = await text(route, viewer);
          assert.ok(!html.includes(avatar) && !html.includes("browseruser"), route);
        }
      }
      assert.ok((await text("/projects/public-project", "admin")).includes('href="/browseruser"'));
      const changeVisibility = async (value: string) => {
        await account.goto(base + "/dashboard");
        await privacy.selectOption(value);
        await profileEditor.getByRole("button", { name: "Save", exact: true }).click();
        await profileEditor.getByRole("status").waitFor();
      };
      await changeVisibility("public");
      assert.equal((await get(avatar)).status, 200);
      assert.ok((await text("/makers")).includes(avatar));
      assert.ok((await text("/projects/public-project")).includes('href="/browseruser"'));
      await changeVisibility("private");
      assert.equal((await get("/browseruser")).status, 404);
      assert.equal((await get(avatar, "owner")).status, 404);
      assert.equal((await get(avatar, "admin")).status, 200);
      await db.query("UPDATE submissions SET visibility='private',status='pending' WHERE id=$1", [submission]);
      await db.query("DELETE FROM submission_credits WHERE submission_id=$1 AND user_id=$2", [submission, browserUser.id]);
      await db.query("DELETE FROM project_members WHERE project_id=$1 AND user_id=$2", [project, browserUser.id]);
      assert.equal((await get(avatar)).status, 404);

      await account.goto(base + "/dashboard");
      const nextAvatar = await uploadAvatar();
      assert.notEqual(avatar, nextAvatar);
      assert.equal((await get(avatar, "admin")).status, 404);
      await assert.rejects(readFile(path.join(uploads, path.basename(avatar) + ".jpg")), { code: "ENOENT" });
      await profileEditor.locator('[name="remove_avatar"]').check();
      await profileEditor.locator('[name="instagram"]').clear();
      await profileEditor.getByRole("button", { name: "Save", exact: true }).click();
      await profileEditor.locator('[name="remove_avatar"]').waitFor({ state: "detached" });
      assert.equal(await profileEditor.locator('[name="avatar"]').count(), 1);
      assert.equal((await get(nextAvatar, "admin")).status, 404);
      await account.goto(base + "/browseruser");
      assert.equal(await account.locator(".profile-links a").count(), 6);
      assert.equal(await account.locator("img.maker-avatar").count(), 0);
      console.log("Profile photo, visibility, replacement, removal and social links passed.");
      await checkProjectDialog(account, base, path.join(uploads, `${image}.jpg`));
      const newProject = (await db.query("SELECT visibility,status,repo_url FROM projects WHERE title='Mobile project'")).rows;
      assert.deepEqual(newProject, [{visibility:"public", status:"pending", repo_url:"https://example.org/project"}]);
      await account.goto(base + "/sessions/" + session);
      await account.getByText("Add an update", { exact: true }).click();
      await account.getByRole("link", { name: "Mobile project" }).click();
      const fromSession = account.getByRole("dialog", { name: "Add an update" });
      await fromSession.waitFor();
      assert.equal(await fromSession.locator('[name="session_id"]').inputValue(), session);
      await fromSession.locator('[name="title"]').fill("First prototype");
      await fromSession.locator('[name="body"]').fill("We tested the sensor.");
      await fromSession.getByRole("button", { name: "Next" }).click();
      assert.ok(await fromSession.locator('[name="credits"]').isChecked());
      await account.keyboard.press("Escape");
      await fromSession.waitFor({ state: "hidden" });
      await signOut.click();
      await account.waitForURL(base + "/");
      assert.equal(await signOut.count(), 0);
      assert.ok(!(await account.context().cookies()).some((cookie) => cookie.name === "crea-session"));
      await account.setViewportSize({ width: 1280, height: 800 });
      assert.equal(await caBorder(), "4px");
      await account.getByRole("link", { name: "Log in", exact: true }).click();
      await account.locator('[name="username"]').fill("browseruser");
      await account.locator('[name="password"]').fill("an incorrect password");
      await account.getByRole("button", { name: "Sign in" }).click();
      await account.getByRole("alert").filter({ hasText: "Incorrect username or password" }).waitFor();
      assert.equal(await account.locator('[name="username"]').inputValue(), "browseruser");
      await account.locator('[name="password"]').fill(password);
      await account.getByRole("button", { name: "Sign in" }).click();
      await account.waitForURL(base + "/dashboard");
      await account.getByRole("link", { name: "My workspace", exact: true }).waitFor();
      await account.goto(base + "/projects");
      await signOut.click();
      await account.waitForURL(base + "/");
      await account.goto(base + "/dashboard");
      await account.waitForURL(base + "/login");
      await account.close();
      console.log("Browser account checks passed.");
      const verified = await githubSignIn(sessionCookie.split(";")[0]);
      assert.equal(verified.headers.get("location"), "https://crea.example/dashboard#account");
      const fresh = verified.headers.getSetCookie().find((c) => c.startsWith("crea-session="));
      assert.ok(fresh);
      const settings = await browser.newPage({ viewport: { width: 390, height: 844 } });
      await settings.context().addCookies([
        { name: "crea-session", value: fresh.split(";")[0].split("=")[1], url: base },
        { name: "crea-locale", value: "en", url: base },
      ]);
      await settings.goto(base + "/dashboard");
      const githubField = settings.locator('#profile [name="github"]');
      assert.ok(await githubField.isDisabled());
      assert.equal(await githubField.inputValue(), "@fixturemaker");
      await settings.getByRole("link", { name: "Account settings" }).click();
      const panel = settings.locator("#account");
      const handle = panel.locator('input[name="username"]:visible');
      await handle.fill("FixtureMaker");
      await panel.getByRole("button", { name: "Change username" }).click();
      await panel.getByRole("alert").filter({ hasText: "taken" }).waitFor();
      await handle.fill("Renamed_User");
      await panel.getByText("/renamed_user", { exact: true }).waitFor();
      await panel.getByRole("button", { name: "Change username" }).click();
      await panel.getByText(/Username changed/).waitFor();
      assert.equal(await githubField.inputValue(), "@fixturemaker");
      await settings.locator('a[href="/renamed_user"]').waitFor();
      assert.ok(await settings.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const addPassword = panel.locator("form").filter({ has: settings.locator('[name="confirmPassword"]') });
      await addPassword.locator('[name="password"]').fill(password);
      await addPassword.locator('[name="confirmPassword"]').fill(password);
      await addPassword.getByRole("button", { name: "Create a password" }).click();
      await panel.getByText(/Password saved/).waitFor();
      const returning = await githubSignIn();
      assert.equal(returning.headers.get("location"), "https://crea.example/dashboard");
      const otherCookie = returning.headers.getSetCookie().find((c) => c.startsWith("crea-session="));
      assert.ok(otherCookie);
      const oldProfile = await get("/fixturemaker.123456", "admin");
      assert.equal(oldProfile.headers.get("location"), "/renamed_user");
      await panel.locator("summary").click();
      const unlink = panel.locator("details");
      await unlink.locator('[name="currentPassword"]').fill(password);
      await unlink.locator('[name="confirm"]').check();
      await unlink.getByRole("button", { name: "Disconnect GitHub" }).click();
      await panel.getByText(/GitHub is disconnected/).waitFor();
      assert.ok(await githubField.isEnabled());
      assert.equal(await githubField.inputValue(), "");
      const revoked = await fetch(base + "/dashboard", {
        headers: { Cookie: otherCookie.split(";")[0] }, redirect: "manual",
      });
      assert.equal(revoked.headers.get("location"), "/login");
      assert.equal((await githubSignIn()).headers.get("location"), "https://crea.example/login?error=disconnected");
      const linked = await db.query("SELECT id, username, github_id FROM users WHERE id=$1 OR github_id='123456'", [ghUser.id]);
      assert.deepEqual(linked.rows, [{ id: ghUser.id, username: "renamed_user", github_id: null }]);
      await settings.getByRole("button", { name: "Sign out" }).click();
      await settings.waitForURL(base + "/");
      await settings.goto(base + "/login");
      await settings.locator('[name="username"]').fill("renamed_user");
      await settings.locator('[name="password"]').fill(password);
      await settings.getByRole("button", { name: "Sign in" }).click();
      await settings.waitForURL(base + "/dashboard");
      await settings.locator('a[href="/renamed_user"]').waitFor();
      await settings.close();
      console.log("GitHub migration, username, old links and local-only login passed.");
      const context = await browser.newContext();
      await context.addCookies([
        { name: "crea-session", value: tokens.admin, url: base },
        { name: "crea-locale", value: "en", url: base },
      ]);
      const page = await context.newPage();
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`${base}/projects`);
      await page.getByRole("button", { name: "CA", exact: true }).click();
      await page.getByRole("heading", { name: "Fet a [crea]." }).waitFor();
      await page.getByRole("button", { name: "Tanca la sessió" }).waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.getByRole("button", { name: "EN", exact: true }).click();
      await page.getByRole("heading", { name: "Made at [crea]." }).waitFor();
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.getByRole("button", { name: "Create a project" }).click();
      await page.getByRole("dialog").waitFor();
      assert.equal(page.url(), base + "/projects");
      await page.keyboard.press("Escape");
      await page.goto(base + "/admin");
      await page.getByRole("button", { name: "Create a project" }).click();
      await page.getByRole("dialog").locator('[name="owner_id"]').selectOption(owner);
      await page.keyboard.press("Escape");
      await page.goto(`${base}/projects/${created.id}`);
      await page.waitForURL(base + "/projects/created-over-http");
      // Ensure hydration finishes before exercising React's submit handling.
      await page.waitForFunction(() =>
        Array.from(document.querySelectorAll("form")).some((form) =>
          Object.keys(form).some((key) => key.startsWith("__reactProps")),
        ),
      );
      const review = page
        .locator("details")
        .filter({ has: page.locator("summary", { hasText: /^Review$/ }) });
      await review.locator("summary").click();
      const form = review.locator("form").filter({
        has: page.locator('input[name="action"][value="moderate"]'),
      });
      assert.equal(await form.locator('input[name="id"]').count(), 0);
      // Reproduce the DOM-name collision used by React's submitter collection.
      const decisions = await page.evaluate(() => {
        return ["id", "record_id"].map((name) => {
          const testForm = document.createElement("form");
          testForm.innerHTML = `<input type="hidden" name="${name}" value="record"><button name="status" value="approved">Approve</button>`;
          document.body.append(testForm);
          const button = testForm.querySelector("button")!;
          const temp = document.createElement("input");
          temp.name = button.name;
          temp.value = button.value;
          if (testForm.id) temp.setAttribute("form", testForm.id);
          button.before(temp);
          const value = new FormData(testForm).get("status");
          testForm.remove();
          return value;
        });
      });
      assert.deepEqual(decisions, [null, "approved"]);
      for (const [decision, label] of [
        ["approved", "Approve"],
        ["rejected", "Request changes / hide"],
        ["approved", "Approve"],
      ]) {
        const submitted = page.waitForResponse(
          (response) =>
            response.request().method() === "POST" &&
            new URL(response.url()).pathname === "/projects/created-over-http",
        );
        await form.getByRole("button", { name: label, exact: true }).click();
        await submitted;
        await page.waitForFunction(
          () =>
            document.querySelector('[role="status"]')?.textContent === "Saved.",
        );
        const result = await db.query<{ status: string }>(
          "SELECT status FROM projects WHERE id=$1",
          [created.id],
        );
        assert.equal(result.rows[0].status, decision);
      }
      assert.equal((await get("/projects/created-over-http")).status, 200);
      assert.equal((await get(bannerUrl)).status, 200);
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.getByRole("button", { name: "Copy project link" }).click();
      await page.getByText("Link copied", { exact: true }).waitFor();
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), base + "/projects/created-over-http");
      const directory = await text("/projects");
      assert.ok(directory.includes(bannerUrl));
      assert.ok(directory.includes("Runtime <strong>action</strong> verification"));
      const edit = page.locator("form").filter({ has: page.locator('input[name="action"][value="project"]') });
      await page.getByText("Edit project", { exact: true }).click();
      const writeup = edit.locator('[name="writeup"]');
      const editor = edit.locator(".formatting-field").filter({ has: page.locator("textarea[name=writeup]") });
      await writeup.fill("Revised project story");
      await writeup.selectText();
      await editor.getByRole("button", { name: "Bold" }).click();
      assert.equal(await writeup.inputValue(), "**Revised project story**");
      await editor.getByRole("button", { name: "Preview" }).click();
      await editor.locator(".formatting-preview strong").filter({ hasText: "Revised project story" }).waitFor();
      await edit.locator('input[type="file"]').setInputFiles({
        name: "broken.jpg", mimeType: "image/jpeg", buffer: Buffer.from("invalid image"),
      });
      await edit.getByRole("button", { name: "Save", exact: true }).click();
      await edit.getByRole("alert").waitFor();
      assert.equal(await writeup.inputValue(), "**Revised project story**");
      assert.equal((await get(bannerUrl)).status, 200);
      await edit.locator('input[type="file"]').setInputFiles(path.join(uploads, `${image}.jpg`));
      await edit.locator('img[src^="blob:"]').waitFor();
      await edit.locator('[name="banner_alt"]').fill("Replacement");
      await edit.getByRole("button", { name: "Save", exact: true }).click();
      await page.locator(".project-writeup strong").filter({ hasText: "Revised project story" }).waitFor();
      assert.equal((await get(bannerUrl, "owner")).status, 404);
      await assert.rejects(readFile(path.join(uploads, `${created.banner_id}.jpg`)), { code: "ENOENT" });
      await page.reload();
      const replacement = await page.locator("main > img.project-banner").getAttribute("src");
      assert.ok(replacement && replacement !== bannerUrl);
      assert.equal((await get(replacement)).status, 404);
      await page.getByText("Edit project", { exact: true }).click();
      assert.equal(await writeup.inputValue(), "**Revised project story**");
      await edit.locator('[name="slug"]').fill("renamed-project");
      await edit.locator('[name="remove_banner"]').check();
      await edit.getByRole("button", { name: "Save", exact: true }).click();
      await page.locator("main > img.project-banner").waitFor({ state: "detached" });
      assert.equal((await get(replacement, "admin")).status, 404);
      await page.waitForURL(base + "/projects/renamed-project");
      assert.equal((await get("/projects/created-over-http", "owner")).headers.get("location"), "/projects/renamed-project");
      assert.equal((await get("/projects/created-over-http")).status, 404);
      await page.setViewportSize({ width: 390, height: 844 });
      const addUpdate = page.getByRole("button", { name: "Add an update", exact: true });
      await addUpdate.click();
      const update = page.getByRole("dialog", { name: "Add an update" });
      const next = update.getByRole("button", { name: "Next" });
      const back = update.getByRole("button", { name: "Back" });
      await next.click();
      assert.ok(await update.locator('[name="session_id"]:invalid').isVisible());
      await update.locator('[name="session_id"]').selectOption(session);
      await update.locator('[name="title"]').fill("Formatting check");
      const entry = update.locator('[name="body"]');
      await entry.fill("   ");
      await next.click();
      assert.ok(await entry.isVisible());
      await entry.fill("Progress");
      await entry.selectText();
      await entry.press("Control+i");
      assert.equal(await entry.inputValue(), "*Progress*");
      await entry.fill("*Progress*\nNext step");
      await entry.selectText();
      await update.getByRole("button", { name: "Bulleted list" }).click();
      assert.equal(await entry.inputValue(), "- *Progress*\n- Next step");
      await update.getByRole("button", { name: "Preview" }).click();
      await update.locator(".formatting-preview li em").waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await next.click();
      const contributor = update.locator('[name="credits"]').first();
      await next.click();
      assert.ok(await contributor.isVisible());
      await contributor.check();
      const photos = update.locator('[name="photos"]');
      await photos.setInputFiles(path.join(uploads, `${image}.jpg`));
      await update.locator('[name="photo_description"]').fill("Progress photo");
      await back.click();
      assert.equal(await entry.inputValue(), "- *Progress*\n- Next step");
      await next.click();
      await page.keyboard.press("Escape");
      await update.waitFor({ state: "hidden" });
      await addUpdate.click();
      assert.ok(await contributor.isChecked());
      assert.ok((await photos.inputValue()).endsWith(image + ".jpg"));
      await next.click();
      await update.locator(".project-summary li em").waitFor();
      assert.ok(await update.locator(".project-summary").getByText(/CREA SESSION/).isVisible());
      assert.ok(await update.locator('[value="private"]').isChecked());
      assert.ok(await update.evaluate((el) => el.scrollWidth <= el.clientWidth));
      await update.getByRole("button", { name: "Add an update", exact: true }).click();
      await update.waitFor({ state: "hidden" });
      await page.getByRole("img", { name: "Progress photo" }).waitFor();
      await page.locator(".community-update-body .formatted-text li em").filter({ hasText: "Progress" }).waitFor();
      assert.ok((await text(`/sessions/${session}`, "owner")).includes("<li><em>Progress</em></li>"));
      assert.ok(!(await text(`/sessions/${session}`)).includes("Formatting check"));
      const savedUpdate = page.locator(".community-update").filter({ hasText: "Formatting check" });
      await savedUpdate.getByText("Edit update", { exact: true }).click();
      const editEntry = savedUpdate.locator('textarea[name="body"]');
      assert.equal(await editEntry.inputValue(), "- *Progress*\n- Next step");
      const revised = "## Result\n\n[View demo](https://example.org/demo)";
      await editEntry.fill(revised);
      const credit = savedUpdate.locator('[name="credits"]').first();
      await credit.uncheck();
      const saveEntry = savedUpdate.getByRole("button", { name: "Save", exact: true });
      await saveEntry.click();
      await savedUpdate.getByRole("alert").waitFor();
      assert.equal(await editEntry.inputValue(), revised);
      await credit.check();
      await saveEntry.click();
      await savedUpdate.locator('.formatted-text a[href="https://example.org/demo"]').waitFor();
      await page.goto(base + "/admin");
      const maker = page.locator("details").filter({
        has: page.locator("summary").filter({ hasText: /\(@fixturemaker\)/ }),
      });
      await maker.locator(":scope > summary").click();
      await maker.getByRole("checkbox", { name: "Ban account" }).check();
      await maker.getByRole("button", { name: "Save", exact: true }).click();
      await maker.locator(":scope > summary").filter({ hasText: "Banned" }).waitFor();
      assert.equal((await get("/fixturemaker")).status, 404);
      assert.equal((await fetch(base + "/dashboard", {
        headers: { Cookie: localCookie.split(";")[0] },
        redirect: "manual",
      })).status, 307);
      await maker.locator("summary").filter({ hasText: "Delete account" }).click();
      await maker.locator('[name="confirm_username"]').fill("fixturemaker");
      await maker.getByRole("button", { name: "Delete account" }).click();
      await maker.waitFor({ state: "detached" });
      assert.equal((await get("/makers/" + localUser.id, "admin")).status, 404);
      console.log("Formatting previews, project edits and mobile update creation and editing passed.");
      console.log(
        "Browser regression checks passed: hydrated approval/rejection buttons preserve their decision.",
      );
    } finally {
      await browser.close();
    }
  }
  // Restore the newly created fixture to pending before checking the empty showcase.
  await db.query("UPDATE projects SET status='pending' WHERE id=$1", [
    created.id,
  ]);
  await db.query(
    "UPDATE submissions SET visibility='public',status='approved' WHERE id=$1",
    [submission],
  );
  assert.equal((await get(`/api/media/${image}`)).status, 200);
  const publicPDF = await get(
    `/api/reports?session=${session}&scope=public`,
    "admin",
  );
  assert.equal(publicPDF.status, 200);
  await db.query("UPDATE projects SET visibility='private' WHERE id=$1", [
    project,
  ]);
  assert.equal((await get("/projects/public-project")).status, 404);
  assert.equal((await get(`/projects/${project}`)).status, 404);
  assert.equal((await get(`/api/media/${image}`)).status, 404);
  const home = await text("/");
  assert.ok(!home.includes("What we’re making together"));
  assert.ok(!home.includes("PUBLIC PROJECT"));
  console.log(
    "HTTP smoke checks passed: authentication, SSR privacy, protected images/reports, server-action creation and empty showcase.",
  );
} finally {
  await stopServer();
  await socket.stop();
  await db.close();
  await rm(root, { recursive: true, force: true });
}
