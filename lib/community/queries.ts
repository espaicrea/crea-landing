import { configured, pool, type Database } from "./db";
import { publicProjectSQL, publicSubmissionSQL } from "./policy";
import type { Media, Project, Session, Submission, User } from "./types";
export async function projects(
  user: User | null,
  mine = false,
  db?: Database,
): Promise<Project[]> {
  if (!db && !configured()) return [];
  const d = db || pool();
  return (
    await d.query<Project>(
      `SELECT p.* FROM projects p WHERE ${mine ? `(p.owner_id=$1 OR EXISTS(SELECT 1 FROM project_members m WHERE m.project_id=p.id AND m.user_id=$1))` : `(${publicProjectSQL()} OR $2 OR p.owner_id=$1 OR EXISTS(SELECT 1 FROM project_members m WHERE m.project_id=p.id AND m.user_id=$1))`} ORDER BY p.featured DESC,p.created_at DESC`,
      mine ? [user?.id ?? null] : [user?.id ?? null, user?.role === "admin"],
    )
  ).rows;
}
export async function projectById(
  projectId: string,
  user: User | null,
  db?: Database,
): Promise<Project | null> {
  if (!db && !configured()) return null;
  return (
    (
      await (db || pool()).query<Project>(
        `SELECT p.* FROM projects p WHERE p.id=$1 AND (${publicProjectSQL()} OR $3 OR p.owner_id=$2 OR EXISTS(SELECT 1 FROM project_members m WHERE m.project_id=p.id AND m.user_id=$2))`,
        [projectId, user?.id ?? null, user?.role === "admin"],
      )
    ).rows[0] ?? null
  );
}
export async function team(
  projectId: string,
  db: Database = pool(),
): Promise<User[]> {
  return (
    await db.query<User>(
      "SELECT u.* FROM users u JOIN project_members m ON m.user_id=u.id WHERE m.project_id=$1 ORDER BY u.name",
      [projectId],
    )
  ).rows;
}
export async function sessions(db?: Database): Promise<Session[]> {
  if (!db && !configured()) return [];
  return (
    await (db || pool()).query<Session>(
      "SELECT s.*,s.date::text AS date FROM sessions s ORDER BY s.date DESC,s.number DESC",
    )
  ).rows;
}
export async function submissions(
  user: User | null,
  filter: { projectId?: string; sessionId?: string } = {},
  db?: Database,
): Promise<Submission[]> {
  if (!db && !configured()) return [];
  return (
    await (db || pool()).query<Submission>(
      `SELECT s.*,p.title AS project_title,e.title AS session_title FROM submissions s JOIN projects p ON p.id=s.project_id JOIN sessions e ON e.id=s.session_id WHERE ($1::uuid IS NULL OR s.project_id=$1) AND ($2::uuid IS NULL OR s.session_id=$2) AND (${publicSubmissionSQL()} OR $4 OR p.owner_id=$3 OR EXISTS(SELECT 1 FROM project_members m WHERE m.project_id=p.id AND m.user_id=$3)) ORDER BY e.date DESC,s.created_at DESC`,
      [
        filter.projectId ?? null,
        filter.sessionId ?? null,
        user?.id ?? null,
        user?.role === "admin",
      ],
    )
  ).rows;
}
export async function credits(
  submissionId: string,
  db: Database = pool(),
): Promise<User[]> {
  return (
    await db.query<User>(
      "SELECT u.* FROM users u JOIN submission_credits c ON c.user_id=u.id WHERE c.submission_id=$1 ORDER BY u.name",
      [submissionId],
    )
  ).rows;
}
export async function media(
  submissionId: string,
  db: Database = pool(),
): Promise<Media[]> {
  return (
    await db.query<Media>(
      "SELECT * FROM media WHERE submission_id=$1 ORDER BY created_at,id",
      [submissionId],
    )
  ).rows;
}
export type Stats = {
  projects: number;
  submissions: number;
  makers: number;
  sessions: number;
  attendance: number;
  attendance_sessions: number;
  registrations: number;
  registration_sessions: number;
};
export async function stats(
  admin = false,
  sessionId: string | null = null,
  db?: Database,
): Promise<Stats> {
  const empty: Stats = {
    projects: 0,
    submissions: 0,
    makers: 0,
    sessions: 0,
    attendance: 0,
    attendance_sessions: 0,
    registrations: 0,
    registration_sessions: 0,
  };
  if (!db && !configured()) return empty;
  const d = db || pool();
  const s = await d.query<{
    projects: string;
    submissions: string;
    makers: string;
  }>(
    `WITH visible AS (SELECT s.* FROM submissions s JOIN projects p ON p.id=s.project_id WHERE ($1::uuid IS NULL OR s.session_id=$1) AND (${admin ? "true" : publicSubmissionSQL()})), visible_projects AS (SELECT p.id FROM projects p WHERE (${admin ? "true" : publicProjectSQL()}) AND ($1::uuid IS NULL OR EXISTS(SELECT 1 FROM visible v WHERE v.project_id=p.id))), makers AS (SELECT c.user_id FROM submission_credits c JOIN visible v ON v.id=c.submission_id UNION SELECT m.user_id FROM project_members m JOIN visible_projects p ON p.id=m.project_id WHERE $1::uuid IS NULL) SELECT (SELECT count(*) FROM visible_projects) AS projects,(SELECT count(*) FROM visible) AS submissions,(SELECT count(*) FROM makers) AS makers`,
    [sessionId],
  );
  const attendance = await d.query(
    `SELECT count(*) AS sessions,coalesce(sum(attendance),0) AS attendance,count(attendance) AS attendance_sessions,coalesce(sum(registrations),0) AS registrations,count(registrations) AS registration_sessions FROM sessions WHERE ($1::uuid IS NULL OR id=$1)`,
    [sessionId],
  );
  for (const [key, value] of Object.entries({
    ...s.rows[0],
    ...attendance.rows[0],
  }))
    empty[key as keyof Stats] = Number(value);
  return empty;
}
export async function publicMakers(db?: Database): Promise<User[]> {
  if (!db && !configured()) return [];
  return (
    await (db || pool()).query<User>(
      `SELECT DISTINCT u.* FROM users u WHERE NOT u.suspended AND (EXISTS(SELECT 1 FROM project_members m JOIN projects p ON p.id=m.project_id WHERE m.user_id=u.id AND ${publicProjectSQL()}) OR EXISTS(SELECT 1 FROM submission_credits c JOIN submissions s ON s.id=c.submission_id JOIN projects p ON p.id=s.project_id WHERE c.user_id=u.id AND ${publicSubmissionSQL()})) ORDER BY u.featured DESC,u.name`,
    )
  ).rows;
}

