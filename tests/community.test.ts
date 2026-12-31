import { applyMigrations } from "./migrations";
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import type { Database } from "../lib/community/db";
import type { User, Project, Submission } from "../lib/community/types";
import * as service from "../lib/community/service";
import * as q from "../lib/community/queries";
import { publicSubmission } from "../lib/community/policy";
import { reportData, renderReport } from "../lib/community/reports";
import { dictionary } from "../lib/community/i18n";
import { prepareImages } from "../lib/community/uploads";
import { authenticateLocal } from "../lib/community/local-auth";
import { updateAccount } from "../lib/community/account";
import { usernameConflict } from "../lib/community/handles";
const pg = new PGlite();
const db: Database = pg;
const maker = (role: "maker" | "admin" = "maker"): User => ({
  id: randomUUID(),
  github_id: randomUUID(),
  github_login: null,
  username: `u${randomUUID().slice(0, 8)}`,
  name: "Maker",
  bio: "",
  profile_visibility: "public",
  avatar_id: null,
  social_links: {},
  role,
  featured: false,
  suspended: false,
  deleted_at: null,
});
let owner: User,
  member: User,
  stranger: User,
  admin: User,
  sessionId: string,
  projectId: string;
async function tx<T>(fn: () => Promise<T>) {
  await pg.exec("BEGIN");
  try {
    const result = await fn();
    await pg.exec("COMMIT");
    return result;
  } catch (error) {
    await pg.exec("ROLLBACK");
    throw error;
  }
}
async function getProject() {
  return (
    await db.query<Project>("SELECT * FROM projects WHERE id=$1", [projectId])
  ).rows[0];
}
async function approveProject() {
  const p = await getProject();
  await service.moderate(db, admin, {
    table: "projects",
    id: projectId,
    status: "approved",
    version: p.version,
  });
}
async function createUpdate(
  user = owner,
  visibility = "public",
  session = sessionId,
) {
  await service.saveSubmission(db, user, {
    project_id: projectId,
    session_id: session,
    title: "Update",
    body: "Built a prototype.",
    visibility,
    credits: [owner.id, member.id],
  });
  return (
    await db.query<Submission>(
      "SELECT * FROM submissions WHERE project_id=$1 AND session_id=$2",
      [projectId, session],
    )
  ).rows[0];
}
async function approveUpdate(s: Submission) {
  await service.moderate(db, admin, {
    table: "submissions",
    id: s.id,
    status: "approved",
    version: s.version,
  });
}
before(async () => {
  await applyMigrations(pg);
});
after(async () => {
  await pg.close();
});
beforeEach(async () => {
  await pg.exec(
    "TRUNCATE users,sessions,projects,auth_sessions,audit_log,local_auth_attempts CASCADE",
  );
  [owner, member, stranger, admin] = [
    maker(),
    maker(),
    maker(),
    maker("admin"),
  ];
  for (const u of [owner, member, stranger, admin])
    await db.query(
      "INSERT INTO users(id,github_id,username,name,role,profile_visibility) VALUES($1,$2,$3,$4,$5,$6)",
      [u.id, u.github_id, u.username, u.name, u.role, u.profile_visibility],
    );
  sessionId = await service.saveSession(db, admin, {
    number: 14,
    title: "[crea] #14",
    date: "2026-11-20",
    description: "Build together",
    luma_url: "https://luma.com/crea",
    submissions_open: true,
    attendance: 32,
    registrations: null,
    notes: "Do not export this private note",
  });
  ({ projectId } = await service.saveProject(db, owner, {
    title: "Test project",
    description: "A community project",
    repo_url: "https://github.com/crea/project",
    visibility: "public",
  }));
  await service.changeMember(db, owner, {
    project_id: projectId,
    username: member.username,
  });
});
test("project addresses normalize titles, handle duplicates and reserve UUID paths", async () => {
  const create = (title: string, slug?: string) =>
    service.saveProject(db, owner, {
      title, slug, description: "Demo", repo_url: "", visibility: "private",
    });
  const first = await create("🌱 L’Hort intel·ligent de Gràcia!");
  assert.equal(first.projectSlug, "l-hort-intel-ligent-de-gracia");
  assert.equal((await create("🌱 L’Hort intel·ligent de Gràcia!")).projectSlug, first.projectSlug + "-2");
  assert.equal((await create("🚀")).projectSlug, "project");
  assert.equal((await create(projectId)).projectSlug, "p-" + projectId);
  assert.equal((await create("Demo", "Plantify")).projectSlug, "plantify");
  for (const slug of [projectId, "bad/path", "hello--world", "x".repeat(61)]) {
    await assert.rejects(create("Demo", slug), { code: "invalidProjectSlug" });
  }
  assert.equal(await q.projectById(first.projectSlug, stranger, db), null);
  assert.equal((await q.projectById(first.projectSlug, owner, db))?.id, first.projectId);
});

