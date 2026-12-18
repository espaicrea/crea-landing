import Link from "next/link";
import { makerPath } from "@/lib/community/handles";
import { notFound } from "next/navigation";
import { z } from "zod";
import { viewer } from "@/lib/community/auth";
import {
  projectById,
  team,
  sessions,
  submissions,
} from "@/lib/community/queries";
import { communityCopy, communityMetadata } from "@/lib/community/locale";
import { canIdentifyMaker, canManageProject } from "@/lib/community/policy";
import {
  Heading,
  State,
  ProjectForm,
  ProjectBanner,
  Field,
  Hidden,
  ModerationForm,
  FeatureForm,
} from "@/components/community/ui";
import ActionForm from "@/components/community/ActionForm";
import FormattedText from "@/components/community/FormattedText";
import SubmissionView, {
  SubmissionForm,
} from "@/components/community/SubmissionView";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return communityMetadata("projects", (await params).id);
}

export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ session?: string }>;
}) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const [user, c] = await Promise.all([viewer(), communityCopy()]);
  const project = await projectById(id, user);
  if (!project) notFound();
  const [members, events, updates, query] = await Promise.all([
    team(id),
    sessions(),
    submissions(user, { projectId: id }),
    searchParams,
  ]);
  const manage = !!user && canManageProject(user, project),
    contribute = manage || members.some((m) => m.id === user?.id);
  const available = events.filter(
    (s) => s.submissions_open && !updates.some((u) => u.session_id === s.id),
  );
  return (
    <>
      <Heading eyebrow={c.projects} title={project.title}>
        {contribute && <State item={project} c={c} />}
      </Heading>
      <ProjectBanner project={project} />
      <div className="community-split">
        <section className="community-section">
          <FormattedText text={project.description} />
          {project.repo_url && (
            <a
              href={project.repo_url}
              target="_blank"
              rel="noopener noreferrer"
              className="community-button secondary mt-6"
            >
              {c.projectLink}
            </a>
          )}
          {contribute && project.review_note && (
            <p className="community-alert">{project.review_note}</p>
          )}
          {manage && (
            <details>
              <summary>{c.editProject}</summary>
              <ProjectForm project={project} c={c} />
            </details>
          )}
          {user?.role === "admin" && (
            <details>
              <summary>{c.review}</summary>
              <ModerationForm item={project} table="projects" c={c} />
              {project.status === "approved" &&
                project.visibility === "public" && (
                  <FeatureForm item={project} table="projects" c={c} />
                )}
            </details>
          )}
        </section>
        <section className="community-section">
          <h2>{c.team}</h2>
          <div className="community-team">
            {members.map((m, index) => {
              const role = m.id === project.owner_id ? ` · ${c.owner}` : "";
              return canIdentifyMaker(m, user) ? (
                <Link href={makerPath(m.username)} key={m.id}>
                  {m.name}{role}
                </Link>
              ) : (
                <span key={index}>{c.privateMaker} {index + 1}{role}</span>
              );
            })}
          </div>
          {manage && (
            <details>
              <summary>{c.manage}</summary>
              <p className="community-hint mb-4">{c.memberHint}</p>
              <ActionForm action="member" customSubmit>
                <Hidden name="project_id" value={project.id} />
                <Field label={c.username}>
                  <input name="username" required maxLength={39} />
                </Field>
                <div className="community-actions">
                  <button className="community-button" name="remove" value="no">
                    {c.addMember}
                  </button>
                  <button
                    className="community-button secondary"
                    name="remove"
                    value="yes"
                  >
                    {c.removeMember}
                  </button>
                </div>
              </ActionForm>
            </details>
          )}
        </section>
      </div>
      {project.writeup && (
        <section className="community-section">
          <h2>{c.writeup}</h2>
          <FormattedText className="project-writeup" text={project.writeup} />
        </section>
      )}
      <section className="community-section">
        <h2>{c.updates}</h2>
        {updates.length ? (
          updates.map((s) => (
            <SubmissionView
              key={s.id}
              submission={s}
              c={c}
              canEdit={contribute}
              isAdmin={user?.role === "admin"}
              team={members}
              sessions={events}
            />
          ))
        ) : (
          <p className="community-empty">{c.noUpdates}</p>
        )}
        {contribute && user && (
          <details id="new-update" open={!!query.session}>
            <summary>{c.newUpdate}</summary>
            {available.length ? (
              <SubmissionForm
                projectId={id}
                team={members}
                sessions={available}
                c={c}
                currentUser={user.id}
                preferredSession={
                  available.some((s) => s.id === query.session)
                    ? query.session
                    : undefined
                }
              />
            ) : (
              <p>{c.noOpenSessions}</p>
            )}
          </details>
        )}
      </section>
    </>
  );
}
