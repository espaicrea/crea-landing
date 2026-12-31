import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import type { Database } from "./db";
import { DomainError, type Project, type Submission, type User } from "./types";
import { validProjectSlug } from "./handles";
import { canManageProject } from "./policy";
import { networks, profileUrl } from "./social";
const uuid = z.string().uuid();
const text = (max: number, min = 1) => z.string().trim().min(min).max(max);
const visibility = z.enum(["public", "private"]);
const projectLink = z.union([
  z.literal(""),
  z.url({ protocol: /^https?$/ }),
]);
const luma = z.union([
  z.literal(""),
  z
    .string()
    .url()
    .refine((s) => {
      const u = new URL(s);
      return (
        u.protocol === "https:" && ["lu.ma", "luma.com"].includes(u.hostname)
      );
    }),
]);
const projectSchema = z.object({
  title: text(120),
  description: text(12000),
  writeup: text(50000, 0).optional(),
  banner_alt: text(300, 0).optional(),
  repo_url: projectLink,
  visibility,
});
const submissionSchema = z.object({
  title: text(160),
  body: text(12000),
  visibility,
});
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const d = new Date(`${v}T12:00:00Z`);
    return !isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === v;
  });
const sessionSchema = z.object({
  number: z.coerce.number().int().positive(),
  title: text(160),
  date,
  description: text(12000, 0),
  luma_url: luma,
  attendance: z.number().int().min(0).max(1000000).nullable(),
  registrations: z.number().int().min(0).max(1000000).nullable(),
  notes: text(12000, 0),
  submissions_open: z.boolean(),
});
export function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new DomainError("invalid");
  return result.data;
}
export function id(value: unknown) {
  return parse(uuid, value);
}
export async function audit(
  db: Database,
  user: User,
  action: string,
  target: string,
) {
  await db.query(
    "INSERT INTO audit_log(actor_id,action,target_id) VALUES($1,$2,$3)",
    [user.id, action, target],
  );
}
export async function projectAccess(
  db: Database,
  user: User,
  projectId: string,
  manage = false,
): Promise<Project> {
  const { rows } = await db.query<Project>(
    "SELECT * FROM projects WHERE id=$1 FOR UPDATE",
    [id(projectId)],
  );
  const project = rows[0];
  if (!project) throw new DomainError("forbidden");
  if (canManageProject(user, project)) return project;
  if (
    !manage &&
    (
      await db.query(
        "SELECT 1 FROM project_members WHERE project_id=$1 AND user_id=$2",
        [project.id, user.id],
      )
    ).rows.length
  )
    return project;
  throw new DomainError("forbidden");
}
export function requireAdmin(user: User) {
  if (user.role !== "admin") throw new DomainError("forbidden");
}
export async function saveProject(
  db: Database,
  user: User,
  data: Record<string, unknown>,
  uploadedBannerId?: string,
) {
  const values = parse(projectSchema, data);
  const slug = String(data.slug ?? "").trim().toLowerCase();
  if (slug && !validProjectSlug(slug)) throw new DomainError("invalidProjectSlug");
  let projectSlug: string;
  const removedImages: string[] = [];
  const projectId = data.id ? id(data.id) : randomUUID();
  if (data.id) {
    const project = await projectAccess(db, user, projectId, true);
    if (project.version !== Number(data.version))
      throw new DomainError("conflict");
    const bannerId = uploadedBannerId ?? (data.remove_banner === "yes" ? null : project.banner_id);
    if (project.banner_id && bannerId !== project.banner_id) removedImages.push(project.banner_id);
    const updated = await db.query<{ slug: string }>(
      `UPDATE projects SET slug=$9,title=$2,description=$3,repo_url=$4,visibility=$5,writeup=$6,banner_id=$7,banner_alt=$8,status='pending',featured=false,review_note='',version=version+1,updated_at=now() WHERE id=$1 RETURNING slug`,
      [
        projectId,
        values.title,
        values.description,
        values.repo_url,
        values.visibility,
        values.writeup ?? project.writeup,
        bannerId,
        bannerId ? (values.banner_alt ?? project.banner_alt) : "",
        slug || project.slug,
      ],
    );
    projectSlug = updated.rows[0].slug;
  } else {
    const ownerId =
      user.role === "admin" && data.owner_id ? id(data.owner_id) : user.id;
    if (
      !(
        await db.query("SELECT 1 FROM users WHERE id=$1 AND NOT suspended", [
          ownerId,
        ])
      ).rows.length
    )
      throw new DomainError("memberMissing");
    const created = await db.query<{ slug: string }>(
      `INSERT INTO projects(id,owner_id,title,description,repo_url,visibility,writeup,banner_id,banner_alt,status,slug) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'pending',$10) RETURNING slug`,
      [
        projectId,
        ownerId,
        values.title,
        values.description,
        values.repo_url,
        values.visibility,
        values.writeup ?? "",
        uploadedBannerId ?? null,
        uploadedBannerId ? (values.banner_alt ?? "") : "",
        slug || null,
      ],
    );
    projectSlug = created.rows[0].slug;
    await db.query(
      "INSERT INTO project_members(project_id,user_id) VALUES($1,$2)",
      [projectId, ownerId],
    );
  }
  await audit(db, user, "save_project", projectId);
  return { projectId, projectSlug, removedImages };
}
export async function changeMember(
  db: Database,
  user: User,
  data: Record<string, unknown>,
) {
  const project = await projectAccess(db, user, id(data.project_id), true);
  const username = parse(text(39), data.username)
    .toLowerCase()
    .replace(/^@/, "");
  const member = (
    await db.query<User>(
      "SELECT * FROM users WHERE username=$1 AND NOT suspended",
      [username],
    )
  ).rows[0];
  if (!member) throw new DomainError("memberMissing");
  if (data.remove === "yes") {
    if (member.id === project.owner_id) throw new DomainError("forbidden");
    await db.query(
      "DELETE FROM project_members WHERE project_id=$1 AND user_id=$2",
      [project.id, member.id],
    );
  } else
    await db.query(
      "INSERT INTO project_members(project_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING",
      [project.id, member.id],
    );
  await db.query(
    "UPDATE projects SET status='pending',featured=false,review_note='',version=version+1,updated_at=now() WHERE id=$1",
    [project.id],
  );
  await audit(db, user, "change_team", project.id);
}
export async function saveSubmission(
  db: Database,
  user: User,
  data: Record<string, unknown>,
  images: { id: string; alt: string }[] = [],
) {
  const values = parse(submissionSchema, data);
  const project = await projectAccess(db, user, id(data.project_id));
  const submissionId = data.id ? id(data.id) : randomUUID();
  const sessionId = id(data.session_id);
  // Lock session too so closing it and creating an update cannot race.
  const session = (
    await db.query<{ submissions_open: boolean }>(
      "SELECT submissions_open FROM sessions WHERE id=$1 FOR UPDATE",
      [sessionId],
    )
  ).rows[0];
  if (!session) throw new DomainError("invalid");
  if (!data.id && !session.submissions_open) throw new DomainError("closed");
  if (data.id) {
    const old = (
      await db.query<Submission>(
        "SELECT * FROM submissions WHERE id=$1 FOR UPDATE",
        [submissionId],
      )
    ).rows[0];
    if (!old || old.project_id !== project.id || old.session_id !== sessionId)
      throw new DomainError("forbidden");
    if (old.version !== Number(data.version)) throw new DomainError("conflict");
    await db.query(
      "UPDATE submissions SET title=$2,body=$3,visibility=$4,status='pending',review_note='',version=version+1,updated_at=now() WHERE id=$1",
      [submissionId, values.title, values.body, values.visibility],
    );
  } else {
    if (
      (
        await db.query(
          "SELECT 1 FROM submissions WHERE project_id=$1 AND session_id=$2",
          [project.id, sessionId],
        )
      ).rows.length
    )
      throw new DomainError("duplicate");
    await db.query(
      "INSERT INTO submissions(id,project_id,session_id,author_id,title,body,visibility,status) VALUES($1,$2,$3,$4,$5,$6,$7,'pending')",
      [
        submissionId,
        project.id,
        sessionId,
        user.id,
        values.title,
        values.body,
        values.visibility,
      ],
    );
  }
  const rawCredits = Array.isArray(data.credits) ? data.credits : [];
  const credits = [...new Set(rawCredits.map(id))];
  if (!credits.length) throw new DomainError("invalid");
  for (const credit of credits) {
    if (
      !(
        await db.query(
          "SELECT 1 FROM project_members WHERE project_id=$1 AND user_id=$2",
          [project.id, credit],
        )
      ).rows.length
    )
      throw new DomainError("memberMissing");
  }
  await db.query("DELETE FROM submission_credits WHERE submission_id=$1", [
    submissionId,
  ]);
  for (const credit of credits)
    await db.query(
      "INSERT INTO submission_credits(submission_id,user_id) VALUES($1,$2)",
      [submissionId, credit],
    );
  const remove = Array.isArray(data.remove_images)
    ? data.remove_images.map(id)
    : [];
  const removedImages: string[] = [];
  for (const mediaId of remove) {
    const removed = await db.query<{ id: string }>(
      "DELETE FROM media WHERE id=$1 AND submission_id=$2 RETURNING id",
      [mediaId, submissionId],
    );
    removedImages.push(...removed.rows.map((image) => image.id));
  }
  const existing = (
    await db.query("SELECT id FROM media WHERE submission_id=$1", [
      submissionId,
    ])
  ).rows.length;
  if (existing + images.length > 6) throw new DomainError("tooManyImages");
  for (const image of images)
    await db.query("INSERT INTO media(id,submission_id,alt) VALUES($1,$2,$3)", [
      image.id,
      submissionId,
      image.alt,
    ]);
  await audit(db, user, "save_submission", submissionId);
  return { projectId: project.id, projectSlug: project.slug, removedImages };
}
export async function saveSession(
  db: Database,
  user: User,
  data: Record<string, unknown>,
) {
  requireAdmin(user);
  const values = parse(sessionSchema, data),
    sessionId = data.id ? id(data.id) : randomUUID();
  const args = [
    sessionId,
    values.number,
    values.title,
    values.date,
    values.description,
    values.luma_url,
    values.submissions_open,
    values.attendance,
    values.registrations,
    values.notes,
  ];
  if (data.id)
    await db.query(
      "UPDATE sessions SET number=$2,title=$3,date=$4,description=$5,luma_url=$6,submissions_open=$7,attendance=$8,registrations=$9,notes=$10 WHERE id=$1",
      args,
    );
  else
    await db.query(
      "INSERT INTO sessions(id,number,title,date,description,luma_url,submissions_open,attendance,registrations,notes) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
      args,
    );
  await audit(db, user, "save_session", sessionId);
  return sessionId;
}
export async function moderate(
  db: Database,
  user: User,
  data: Record<string, unknown>,
) {
  requireAdmin(user);
  const table = parse(z.enum(["projects", "submissions"]), data.table);
  const target = id(data.id),
    status = parse(z.enum(["approved", "rejected"]), data.status);
  const note = parse(text(1000, 0), data.review_note ?? "");
  const result = await db.query(
    `UPDATE ${table} SET status=$2,review_note=$3,version=version+1,updated_at=now() ${table === "projects" ? ",featured=false" : ""} WHERE id=$1 AND version=$4 RETURNING id`,
    [target, status, note, Number(data.version)],
  );
  if (!result.rows.length) throw new DomainError("conflict");
  await audit(db, user, `moderate_${table}_${status}`, target);
}
export async function feature(
  db: Database,
  user: User,
  data: Record<string, unknown>,
) {
  requireAdmin(user);
  const table = parse(z.enum(["projects", "users"]), data.table),
    target = id(data.id);
  const enabled = data.enabled === "yes";
  const row = (
    await db.query(`SELECT * FROM ${table} WHERE id=$1 FOR UPDATE`, [target])
  ).rows[0];
  if (!row) throw new DomainError("invalid");
  if (
    table === "projects" &&
    enabled &&
    (row.visibility !== "public" || row.status !== "approved")
  )
    throw new DomainError("invalid");
  await db.query(`UPDATE ${table} SET featured=$2 WHERE id=$1`, [
    target,
    enabled,
  ]);
  await audit(db, user, `feature_${table}`, target);
}
export async function manageUser(
  db: Database,
  user: User,
  data: Record<string, unknown>,
) {
  requireAdmin(user);
  const target = id(data.id);
  // Prevent self lockout. Bootstrap admins are only assigned at first registration.
  if (target === user.id) throw new DomainError("forbidden");
  const role = parse(z.enum(["maker", "admin"]), data.role),
    suspended = data.suspended === "yes";
  const updated = await db.query(
    "UPDATE users SET role=$2,suspended=$3 WHERE id=$1 AND deleted_at IS NULL RETURNING id",
    [target, role, suspended],
  );
  if (!updated.rows.length) throw new DomainError("invalid");
  if (suspended)
    await db.query("DELETE FROM auth_sessions WHERE user_id=$1", [target]);
  await audit(db, user, suspended ? "ban_user" : "manage_user", target);
}