test("project aliases remain reserved and respect current access after renaming", async () => {
  const original = await getProject();
  assert.equal(original.slug, "test-project");
  const edit = { ...original, title: "Another title" };
  assert.equal((await service.saveProject(db, owner, edit)).projectSlug, original.slug);
  await service.saveProject(db, owner, { ...await getProject(), slug: "my-project" });
  assert.equal((await q.projectById(original.slug, member, db))?.slug, "my-project");
  assert.equal(await q.projectById(original.slug, null, db), null);
  await assert.rejects(tx(() => service.saveProject(db, stranger, {
    title: "Another project", slug: original.slug, description: "Demo", repo_url: "", visibility: "public",
  })), { code: "23505", constraint: "project_slugs_pkey" });
  await approveProject();
  for (const key of [projectId, original.slug, "my-project"]) {
    assert.equal((await q.projectById(key, null, db))?.id, projectId);
  }
  await service.saveProject(db, owner, { ...await getProject(), slug: original.slug });
  assert.equal((await q.projectById("my-project", owner, db))?.slug, original.slug);
});

test("local credentials stay separate from profiles and GitHub identities", async () => {
  const form = new FormData();
  const password = " a long passphrase ";
  form.set("mode", "register");
  form.set("username", " Maker_24 ");
  form.set("role", "admin");
  form.set("password", "short");
  assert.deepEqual(await authenticateLocal(db, form), { error: "passwordHint" });
  form.set("password", password);
  assert.deepEqual(await authenticateLocal(db, form), { error: "passwordMismatch" });
  form.set("confirmPassword", password);
  form.set("profile_visibility", "private");
  const result = await authenticateLocal(db, form);
  assert.ok("userId" in result);
  const user = (await db.query<User>("SELECT * FROM users WHERE id=$1", [result.userId])).rows[0];
  assert.equal(user.username, "maker_24");
  assert.equal(user.profile_visibility, "public");
  assert.equal(user.role, "maker");
  assert.equal(user.github_id, null);
  assert.ok(!("password_hash" in user));
  const { rows } = await db.query("SELECT password_hash FROM local_credentials");
  assert.equal(rows.length, 1);
  assert.ok(!rows[0].password_hash.includes(password));
  await service.changeMember(db, owner, { project_id: projectId, username: "@MAKER_24" });
  assert.equal((await q.makerById(user.id, owner, db))?.username, user.username);
  assert.ok((await q.team(projectId, db)).some((member) => member.id === user.id));
  for (const username of ["MAKER_24", admin.username]) {
    form.set("username", username);
    assert.deepEqual(await authenticateLocal(db, form), { error: "usernameTaken" });
  }
  form.set("mode", "login");
  assert.deepEqual(await authenticateLocal(db, form), { error: "invalidCredentials" });
  form.set("username", "Maker_24");
  assert.deepEqual(await authenticateLocal(db, form), result);
  form.set("password", password.trim());
  assert.deepEqual(await authenticateLocal(db, form), { error: "invalidCredentials" });
  form.set("password", password);
  await service.manageUser(db, admin, { id: user.id, role: "maker", suspended: "yes" });
  assert.deepEqual(await authenticateLocal(db, form), { error: "invalidCredentials" });
});
test("GitHub makers can rename, add a password and disconnect on the same account", async () => {
  const session = "account-session";
  const password = "a local test passphrase";
  const change = (values: Record<string, string>) => {
    const form = new FormData();
    for (const [k,v] of Object.entries(values)) form.set(k,v);
    return tx(() => updateAccount(db, owner.id, session, form));
  };
  const rename = { action: "rename", username: " New_Name " };
  const disconnect = { action: "disconnect", currentPassword: password, confirm: "yes" };
  const add = { action: "password", password, confirmPassword: password };
  await db.query("INSERT INTO auth_sessions VALUES ($1,$2,now()+interval '1 day',now()-interval '1 hour')", [session,owner.id]);
  assert.equal(await change(rename), "verifyRequired");
  assert.equal(await change(add), "verifyRequired");
  await db.query("UPDATE auth_sessions SET github_verified_at=now()");
  assert.equal(await change(disconnect), "forbidden");
  assert.equal(await change({ ...rename, username: "invalid.name" }), "usernameHint");
  await assert.rejects(change({...rename,username: member.username}), usernameConflict);
  assert.equal(await change(rename), null);
  assert.equal((await q.makerByUsername(owner.username, owner, db))?.username, "new_name");
  assert.equal((await q.makerByUsername(owner.username, null, db))?.username, "new_name");
  assert.equal((await q.makerByUsername("new_name", owner, db))?.id, owner.id);
  await assert.rejects(db.query("UPDATE users SET username=$1 WHERE id=$2", [owner.username,member.id]), usernameConflict);
  assert.equal(await change({...add,confirmPassword: "different"}), "passwordMismatch");
  assert.equal(await change(add), null);
  assert.equal(await change(disconnect), "forbidden");
  const login = new FormData();
  login.set("mode", "login");
  login.set("username", owner.username);
  login.set("password", password);
  assert.deepEqual(await authenticateLocal(db, login), {error:"invalidCredentials"});
  login.set("username","new_name");
  assert.deepEqual(await authenticateLocal(db, login), { userId: owner.id });
  await db.query("INSERT INTO auth_sessions VALUES ($1,$2,now()+interval '1 day')", [session,owner.id]);
  assert.equal(await change({ ...rename, username: "next-name" }), "wrongPassword");
  assert.equal(await change({...disconnect,confirm:"no"}), "forbidden");
  assert.equal(await change({...disconnect,currentPassword: "the wrong passphrase"}), "wrongPassword");
  assert.equal(await change(disconnect), null);
  const detached = await q.makerById(owner.id, owner, db);
  assert.equal(detached?.github_id, null);
  assert.equal(detached?.github_login, null);
  assert.equal(detached?.role, owner.role);
  assert.equal((await getProject()).owner_id, owner.id);
  assert.deepEqual(await authenticateLocal(db, login), { userId: owner.id });
});
test("password users can change their handle and password without losing their role", async () => {
  const session = "admin-session";
  const password = "a local test passphrase";
  const next = "a different local passphrase";
  await db.query("UPDATE users SET username='admin.1234' WHERE id=$1", [admin.id]);
  await db.query("INSERT INTO auth_sessions VALUES ($1,$2,now()+interval '1 day',now())", [session,admin.id]);
  const form = new FormData();
  const save = () => tx(() => updateAccount(db, admin.id, session, form));
  form.set("action","password");
  form.set("password",password);
  form.set("confirmPassword",password);
  assert.equal(await save(), null);
  const login = new FormData();
  login.set("mode", "login");
  login.set("username","admin.1234");
  login.set("password",password);
  assert.deepEqual(await authenticateLocal(db, login), {userId:admin.id});
  await db.query("INSERT INTO auth_sessions VALUES ($1,$2,now()+interval '1 day')", [session,admin.id]);
  form.set("action","rename");
  form.set("username","New-Admin");
  form.set("currentPassword",next);
  assert.equal(await save(), "wrongPassword");
  form.set("currentPassword",password);
  assert.equal(await save(), null);
  assert.equal((await q.makerByUsername("new-admin",admin,db))?.role, "admin");
  form.set("action","password");
  form.set("password",next);
  form.set("confirmPassword",next);
  assert.equal(await save(), null);
  login.set("username","new-admin");
  assert.deepEqual(await authenticateLocal(db, login), {error:"invalidCredentials"});
  login.set("password",next);
  assert.deepEqual(await authenticateLocal(db, login), {userId:admin.id});
});
test("local sign-in limits attempts per normalized username until the window expires", async () => {
  const form = new FormData();
  form.set("mode", "login");
  form.set("username", "Alice");
  form.set("password", "an incorrect password");
  await db.query("INSERT INTO local_auth_attempts VALUES ('login:alice',10,now()+interval '1 minute')");
  assert.deepEqual(await authenticateLocal(db, form), { error: "tooManyAttempts" });
  await db.query("UPDATE local_auth_attempts SET expires_at = now() - interval '1 minute'");
  assert.deepEqual(await authenticateLocal(db, form), { error: "invalidCredentials" });
});
test("project links accept websites and can be cleared, but reject non-web URLs", async () => {
  for (const repo_url of ["https://example.org/demo?lang=ca#intro", "http://example.org", ""]) {
    await service.saveProject(db, owner, { ...(await getProject()), repo_url });
    assert.equal((await getProject()).repo_url, repo_url);
  }
  for (const repo_url of ["javascript:alert(1)", "mailto:test@example.org", "invalid"]) {
    await assert.rejects(
      service.saveProject(db, owner, { ...(await getProject()), repo_url }),
      { code: "invalid" },
    );
  }
});
test("project edits keep the banner and write-up unless explicitly cleared", async () => {
  const banner = randomUUID();
  const writeup = "First paragraph.\n\nSecond paragraph.";
  await service.saveProject(db, owner, {
    ...(await getProject()), writeup, banner_alt: "Prototype",
  }, banner);
  const withBanner = await getProject();
  await assert.rejects(service.saveProject(db, member, {
    ...withBanner, remove_banner: "yes",
  }), { code: "forbidden" });
  await assert.rejects(service.saveProject(db, owner, {
    ...withBanner, writeup: "x".repeat(50001),
  }), { code: "invalid" });
  const result = await service.saveProject(db, owner, {
    ...withBanner, writeup: undefined, banner_alt: undefined, title: "New title",
  });
  assert.deepEqual(result.removedImages, []);
  const updated = await getProject();
  assert.equal(updated.banner_id, banner);
  assert.equal(updated.banner_alt, "Prototype");
  assert.equal(updated.writeup, writeup);
  const cleared = await service.saveProject(db, owner, {
    ...updated, writeup: "", remove_banner: "yes",
  });
  assert.deepEqual(cleared.removedImages, [banner]);
  const final = await getProject();
  assert.equal(final.banner_id, null);
  assert.equal(final.banner_alt, "");
  assert.equal(final.writeup, "");
});
test("public visibility requires both project and submission approval", () => {
  for (const pv of ["public", "private"] as const)
    for (const ps of ["approved", "pending", "rejected"] as const)
      for (const sv of ["public", "private"] as const)
        for (const ss of ["approved", "pending", "rejected"] as const)
          assert.equal(
            publicSubmission(
              { visibility: pv, status: ps },
              { visibility: sv, status: ss },
            ),
            pv === "public" &&
              ps === "approved" &&
              sv === "public" &&
              ss === "approved",
          );
});
test("pending content and private photos are hidden from public queries", async () => {
  const s = await createUpdate();
  assert.equal((await q.projects(null, false, db)).length, 0);
  assert.equal(await q.projectById(projectId, null, db), null);
  assert.equal((await q.submissions(null, {}, db)).length, 0);
  assert.equal((await q.projects(member, true, db)).length, 1);
  assert.equal((await q.submissions(member, {}, db)).length, 1);
  assert.equal((await q.submissions(stranger, {}, db)).length, 0);
  await approveProject();
  await approveUpdate(s);
  assert.equal((await q.submissions(null, {}, db)).length, 1);
  await db.query("UPDATE projects SET visibility='private' WHERE id=$1", [
    projectId,
  ]);
  assert.equal((await q.submissions(null, {}, db)).length, 0);
  const mediaId = randomUUID();
  await db.query("INSERT INTO media(id,submission_id,alt) VALUES($1,$2,$3)", [
    mediaId,
    s.id,
    "Photo",
  ]);
  const publicStats = await q.stats(false, null, db);
  assert.equal(publicStats.projects, 0);
  assert.equal(publicStats.submissions, 0);
  assert.equal(publicStats.makers, 0);
  assert.equal((await q.submissions(admin, {}, db)).length, 1);
});
test("teammates can submit; outsiders cannot modify projects or submit", async () => {
  await assert.rejects(
    () =>
      service.saveSubmission(db, stranger, {
        project_id: projectId,
        session_id: sessionId,
        title: "Attack",
        body: "No",
        visibility: "public",
        credits: [stranger.id],
      }),
    { code: "forbidden" },
  );
  await assert.rejects(
    () =>
      service.changeMember(db, member, {
        project_id: projectId,
        username: stranger.username,
      }),
    { code: "forbidden" },
  );
  await createUpdate(member);
  assert.equal((await q.submissions(member, {}, db)).length, 1);
});
test("closed sessions reject new submissions, including admin backfill, and can reopen", async () => {
  await db.query("UPDATE sessions SET submissions_open=false WHERE id=$1", [
    sessionId,
  ]);
  await assert.rejects(() => createUpdate(), { code: "closed" });
  await assert.rejects(() => createUpdate(admin), { code: "closed" });
  await db.query("UPDATE sessions SET submissions_open=true WHERE id=$1", [
    sessionId,
  ]);
  await createUpdate();
  await assert.rejects(() => createUpdate(), { code: "duplicate" });
});
test("public edits return to review and stale moderator decisions fail", async () => {
  await approveProject();
  const before = await getProject();
  await service.saveProject(db, owner, { ...before, title: "Updated title" });
  assert.equal((await getProject()).status, "pending");
  await assert.rejects(
    () =>
      service.moderate(db, admin, {
        table: "projects",
        id: projectId,
        status: "approved",
        version: before.version,
      }),
    { code: "conflict" },
  );
  assert.equal((await q.projects(null, false, db)).length, 0);
  await approveProject();
  const s = await createUpdate(member);
  await approveUpdate(s);
  const current = (
    await db.query<Submission>("SELECT * FROM submissions WHERE id=$1", [s.id])
  ).rows[0];
  await service.saveSubmission(db, member, {
    ...current,
    title: "Changed update",
    credits: [member.id],
  });
  assert.equal((await q.submissions(null, {}, db)).length, 0);
});
test("invalid credits roll back the entire update", async () => {
  await assert.rejects(
    () =>
      tx(() =>
        service.saveSubmission(db, owner, {
          project_id: projectId,
          session_id: sessionId,
          title: "Invalid credit",
          body: "Test",
          visibility: "public",
          credits: [stranger.id],
        }),
      ),
    { code: "memberMissing" },
  );
  assert.equal((await db.query("SELECT * FROM submissions")).rows.length, 0);
  await assert.rejects(
    () =>
      service.changeMember(db, owner, {
        project_id: projectId,
        username: "unregistered",
      }),
    { code: "memberMissing" },
  );
});
test("only admins can review, feature, manage sessions, or change roles", async () => {
  const p = await getProject();
  await assert.rejects(
    () =>
      service.moderate(db, owner, {
        table: "projects",
        id: projectId,
        status: "approved",
        version: p.version,
      }),
    { code: "forbidden" },
  );
  await assert.rejects(
    () =>
      service.feature(db, owner, {
        table: "projects",
        id: projectId,
        enabled: "yes",
      }),
    { code: "forbidden" },
  );
  await assert.rejects(() => service.saveSession(db, member, {}), {
    code: "forbidden",
  });
  await assert.rejects(
    () => service.manageUser(db, owner, { id: stranger.id, role: "admin" }),
    { code: "forbidden" },
  );
  await assert.rejects(
    () => service.manageUser(db, admin, { id: admin.id, role: "maker" }),
    { code: "forbidden" },
  );
  await assert.rejects(
    () =>
      service.feature(db, admin, {
        table: "projects",
        id: projectId,
        enabled: "yes",
      }),
    { code: "invalid" },
  );
});
test("statistics distinguish public and private work and deduplicate makers", async () => {
  await approveProject();
  const first = await createUpdate();
  await approveUpdate(first);
  const secondSession = await service.saveSession(db, admin, {
    number: 13,
    title: "Historical session",
    date: "2026-10-01",
    description: "",
    luma_url: "",
    submissions_open: true,
    attendance: null,
    registrations: 40,
    notes: "",
  });
  const second = await createUpdate(member, "public", secondSession);
  await approveUpdate(second);
  const global = await q.stats(false, null, db);
  assert.equal(global.projects, 1);
  assert.equal(global.submissions, 2);
  assert.equal(global.makers, 2);
  assert.equal(global.attendance, 32);
  assert.equal(global.attendance_sessions, 1);
  assert.equal(global.registrations, 40);
  const event = await q.stats(false, sessionId, db);
  assert.equal(event.makers, 2);
  await db.query("UPDATE submissions SET visibility='private' WHERE id=$1", [
    second.id,
  ]);
  assert.equal((await q.stats(false, null, db)).submissions, 1);
  assert.equal((await q.stats(true, null, db)).submissions, 2);
});
test("reports export private work as aggregate counts and produce real PDFs in all locales", async () => {
  const s = await createUpdate(owner, "private");
  await db.query(
    "UPDATE submissions SET title='SECRET TITLE',body='SECRET BODY' WHERE id=$1",
    [s.id],
  );
  const report = await reportData(db, true, sessionId);
  assert.equal(report.counts.submissions, 1);
  assert.equal(report.publicCounts.submissions, 0);
  assert.equal(report.updates.length, 0);
  assert.ok(!JSON.stringify(report).includes("SECRET"));
  assert.ok(!JSON.stringify(report).includes("Do not export"));
  const font = await readFile(
    new URL("../public/fonts/PlusJakartaSans.ttf", import.meta.url),
  );
  for (const locale of ["en", "ca", "es"] as const) {
    const bytes = await renderReport(report, dictionary(locale), font);
    assert.ok((await PDFDocument.load(bytes)).getPageCount() > 0);
  }
});
test("images are decoded, resized and stripped of metadata; invalid uploads fail", async () => {
  const image = await sharp({
    create: { width: 2500, height: 100, channels: 3, background: "red" },
  })
    .png()
    .toBuffer();
  const result = await prepareImages(
    [new File([new Uint8Array(image)], "photo.png", { type: "image/png" })],
    "Workbench",
  );
  const metadata = await sharp(result[0].bytes).metadata();
  assert.equal(metadata.format, "jpeg");
  assert.equal(metadata.width, 2000);
  assert.equal(metadata.exif, undefined);
  await assert.rejects(
    () =>
      prepareImages(
        [new File(["<svg/>"], "bad.png", { type: "image/png" })],
        "",
      ),
    { code: "imageError" },
  );
  await assert.rejects(
    () =>
      prepareImages(
        Array(7).fill(new File(["x"], "photo.jpg", { type: "image/jpeg" })),
        "",
      ),
    { code: "tooManyImages" },
  );
});

