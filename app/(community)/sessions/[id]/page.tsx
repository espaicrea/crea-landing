import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { viewer } from "@/lib/community/auth";
import {
  sessions,
  submissions,
  stats,
  projects,
} from "@/lib/community/queries";
import { communityCopy, communityMetadata } from "@/lib/community/locale";
import { Heading, StatsGrid, ReportLinks } from "@/components/community/ui";
import SubmissionView from "@/components/community/SubmissionView";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return communityMetadata("sessions", (await params).id);
}

export default async function SessionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const [events, user, c] = await Promise.all([
    sessions(),
    viewer(),
    communityCopy(),
  ]);
  const session = events.find((s) => s.id === id);
  if (!session) notFound();
  const [updates, counts, mine] = await Promise.all([
    submissions(user, { sessionId: id }),
    stats(false, id),
    user ? projects(user, true) : Promise.resolve([]),
  ]);
  const publicUpdates = await submissions(null, { sessionId: id });
  return (
    <>
      <Heading
        eyebrow={`[crea] #${session.number} · ${session.date.split("-").reverse().join("/")}`}
        title={session.title}
      >
        <p>{session.description}</p>
        {session.luma_url && (
          <a
            href={session.luma_url}
            target="_blank"
            rel="noopener noreferrer"
            className="community-button"
          >
            {c.register}
          </a>
        )}
      </Heading>
      <section className="community-section">
        <span className="community-tag">
          {session.submissions_open ? c.open : c.closed}
        </span>
        <p className="mt-4">
          {session.submissions_open ? c.openHint : c.closedHint}
        </p>
        <StatsGrid stats={counts} c={c} />
        <p className="community-hint">{c.statsHint}</p>
        <div className="community-columns mt-6">
          <p>
            <strong>{c.attendance}:</strong> {session.attendance ?? c.unknown}
          </p>
          <p>
            <strong>{c.registrations}:</strong>{" "}
            {session.registrations ?? c.unknown}
          </p>
        </div>
        {session.submissions_open && (
          <details>
            <summary>{c.newUpdate}</summary>
            {!user ? (
              <Link href="/login" className="community-button">
                {c.login}
              </Link>
            ) : mine.length ? (
              <div className="community-actions">
                {mine.map((p) => (
                  <Link
                    className="community-button secondary"
                    key={p.id}
                    href={`/projects/${p.id}?session=${session.id}#new-update`}
                  >
                    {p.title}
                  </Link>
                ))}
              </div>
            ) : (
              <>
                <p>{c.projectRequired}</p>
                <Link
                  href="/dashboard#new-project"
                  className="community-button"
                >
                  {c.newProject}
                </Link>
              </>
            )}
          </details>
        )}
      </section>
      <section className="community-section">
        <h2>{c.summary}</h2>
        <p>
          {c.projectCount}: {counts.projects} · {c.submissionCount}:{" "}
          {counts.submissions} · {c.makerCount}: {counts.makers}
        </p>
        {publicUpdates.length > 0 && (
          <ul className="mt-4 list-disc pl-6">
            {publicUpdates.map((s) => (
              <li key={s.id}>
                <Link
                  className="font-bold underline"
                  href={`/projects/${s.project_id}#update-${s.id}`}
                >
                  {s.project_title}: {s.title}
                </Link>
              </li>
            ))}
          </ul>
        )}
        {user?.role === "admin" && (
          <div className="mt-6">
            <ReportLinks sessionId={id} />
          </div>
        )}
      </section>
      <section className="community-section">
        <h2>{c.updates}</h2>
        {updates.length ? (
          updates.map((s) => <SubmissionView key={s.id} submission={s} c={c} />)
        ) : (
          <p className="community-empty">{c.noUpdates}</p>
        )}
      </section>
    </>
  );
}
