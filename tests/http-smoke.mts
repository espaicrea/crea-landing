// Isolated runtime checks: real HTTP requests, Next server actions and the pg wire protocol.
// This fixture database is never used by the application outside this test process.
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { createServer } from "node:net";
import { spawn } from "node:child_process";
import { randomUUID, createHash } from "node:crypto";
import { readFile, mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import sharp from "sharp";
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
const uploads = await mkdtemp(path.join(tmpdir(), "crea-http-"));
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
try {
  await db.exec(
    await readFile(
      new URL("../db/migrations/001_initial.sql", import.meta.url),
      "utf8",
    ),
  );
  await db.exec("CREATE TABLE schema_migrations(name text PRIMARY KEY)");
  for (const [id, username, role] of [
    [owner, "owner", "maker"],
    [admin, "admin", "admin"],
  ])
    await db.query(
      "INSERT INTO users(id,github_id,username,name,role) VALUES($1,$2,$3,$4,$5)",
      [id, id, username, username, role],
    );
  for (const [who, token] of Object.entries(tokens))
    await db.query(
      "INSERT INTO auth_sessions VALUES($1,$2,now()+interval '1 day')",
      [
        createHash("sha256").update(token).digest("hex"),
        who === "admin" ? admin : owner,
      ],
    );
  await db.query(
    "INSERT INTO projects(id,owner_id,title,description,visibility,status) VALUES($1,$2,'PUBLIC PROJECT','A real public project','public','approved')",
    [project, owner],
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
  await socket.start();
  child = spawn(
    process.execPath,
    [
      "--import", "./tests/github-fixture.mjs",
      "node_modules/next/dist/bin/next",
      "start",
      "--hostname",
      "127.0.0.1",
      "--port",
      String(port),
    ],
    {
      env: {
        ...process.env,
        NODE_ENV: "production",
        CREA_EMBEDDED_DB: "1",
        APP_URL: "https://crea.example",
        ADMIN_GITHUB_IDS: "",
        GITHUB_CLIENT_ID: "fixture-client",
        GITHUB_CLIENT_SECRET: "fixture-secret",
        DATABASE_URL: `postgresql://postgres:postgres@127.0.0.1:${dbPort}/postgres`,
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
  const dashboard = await fetch(base + "/dashboard", {
    headers: { Cookie: sessionCookie.split(";")[0] },
    redirect: "manual",
  });
  assert.equal(dashboard.status, 200);
  assert.match(await dashboard.text(), /@fixturemaker/);
  assert.equal((await get("/dashboard")).status, 307);
  assert.equal((await get("/admin", "owner")).status, 307);
  assert.equal((await get("/api/reports?scope=internal", "owner")).status, 403);
  assert.equal((await get(`/api/media/${image}`)).status, 404);
  assert.equal((await get(`/api/media/${image}`, "owner")).status, 200);
  assert.equal(
    (await get(`/api/media/${image}`, "owner")).headers.get("cache-control"),
    "private, no-store",
  );
  const publicProject = await text(`/projects/${project}`);
  assert.ok(publicProject.includes("PUBLIC PROJECT"));
  assert.ok(!publicProject.includes("PRIVATE BODY"));
  assert.ok(!publicProject.includes(image));
  assert.ok(
    (await text(`/projects/${project}`, "owner")).includes("PRIVATE BODY"),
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
  const decode = (s: string) =>
    s
      .replaceAll("&quot;", '"')
      .replaceAll("&#x27;", "'")
      .replaceAll("&amp;", "&")
      .replaceAll("&lt;", "<")
      .replaceAll("&gt;", ">");
  const body = new FormData();
  for (const input of projectForm.matchAll(/<input\b[^>]*>/g)) {
    const name = /name="([^"]+)"/.exec(input[0])?.[1],
      value = /value="([^"]*)"/.exec(input[0])?.[1];
    if (name && input[0].includes('type="hidden"'))
      body.append(decode(name), decode(value || ""));
  }
  body.set("title", "Created over HTTP");
  body.set("description", "Runtime action verification");
  body.set("repo_url", "https://github.com/crea/runtime");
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
    await db.query<{ id: string; status: string; owner_id: string }>(
      "SELECT id,status,owner_id FROM projects WHERE title='Created over HTTP'",
    )
  ).rows[0];
  assert.equal(created.status, "pending");
  assert.equal(created.owner_id, owner);
  if (process.env.BROWSER_SMOKE === "1") {
    const { chromium } = await import("playwright");
    const browser = await chromium.launch();
    try {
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
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.getByRole("button", { name: "EN", exact: true }).click();
      await page.getByRole("heading", { name: "Made at [crea]." }).waitFor();
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(`${base}/projects/${created.id}`);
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
            new URL(response.url()).pathname === `/projects/${created.id}`,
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
      assert.equal((await get(`/projects/${created.id}`)).status, 200);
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
  assert.equal((await get(`/projects/${project}`)).status, 404);
  assert.equal((await get(`/api/media/${image}`)).status, 404);
  const home = await text("/");
  assert.ok(!home.includes("What we’re making together"));
  assert.ok(!home.includes("PUBLIC PROJECT"));
  console.log(
    "HTTP smoke checks passed: authentication, SSR privacy, protected images/reports, server-action creation and empty showcase.",
  );
} finally {
  if (child && child.exitCode === null) {
    child.kill("SIGTERM");
    await new Promise<void>((r) => child!.once("exit", () => r()));
  }
  await socket.stop();
  await db.close();
  await rm(uploads, { recursive: true, force: true });
}