test("private makers can contribute without exposing their identity to teammates or the public", async () => {
  const data = { name: "Private contributor", bio: "Private bio", profile_visibility: "private" };
  await service.saveProfile(db, member, data);
  await db.query("UPDATE users SET featured=true, username='changed_handle' WHERE id=$1", [member.id]);
  const update = await createUpdate(member);
  await approveProject();
  await approveUpdate(update);
  assert.equal((await q.submissions(null, {}, db)).length, 1);
  assert.ok((await q.credits(update.id, db)).some((u) => u.id === member.id));
  assert.equal((await q.publicMakers(db)).some((u) => u.id === member.id), false);
  for (const viewer of [null, stranger, owner]) {
    assert.equal(await q.makerById(member.id, viewer, db), null);
    assert.equal(await q.makerByUsername("changed_handle", viewer, db), null);
    assert.equal(await q.makerByUsername(member.username, viewer, db), null);
  }
  for (const viewer of [member, admin]) {
    assert.equal((await q.makerById(member.id, viewer, db))?.bio, data.bio);
    assert.equal((await q.makerByUsername(member.username, viewer, db))?.id, member.id);
  }
  for (const internal of [false, true]) {
    const report = await reportData(db, internal, sessionId);
    assert.deepEqual(report.updates[0].people, [owner.name]);
  }
  await assert.rejects(service.saveProfile(db, member, {...data, profile_visibility: "other"}), {code: "invalid"});
  await service.saveProfile(db, member, {name: data.name, bio: "New bio"});
  assert.equal(await q.makerById(member.id, owner, db), null);
  await service.saveProfile(db, member, {...data, profile_visibility: "public"});
  assert.equal((await q.makerById(member.id, null, db))?.name, data.name);
});

