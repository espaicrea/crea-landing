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
const pg = new PGlite();
const db: Database = pg;
const maker = (role: "maker" | "admin" = "maker"): User => ({
  id: randomUUID(),
  github_id: randomUUID(),
  username: `u${randomUUID().slice(0, 8)}`,
  name: "Maker",
  bio: "",
  role,
  featured: false,
  suspended: false,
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
  await pg.exec(
    await readFile(
      new URL("../db/migrations/001_initial.sql", import.meta.url),
      "utf8",
    ),
  );
});
after(async () => {
  await pg.close();
});
beforeEach(async () => {
  await pg.exec(
    "TRUNCATE users,sessions,projects,auth_sessions,audit_log CASCADE",
  );
  [owner, member, stranger, admin] = [
    maker(),
    maker(),
    maker(),
    maker("admin"),
  ];
  for (const u of [owner, member, stranger, admin])
    await db.query(
      "INSERT INTO users(id,github_id,username,name,role) VALUES($1,$2,$3,$4,$5)",
      [u.id, u.github_id, u.username, u.name, u.role],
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
  projectId = await service.saveProject(db, owner, {
    title: "Test project",
    description: "A community project",
    repo_url: "https://github.com/crea/project",
    visibility: "public",
  });
  await service.changeMember(db, owner, {
    project_id: projectId,
    username: member.username,
  });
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

test("maker profiles expose private work only to teammates and admins", async () => {
  assert.equal(await q.makerById(member.id, null, db), null);
  assert.equal(await q.makerById(member.id, stranger, db), null);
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
