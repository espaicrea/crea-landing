import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { makerByUsername, makerWork } from "@/lib/community/queries";
import { viewer } from "@/lib/community/auth";
import { makerPath, validHandle } from "@/lib/community/handles";
import { communityCopy } from "@/lib/community/locale";
import { Heading, ProjectCard } from "@/components/community/ui";
import SubmissionView from "@/components/community/SubmissionView";

type Props = { params: Promise<{ handle: string }> };

const profile = cache(async (segment: string) => {
  // Next can pass the leading @ in a dynamic segment as %40.
  const handle = segment.replace(/^%40/, "@");
  const username = handle.replace(/^@/, "");
  if (!validHandle(username)) notFound();
  const user = await makerByUsername(username, await viewer());
  if (!user) notFound();
  const path = makerPath(user.username);
  if (path !== `/${handle}`) redirect(path);
  return { user, path };
});

export async function generateMetadata({ params }: Props) {
  const { user, path } = await profile((await params).handle);
  const title = `${user.name} (@${user.username}) | [crea]`;
  return {
    title,
    alternates: { canonical: path },
    openGraph: { title, url: path },
  };
}

export default async function MakerPage({ params }: Props) {
  const { user } = await profile((await params).handle);
  const [c, current] = await Promise.all([communityCopy(), viewer()]);
  const { own, work } = await makerWork(user.id, current);
  return (
    <>
      <Heading eyebrow={`@${user.username}`} title={user.name}>
        <p className="whitespace-pre-wrap">{user.bio}</p>
        {user.github_login && (
          <a
            href={`https://github.com/${user.github_login}`}
            className="community-button"
            target="_blank"
            rel="noopener noreferrer"
          >
            GitHub
          </a>
        )}
      </Heading>
      {own.length > 0 && (
        <section className="community-section">
          <h2>{c.makerProjects}</h2>
          <div className="community-grid">
            {own.map((p) => (
              <ProjectCard
                key={p.id}
                project={p}
                c={c}
                showStatus={!!current}
              />
            ))}
          </div>
        </section>
      )}
      {work.length > 0 && (
        <section className="community-section">
          <h2>{c.makerUpdates}</h2>
          {work.map((s) => (
            <SubmissionView key={s.id} submission={s} c={c} />
          ))}
        </section>
      )}
    </>
  );
}