export async function makerWork(
  makerId: string,
  user: User | null,
  db: Database = pool(),
) {
  const args = [makerId, user?.id ?? null, user?.role === "admin"];
  const own = await db.query<Project>(
    `SELECT p.* FROM projects p JOIN project_members pm ON pm.project_id=p.id AND pm.user_id=$1 WHERE (${publicProjectSQL()} OR $3 OR p.owner_id=$2 OR EXISTS(SELECT 1 FROM project_members m WHERE m.project_id=p.id AND m.user_id=$2)) ORDER BY p.featured DESC,p.created_at DESC`,
    args,
  );
  const work = await db.query<Submission>(
    `SELECT s.*,p.title AS project_title,e.title AS session_title FROM submissions s JOIN submission_credits c ON c.submission_id=s.id AND c.user_id=$1 JOIN projects p ON p.id=s.project_id JOIN sessions e ON e.id=s.session_id WHERE (${publicSubmissionSQL()} OR $3 OR p.owner_id=$2 OR EXISTS(SELECT 1 FROM project_members m WHERE m.project_id=p.id AND m.user_id=$2)) ORDER BY e.date DESC,s.created_at DESC`,
    args,
  );
  return { own: own.rows, work: work.rows };
}
export function makerById(id: string, user: User | null, db?: Database) {
  return findMaker("u.id", id, user, db);
}

export function makerByUsername(
  username: string,
  user: User | null,
  db?: Database,
) {
  return findMaker("h.username", username.toLowerCase(), user, db);
}

async function findMaker(
  column: "u.id" | "h.username",
  value: string,
  user: User | null,
  db?: Database,
): Promise<User | null> {
  if (!db && !configured()) return null;
  return (
    (
      await (db || pool()).query<User>(
        `SELECT u.* FROM users u
         ${column === "h.username" ? "JOIN user_handles h ON h.user_id=u.id" : ""}
         WHERE ${column}=$1 AND (($3 OR u.id=$2) OR (NOT u.suspended AND (EXISTS(SELECT 1 FROM project_members pm JOIN projects p ON p.id=pm.project_id WHERE pm.user_id=u.id AND ${publicProjectSQL()}) OR EXISTS(SELECT 1 FROM submission_credits c JOIN submissions s ON s.id=c.submission_id JOIN projects p ON p.id=s.project_id WHERE c.user_id=u.id AND ${publicSubmissionSQL()}) OR EXISTS(SELECT 1 FROM project_members a JOIN project_members b ON a.project_id=b.project_id WHERE a.user_id=u.id AND b.user_id=$2))))`,
        [value, user?.id ?? null, user?.role === "admin"],
      )
    ).rows[0] ?? null
  );
}