export async function deleteUser(
  db: Database,
  user: User,
  data: Record<string, unknown>,
) {
  requireAdmin(user);
  const target = id(data.id);
  if (target === user.id) throw new DomainError("forbidden");
  const { rows: [account] } = await db.query<User>(
    "SELECT * FROM users WHERE id=$1 AND deleted_at IS NULL FOR UPDATE",
    [target],
  );
  if (!account || data.confirm_username !== account.username)
    throw new DomainError("confirmDeleteUser");

  if (account.github_id) {
    const hash = createHash("sha256").update(account.github_id).digest("hex");
    await db.query(
      "INSERT INTO disconnected_github_ids(id_hash) VALUES($1) ON CONFLICT DO NOTHING",
      [hash],
    );
  }
  await db.query("DELETE FROM auth_sessions WHERE user_id=$1", [target]);
  await db.query("DELETE FROM local_credentials WHERE user_id=$1", [target]);
  // Keep the database ID so projects, credits and audit entries retain their references.
  await db.query(
    `UPDATE users SET deleted_at=now(), suspended=true, role='maker', featured=false,
       github_id=NULL, github_login=NULL, username=$2, name='Deleted account', bio='',
       avatar_id=NULL, social_links='{}', profile_visibility='private' WHERE id=$1`,
    [target, `deleted:${target}`],
  );
  await db.query("DELETE FROM user_handles WHERE user_id=$1", [target]);
  await audit(db, user, "delete_user", target);
  return account.avatar_id ? [account.avatar_id] : [];
}
export async function saveProfile(
  db: Database,
  user: User,
  data: Record<string, unknown>,
  newAvatar?: string,
) {
  const values = parse(z.object({
    name: text(100),
    bio: text(2000, 0),
    profile_visibility: visibility.optional(),
  }), data);
  const links = { ...user.social_links };
  for (const network of networks) {
    if (network === "github" && user.github_id) {
      delete links.github;
      continue;
    }
    const value = data[network];
    if (value === undefined) continue;
    if (typeof value !== "string") throw new DomainError("invalidSocial");
    if (!value.trim()) {
      delete links[network];
      continue;
    }
    const url = profileUrl(network, value);
    if (!url) throw new DomainError("invalidSocial");
    links[network] = url;
  }
  const avatar = newAvatar ?? (data.remove_avatar === "yes" ? null : user.avatar_id);
  await db.query(
    `UPDATE users SET name=$2,bio=$3,avatar_id=$4,social_links=$5,
       profile_visibility=coalesce($6,profile_visibility) WHERE id=$1`,
    [user.id, values.name, values.bio, avatar, JSON.stringify(links), values.profile_visibility],
  );
  return user.avatar_id && user.avatar_id !== avatar ? [user.avatar_id] : [];
}
