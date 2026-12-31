import Image from "next/image";
import BannerField from "./BannerField";
import CreationDialog from "./CreationDialog";
import Avatar from "./Avatar";
import FormattedText from "./FormattedText";
import FormattingField from "./FormattingField";
import Link from "next/link";
import { makerPath, projectPath } from "@/lib/community/handles";
import type { ReactNode } from "react";
import type { Project, Session, Submission, User } from "@/lib/community/types";
import type { Key } from "@/lib/community/i18n";
import type { Stats } from "@/lib/community/queries";
import { communityCopy } from "@/lib/community/locale";
import ActionForm from "./ActionForm";
export type Copy = Record<Key, string>;
export function Heading({
  eyebrow,
  title,
  children,
}: {
  eyebrow?: ReactNode;
  title: string;
  children?: ReactNode;
}) {
  return (
    <header className="community-hero">
      {eyebrow && <p className="community-eyebrow">{eyebrow}</p>}
      <h1>{title}</h1>
      {children}
    </header>
  );
}
export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <label className="community-field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function Hidden({
  name,
  value,
}: {
  name: string;
  value: string | number;
}) {
  return <input type="hidden" name={name} value={value} />;
}
export function Visibility({ value, c }: { value?: string; c: Copy }) {
  return (
    <Field label={c.visibility}>
      <select name="visibility" defaultValue={value || "private"}>
        <option value="private">{c.private}</option>
        <option value="public">{c.public}</option>
      </select>
    </Field>
  );
}
export function State({
  item,
  c,
}: {
  item: Pick<Project, "status" | "visibility">;
  c: Copy;
}) {
  return (
    <div className="community-badges">
      <span>{c[item.visibility]}</span>
      {item.visibility === "public" && (
        <span data-status={item.status}>{c[item.status]}</span>
      )}
    </div>
  );
}
export function ProjectBanner({ project }: { project: Project }) {
  if (!project.banner_id) return null;
  return (
    <Image
      unoptimized
      width={1600}
      height={600}
      className="project-banner"
      src={`/api/media/${project.banner_id}`}
      alt={project.banner_alt}
    />
  );
}
export function ProjectCard({
  project,
  c,
  showStatus = false,
  byline = project.featured && <p className="community-eyebrow">{c.featured}</p>,
}: {
  project: Project;
  c: Copy;
  showStatus?: boolean;
  byline?: ReactNode;
}) {
  return (
    <article className="community-card">
      {project.banner_id ? (
        <ProjectBanner project={project} />
      ) : (
        <div className={`community-card-stripe ${project.featured ? "featured" : ""}`} />
      )}
      <div className="community-card-body">
        {byline}
        <h3>
          <Link href={projectPath(project.slug)}>{project.title}</Link>
        </h3>
        <FormattedText text={project.description} className="line-clamp-3" />
        {showStatus && <State item={project} c={c} />}
      </div>
    </article>
  );
}
export function SessionCard({ session, c }: { session: Session; c: Copy }) {
  return (
    <article className="community-card">
      <div className="community-card-body">
        <p className="community-eyebrow">
          [crea] #{session.number} ·{" "}
          {session.date.split("-").reverse().join("/")}
        </p>
        <h3>
          <Link href={`/sessions/${session.id}`}>{session.title}</Link>
        </h3>
        <p className="line-clamp-3">{session.description}</p>
        <span className="community-tag">
          {session.submissions_open ? c.open : c.closed}
        </span>
      </div>
    </article>
  );
}
export function MakerCard({ user }: { user: User }) {
  return (
    <article className="community-card">
      <div className="community-card-body">
        <Link className="flex items-center gap-4" href={makerPath(user.username)}>
          <Avatar src={user.avatar_id ? `/api/media/${user.avatar_id}` : undefined} name={user.name} />
          <div className="min-w-0">
            <h3>{user.name}</h3>
            <p className="font-bold break-all">@{user.username}</p>
          </div>
        </Link>
        <p className="line-clamp-3 whitespace-pre-line">{user.bio}</p>
      </div>
    </article>
  );
}
export function StatsGrid({
  stats,
  c,
  attendance = false,
}: {
  stats: Stats;
  c: Copy;
  attendance?: boolean;
}) {
  const items = [
    [c.projectCount, stats.projects],
    [c.submissionCount, stats.submissions],
    [c.makerCount, stats.makers],
    [c.sessionCount, stats.sessions],
    ...(attendance
      ? [
          [c.visits, stats.attendance_sessions ? stats.attendance : c.unknown],
          [
            c.registrationCount,
            stats.registration_sessions ? stats.registrations : c.unknown,
          ],
        ]
      : []),
  ];
  return (
    <dl className="community-stats">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
export function ProjectForm({
  project,
  users,
  c,
}: {
  project?: Project;
  users?: User[];
  c: Copy;
}) {
  const basics = (
    <>
      {!project && users && (
        <Field label={c.owner}>
          <select name="owner_id" required>
            {users
              .filter((u) => !u.suspended)
              .map((u) => (
                <option value={u.id} key={u.id}>
                  {u.name} (@{u.username})
                </option>
              ))}
          </select>
        </Field>
      )}
      <Field label={c.title}>
        <input
          name="title"
          required
          maxLength={120}
          defaultValue={project?.title}
        />
      </Field>
      <FormattingField
        label={c.shortDescription}
        name="description"
        required
        maxLength={12000}
        rows={5}
        defaultValue={project?.description}
      />
    </>
  );
  const details = (
    <>
      <Field
        label={project ? c.projectSlug : `${c.projectSlug} (${c.optional})`}
        hint={project ? c.projectSlugEditHint : c.projectSlugHint}
      >
        <span className="flex flex-wrap items-center gap-1">
          <span className="text-sm">espaicrea.cat/projects/</span>
          <input
            className="min-w-0 flex-[1_1_10rem]"
            name="slug"
            maxLength={60}
            defaultValue={project?.slug}
            autoCapitalize="none"
            spellCheck={false}
            placeholder="plantify"
          />
        </span>
      </Field>
      <BannerField id={project?.banner_id} alt={project?.banner_alt} />
      <FormattingField
        label={`${c.writeup} (${c.optional})`}
        name="writeup"
        rows={project ? 10 : 6}
        maxLength={50000}
        defaultValue={project?.writeup}
      />
      <Field label={`${c.projectLink} (${c.optional})`}>
        <input
          name="repo_url"
          type="url"
          placeholder="https://example.com/project"
          defaultValue={project?.repo_url}
        />
      </Field>
    </>
  );
  if (!project) {
    return (
      <CreationDialog action="project" basics={basics} details={details} />
    );
  }

  return (
    <ActionForm key={project.version} action="project" label={c.save}>
      <Hidden name="record_id" value={project.id} />
      <Hidden name="version" value={project.version} />
      {basics}
      {details}
      <Visibility value={project.visibility} c={c} />
      <p className="community-hint">{c.reviewHint}</p>
    </ActionForm>
  );
}
export function ModerationForm({
  item,
  table,
  c,
}: {
  item: Project | Submission;
  table: "projects" | "submissions";
  c: Copy;
}) {
  return (
    <ActionForm action="moderate" customSubmit>
      <Hidden name="record_id" value={item.id} />
      <Hidden name="table" value={table} />
      <Hidden name="version" value={item.version} />
      <Field label={c.reviewNote}>
        <textarea
          name="review_note"
          maxLength={1000}
          defaultValue={item.review_note}
          rows={2}
        />
      </Field>
      <div className="community-actions">
        <button name="status" value="approved" className="community-button">
          {c.approve}
        </button>
        <button
          name="status"
          value="rejected"
          className="community-button secondary"
        >
          {c.reject}
        </button>
      </div>
    </ActionForm>
  );
}
export function FeatureForm({
  item,
  table,
  c,
}: {
  item: Pick<Project, "id" | "featured">;
  table: "projects" | "users";
  c: Copy;
}) {
  return (
    <ActionForm
      action="feature"
      label={item.featured ? c.unfeature : c.feature}
    >
      <Hidden name="record_id" value={item.id} />
      <Hidden name="table" value={table} />
      <Hidden name="enabled" value={item.featured ? "no" : "yes"} />
    </ActionForm>
  );
}
export function SessionForm({ session, c }: { session?: Session; c: Copy }) {
  return (
    <ActionForm action="session">
      {session && <Hidden name="record_id" value={session.id} />}
      <div className="community-columns">
        <Field label={c.number}>
          <input
            name="number"
            type="number"
            min={1}
            required
            defaultValue={session?.number}
          />
        </Field>
        <Field label={c.date}>
          <input
            name="date"
            type="date"
            required
            defaultValue={session?.date}
          />
        </Field>
      </div>
      <Field label={c.title}>
        <input
          name="title"
          required
          maxLength={160}
          defaultValue={session?.title}
        />
      </Field>
      <Field label={c.description}>
        <textarea
          name="description"
          maxLength={12000}
          rows={3}
          defaultValue={session?.description}
        />
      </Field>
      <Field label={`${c.luma} (${c.optional})`}>
        <input name="luma_url" type="url" defaultValue={session?.luma_url} />
      </Field>
      <label className="community-check">
        <input
          name="submissions_open"
          type="checkbox"
          value="yes"
          defaultChecked={session?.submissions_open ?? true}
        />
        {c.submissionsOpen}
      </label>
      <div className="community-columns">
        <Field label={c.attendance}>
          <input
            name="attendance"
            type="number"
            min={0}
            max={1000000}
            defaultValue={session?.attendance ?? ""}
          />
        </Field>
        <Field label={c.registrations}>
          <input
            name="registrations"
            type="number"
            min={0}
            max={1000000}
            defaultValue={session?.registrations ?? ""}
          />
        </Field>
      </div>
      <p className="community-hint">{c.attendanceHint}</p>
      <Field label={c.notes}>
        <textarea
          name="notes"
          rows={3}
          maxLength={12000}
          defaultValue={session?.notes}
        />
      </Field>
    </ActionForm>
  );
}
export async function ReportLinks({ sessionId }: { sessionId?: string }) {
  const c = await communityCopy();
  const q = sessionId ? `session=${sessionId}&` : "";
  return (
    <div className="community-actions">
      <a
        className="community-button secondary"
        href={`/api/reports?${q}scope=public`}
      >
        {c.publicReport}
      </a>
      <a className="community-button" href={`/api/reports?${q}scope=internal`}>
        {c.internalReport}
      </a>
    </div>
  );
}
