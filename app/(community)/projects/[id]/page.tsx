import Link from "next/link";
import { makerPath, projectPath } from "@/lib/community/handles";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { markdownText } from "@/lib/community/markdown";
import CopyProjectLink from "@/components/community/CopyProjectLink";
import { viewer } from "@/lib/community/auth";
import {
  projectById,
  team,
  sessions,
  submissions,
} from "@/lib/community/queries";
import { communityCopy } from "@/lib/community/locale";
import { canIdentifyMaker, canManageProject, publicProject } from "@/lib/community/policy";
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

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const loadProject = cache(async (key: string) => {
  const user = await viewer();
  const project = await projectById(key, user);
  if (!project) notFound();
  return { project, user, path: projectPath(project.slug) };
});

export async function generateMetadata({ params }: Props) {
  const { project, path } = await loadProject((await params).id);
  const title = `${project.title} | [crea]`;
  if (!publicProject(project)) return { title, robots: { index: false } };
  const description = markdownText(project.description).slice(0, 180);
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      title, description, url: path,
      images: project.banner_id ? [`/api/media/${project.banner_id}`] : [],
    },
  };
}

export default async function ProjectPage({ params, searchParams }: Props) {
  const { id: key } = await params;
  const { project, user, path } = await loadProject(key);
  const query = await searchParams;
  if (key !== project.slug) {
    // Resolve UUIDs and earlier names only after checking access.
    const search = new URLSearchParams();
    for (const [name, value] of Object.entries(query)) {
      if (Array.isArray(value)) value.forEach((v) => search.append(name, v));
      else if (value !== undefined) search.append(name, value);
    }
    redirect(search.size ? `${path}?${search}` : path);
  }
  const { id } = project;
  const [members, events, updates, c] = await Promise.all([
    team(id),
    sessions(),
    submissions(user, { projectId: id }),
    communityCopy(),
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
        {publicProject(project) && <CopyProjectLink path={path} />}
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
        <div className="project-list-heading">
          <h2>{c.updates}</h2>
          {contribute && user && available.length > 0 && (
            <SubmissionForm
              projectId={id}
              team={members}
              sessions={available}
              c={c}
              currentUser={user.id}
              preferredSession={available.find((s) => s.id === query.session)?.id}
            />
          )}
        </div>
        {contribute && !available.length && (
          <p id="new-update" className="community-hint">{c.noOpenSessions}</p>
        )}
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
      </section>
    </>
  );
}
