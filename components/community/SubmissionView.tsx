import Image from "next/image";
import Link from "next/link";
import { makerPath, projectPath } from "@/lib/community/handles";
import { viewer } from "@/lib/community/auth";
import { canIdentifyMaker } from "@/lib/community/policy";
import { credits, media } from "@/lib/community/queries";
import type { Session, Submission, User } from "@/lib/community/types";
import CreationDialog from "./CreationDialog";
import ActionForm from "./ActionForm";
import FormattedText from "./FormattedText";
import FormattingField from "./FormattingField";
import {
  Field,
  Hidden,
  Visibility,
  State,
  ModerationForm,
  type Copy,
} from "./ui";
export async function SubmissionForm({
  projectId,
  submission,
  team,
  sessions,
  c,
  preferredSession,
  currentUser,
}: {
  projectId: string;
  submission?: Submission;
  team: User[];
  sessions: Session[];
  c: Copy;
  preferredSession?: string;
  currentUser: string;
}) {
  const current = await viewer();
  const selected = submission
    ? await credits(submission.id)
    : team.filter((u) => u.id === currentUser);
  const photos = submission ? await media(submission.id) : [];
  const basics = (
    <>
      <Hidden name="project_id" value={projectId} />
      {submission ? (
        <>
          <Hidden name="record_id" value={submission.id} />
          <Hidden name="version" value={submission.version} />
          <Hidden name="session_id" value={submission.session_id} />
        </>
      ) : (
        <Field label={c.session}>
          <select
            name="session_id"
            required
            defaultValue={preferredSession || ""}
          >
            <option value="" disabled>
              {c.choose}
            </option>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                [crea] #{s.number} · {s.date.split("-").reverse().join("/")} · {s.title}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field label={c.title}>
        <input
          name="title"
          required
          maxLength={160}
          defaultValue={submission?.title}
        />
      </Field>
      <FormattingField
        label={c.body}
        name="body"
        required
        maxLength={12000}
        rows={6}
        defaultValue={submission?.body}
      />
    </>
  );
  const details = (
    <>
      <fieldset className="community-credit-box">
        <legend>{c.credits}</legend>
        <p className="community-hint">{c.creditsHint}</p>
        {team.map((u, index) => (
          <label key={u.id} className="community-check">
            <input
              name="credits"
              type="checkbox"
              value={u.id}
              defaultChecked={selected.some((m) => m.id === u.id)}
            />
            {canIdentifyMaker(u, current)
              ? `${u.name} (@${u.username})`
              : `${c.privateMaker} ${index + 1}`}
          </label>
        ))}
      </fieldset>
      {photos.length > 0 && (
        <fieldset>
          <legend>{c.removePhoto}</legend>
          {photos.map((photo) => (
            <label className="community-check" key={photo.id}>
              <input name="remove_images" type="checkbox" value={photo.id} />
              {photo.alt}
            </label>
          ))}
        </fieldset>
      )}
      <Field label={c.photos} hint={c.photoHint}>
        <input
          name="photos"
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
        />
      </Field>
      <Field label={c.photoDescription}>
        <input name="photo_description" maxLength={300} />
      </Field>
    </>
  );
  if (!submission) {
    return (
      <CreationDialog
        key={sessions.map((session) => session.id).join(",")}
        openOnMount={!!preferredSession}
        action="submission"
        basics={basics}
        details={details}
      />
    );
  }
  return (
    <ActionForm key={submission.version} action="submission" label={c.save}>
      {basics}
      <Visibility value={submission.visibility} c={c} />
      {details}
      <p className="community-hint">{c.reviewHint}</p>
    </ActionForm>
  );
}
export default async function SubmissionView({
  submission,
  c,
  canEdit = false,
  isAdmin = false,
  team = [],
  sessions = [],
}: {
  submission: Submission;
  c: Copy;
  canEdit?: boolean;
  isAdmin?: boolean;
  team?: User[];
  sessions?: Session[];
}) {
  const [people, photos, current] = await Promise.all([
    credits(submission.id),
    media(submission.id),
    viewer(),
  ]);
  return (
    <article id={`update-${submission.id}`} className="community-update">
      <div className="community-update-heading">
        <Link href={`/sessions/${submission.session_id}`}>
          {submission.session_title}
        </Link>
        <Link href={projectPath(submission.project_slug ?? submission.project_id)}>
          {submission.project_title}
        </Link>
      </div>
      <div className="community-update-body">
        <h3>{submission.title}</h3>
        {canEdit && <State item={submission} c={c} />}
        <FormattedText text={submission.body} />
        <div className="community-photos">
          {photos.map((photo) => (
            <a
              href={`/api/media/${photo.id}`}
              key={photo.id}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Image
                unoptimized
                width={800}
                height={230}
                src={`/api/media/${photo.id}`}
                alt={photo.alt}
                loading="lazy"
              />
            </a>
          ))}
        </div>
        <p className="font-bold">
          {c.credited}:{" "}
          {people.map((u, i) => (
            <span key={i}>
              {i > 0 ? ", " : ""}
              {canIdentifyMaker(u, current)
                ? <Link href={makerPath(u.username)}>{u.name}</Link>
                : c.privateMaker}
            </span>
          ))}
        </p>
        {canEdit && submission.review_note && (
          <p className="community-alert">{submission.review_note}</p>
        )}
        {canEdit && (
          <details>
            <summary>{c.editUpdate}</summary>
            <SubmissionForm
              projectId={submission.project_id}
              submission={submission}
              team={team}
              sessions={sessions}
              c={c}
              currentUser={submission.author_id}
            />
          </details>
        )}
        {isAdmin && (
          <details>
            <summary>{c.review}</summary>
            <ModerationForm item={submission} table="submissions" c={c} />
          </details>
        )}
      </div>
    </article>
  );
}
