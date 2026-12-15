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
