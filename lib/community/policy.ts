import type { Project, Submission, User } from "./types";
export const publicProjectSQL = (p = "p") =>
  `${p}.visibility='public' AND ${p}.status='approved'`;
export const publicSubmissionSQL = (s = "s", p = "p") =>
  `${publicProjectSQL(p)} AND ${s}.visibility='public' AND ${s}.status='approved'`;
export function publicProject(project: Pick<Project, "visibility" | "status">) {
  return project.visibility === "public" && project.status === "approved";
}
export function publicSubmission(
  project: Pick<Project, "visibility" | "status">,
  submission: Pick<Submission, "visibility" | "status">,
) {
  return (
    publicProject(project) &&
    submission.visibility === "public" &&
    submission.status === "approved"
  );
}
export function canManageProject(user: User, project: Project) {
  return user.role === "admin" || user.id === project.owner_id;
}

// Apply this before rendering names, handles or profile links in team lists and credits.
export function canIdentifyMaker(maker: User, viewer: User | null) {
  if (maker.deleted_at) return false;
  return viewer?.role === "admin" || viewer?.id === maker.id ||
    (maker.profile_visibility === "public" && !maker.suspended);
}

// Both the profile and its photo use the same visibility rules (users alias u).
export const publicMakerSQL = () =>
  "(u.profile_visibility='public' AND NOT u.suspended AND u.deleted_at IS NULL)";

// $2 is the viewer ID and $3 is the admin flag.
export const makerAccessSQL = () =>
  `(u.deleted_at IS NULL AND ($3 OR u.id=$2 OR ${publicMakerSQL()}))`;