test("maker profiles expose private work only to teammates and admins", async () => {
  assert.equal((await q.makerByUsername(member.username, null, db))?.id, member.id);
  assert.equal((await q.makerByUsername(member.username, stranger, db))?.id, member.id);
  assert.equal((await q.makerByUsername(member.username.toUpperCase(), owner, db))?.id, member.id);
  assert.equal((await q.makerByUsername(member.username, admin, db))?.id, member.id);
  assert.equal((await q.makerById(member.id, null, db))?.id, member.id);
  assert.equal((await q.makerById(member.id, stranger, db))?.id, member.id);
  assert.equal((await q.makerById(member.id, owner, db))?.id, member.id);
  await createUpdate();
  assert.equal((await q.makerWork(member.id, null, db)).own.length, 0);
  assert.equal((await q.makerWork(member.id, owner, db)).own.length, 1);
  assert.equal((await q.makerWork(member.id, owner, db)).work.length, 1);
});

test("photo removal returns only files attached to the edited update", async () => {
  const s = await createUpdate(),
    attached = randomUUID(),
    unrelated = randomUUID();
  await db.query("INSERT INTO media(id,submission_id,alt) VALUES($1,$2,$3)", [
    attached,
    s.id,
    "Photo",
  ]);
  const result = await service.saveSubmission(db, owner, {
    ...s,
    credits: [owner.id],
    remove_images: [attached, unrelated],
  });
  assert.deepEqual(result.removedImages, [attached]);
  assert.equal((await q.media(s.id, db)).length, 0);
});

