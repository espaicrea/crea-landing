import Link from "next/link";
import { makerPath, projectPath } from "@/lib/community/handles";
import { redirect } from "next/navigation";
import { viewer } from "@/lib/community/auth";
import { pool } from "@/lib/community/db";
import {
  projects,
  submissions,
  sessions,
  stats,
} from "@/lib/community/queries";
import type { User } from "@/lib/community/types";
import { communityCopy, communityMetadata } from "@/lib/community/locale";
import {
  Heading,
  StatsGrid,
  ProjectForm,
  ProjectBanner,
  SessionForm,
  ModerationForm,
  FeatureForm,
  State,
  ReportLinks,
  Field,
  Hidden,
} from "@/components/community/ui";
import SubmissionView from "@/components/community/SubmissionView";
import ActionForm from "@/components/community/ActionForm";
import FormattedText from "@/components/community/FormattedText";

export async function generateMetadata() {
  return communityMetadata("admin");
}

export default async function AdminPage() {
  const user = await viewer();
  if (!user) redirect("/login");
  if (user.role !== "admin") redirect("/dashboard");
  const [c, allProjects, updates, events, counts, userResult] =
    await Promise.all([
      communityCopy(),
      projects(user),
      submissions(user),
      sessions(),
      stats(true),
      pool().query<User>("SELECT * FROM users WHERE deleted_at IS NULL ORDER BY created_at DESC"),
    ]);
  const people = userResult.rows,
    pendingProjects = allProjects.filter(
      (p) => p.status === "pending" && p.visibility === "public",
    ),
    pendingUpdates = updates.filter(
      (s) => s.status === "pending" && s.visibility === "public",
    );
  return (
    <>
      <Heading eyebrow="[crea]" title={c.admin}>
        <p>{c.internalScope}</p>
      </Heading>
      <section className="community-section">
        <h2>{c.overallReport}</h2>
        <StatsGrid stats={counts} c={c} attendance />
        <p className="community-hint">{c.attendanceHint}</p>
        <p>
          {c.attendanceCoverage}: {counts.attendance_sessions} /{" "}
          {counts.sessions} · {c.registrationCoverage}:{" "}
          {counts.registration_sessions} / {counts.sessions}
        </p>
        <p className="community-hint mb-4">{c.reportHint}</p>
        <ReportLinks />
      </section>
      <section className="community-section">
        <h2>
          {c.moderation} ({pendingProjects.length + pendingUpdates.length})
        </h2>
        {!pendingProjects.length && !pendingUpdates.length && (
          <p>{c.nothingReview}</p>
        )}
        {pendingProjects.map((p) => (
          <details key={p.id}>
            <summary>
              {c.projects}: {p.title}
            </summary>
            <ProjectBanner project={p} />
            <FormattedText text={p.description} />
            {p.writeup && <FormattedText className="project-writeup mt-4" text={p.writeup} />}
            {p.repo_url && (
              <a className="underline" href={p.repo_url}>
                {p.repo_url}
              </a>
            )}
            <p>
              <Link className="underline font-bold" href={projectPath(p.slug)}>
                {c.manage}
              </Link>
            </p>
            <State item={p} c={c} />
            <ModerationForm item={p} table="projects" c={c} />
          </details>
        ))}
        {pendingUpdates.map((s) => (
          <details key={s.id}>
            <summary>
              {s.project_title}: {s.title}
            </summary>
            <SubmissionView submission={s} c={c} isAdmin />
          </details>
        ))}
      </section>
      <section className="community-section">
        <h2>{c.sessions}</h2>
        <details>
          <summary>{c.newSession}</summary>
          <SessionForm c={c} />
        </details>
        {events.map((s) => (
          <details key={s.id}>
            <summary>
              #{s.number} · {s.title} · {s.date} ·{" "}
              {s.submissions_open ? c.open : c.closed}
            </summary>
            <Link
              href={`/sessions/${s.id}`}
              className="community-button secondary mb-6"
            >
              {c.viewSession}
            </Link>
            <SessionForm session={s} c={c} />
            <div className="mt-6">
              <ReportLinks sessionId={s.id} />
            </div>
          </details>
        ))}
      </section>
      <section className="community-section">
        <div className="project-list-heading">
          <h2>{c.allProjects}</h2>
          <ProjectForm users={people} c={c} />
        </div>
        {allProjects.map((p) => (
          <details key={p.id}>
            <summary>
              {p.title} · {c[p.visibility]} · {c[p.status]}
            </summary>
            <Link
              className="community-button secondary"
              href={projectPath(p.slug)}
            >
              {c.manage}
            </Link>
            <ModerationForm item={p} table="projects" c={c} />
            {p.status === "approved" && p.visibility === "public" && (
              <FeatureForm item={p} table="projects" c={c} />
            )}
          </details>
        ))}
      </section>
      <section className="community-section">
        <h2>{c.allUpdates}</h2>
        {updates.map((s) => (
          <details key={s.id}>
            <summary>
              {s.project_title} · {s.session_title} · {s.title} ·{" "}
              {c[s.visibility]} · {c[s.status]}
            </summary>
            <SubmissionView submission={s} c={c} isAdmin />
            <Link
              href={`${projectPath(s.project_slug ?? s.project_id)}#update-${s.id}`}
              className="community-button secondary"
            >
              {c.editUpdate}
            </Link>
          </details>
        ))}
      </section>
      <section className="community-section">
        <h2>
          {c.users} ({people.length})
        </h2>
        <p>{c.accountHint}</p>
        {people.map((u) => (
          <details key={u.id}>
            <summary>
              {u.name} (@{u.username}) · {c[u.role]} ·{" "}
              {u.suspended ? c.banned : c.active}
            </summary>
            <Link
              className="community-button secondary mb-4"
              href={makerPath(u.username)}
            >
              {c.profile}
            </Link>
            <FeatureForm item={u} table="users" c={c} />
            {u.id !== user.id && (
              <div className="mt-6">
                <ActionForm action="user">
                  <Hidden name="record_id" value={u.id} />
                  <Field label={c.role}>
                    <select name="role" defaultValue={u.role}>
                      <option value="maker">{c.maker}</option>
                      <option value="admin">{c.admin}</option>
                    </select>
                  </Field>
                  <label className="community-check">
                    <input name="suspended" type="checkbox" value="yes" defaultChecked={u.suspended} />
                    {c.suspended}
                  </label>
                </ActionForm>
                <details>
                  <summary>{c.deleteUser}</summary>
                  <ActionForm action="delete_user" label={c.deleteUser}>
                    <Hidden name="record_id" value={u.id} />
                    <p>{c.deleteUserHint}</p>
                    <Field label={c.confirmDeleteUser} hint={u.username}>
                      <input name="confirm_username" required autoComplete="off" maxLength={39} />
                    </Field>
                  </ActionForm>
                </details>
              </div>
            )}
          </details>
        ))}
      </section>
    </>
  );
}