test("linked GitHub identity takes precedence and avatar changes only remove the previous file", async () => {
  const avatar = randomUUID();
  const data = {
    name: "Profile", bio: "Hello", github: "other-account",
    website: "maker.example.org", instagram: "@example",
    avatar_id: randomUUID(),
  };
  assert.deepEqual(await service.saveProfile(db, owner, data, avatar), []);
  const saved = await q.makerById(owner.id, owner, db);
  assert.ok(saved);
  assert.equal(saved.avatar_id, avatar);
  assert.deepEqual(saved.social_links, {
    website: "https://maker.example.org/",
    instagram: "https://instagram.com/example",
  });
  assert.equal(saved.github_id, owner.github_id);
  await assert.rejects(service.saveProfile(db, saved, { ...data, website: "javascript:alert(1)" }), {code: "invalidSocial"});
  assert.deepEqual(await service.saveProfile(db, saved, { ...data, instagram: "", remove_avatar: "yes" }), [avatar]);
  const cleared = await q.makerById(owner.id, owner, db);
  assert.equal(cleared?.avatar_id, null);
  assert.deepEqual(cleared?.social_links, { website: "https://maker.example.org/" });
});

test("admins can ban and delete accounts while preserving shared work and credits", async () => {
  const avatar = randomUUID();
  await service.saveProfile(db, owner, {
    name: "Original maker", bio: "Personal information", website: "https://example.com",
  }, avatar);
  const update = await createUpdate();
  await db.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES('ban-token',$1,now()+interval '1 day')", [owner.id]);
  await db.query("INSERT INTO local_credentials(user_id,password_hash) VALUES($1,'test-hash')", [owner.id]);

  const confirmation = { id: owner.id, confirm_username: owner.username };
  await assert.rejects(service.deleteUser(db, stranger, confirmation), { code: "forbidden" });
  await assert.rejects(service.deleteUser(db, admin, { id: admin.id, confirm_username: admin.username }), { code: "forbidden" });
  await assert.rejects(service.deleteUser(db, admin, { id: owner.id, confirm_username: "wrong-name" }), { code: "confirmDeleteUser" });

  await service.manageUser(db, admin, { id: owner.id, role: "maker", suspended: "yes" });
  assert.equal(await q.makerById(owner.id, null, db), null);
  assert.equal((await db.query("SELECT 1 FROM auth_sessions WHERE user_id=$1", [owner.id])).rows.length, 0);
  await service.manageUser(db, admin, { id: owner.id, role: "maker" });
  assert.equal((await q.makerById(owner.id, null, db))?.id, owner.id);

  assert.deepEqual(await tx(() => service.deleteUser(db, admin, confirmation)), [avatar]);
  assert.equal(await q.makerById(owner.id, admin, db), null);
  assert.equal(await q.makerByUsername(owner.username, null, db), null);
  const { rows: [deleted] } = await db.query<User>("SELECT * FROM users WHERE id=$1", [owner.id]);
  assert.ok(deleted.deleted_at);
  assert.deepEqual([deleted.github_id, deleted.avatar_id, deleted.bio, deleted.social_links], [null, null, "", {}]);
  assert.equal((await db.query("SELECT 1 FROM local_credentials WHERE user_id=$1", [owner.id])).rows.length, 0);
  assert.equal((await q.projectById(projectId, admin, db))?.owner_id, owner.id);
  assert.ok((await q.credits(update.id, db)).some((credit) => credit.id === owner.id));
  await assert.rejects(service.manageUser(db, admin, { id: owner.id, role: "maker" }), { code: "invalid" });
});
