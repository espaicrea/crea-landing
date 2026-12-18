import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { makerByUsername, makerWork } from "@/lib/community/queries";
import { viewer } from "@/lib/community/auth";
import { makerPath, validHandle } from "@/lib/community/handles";
import { communityCopy } from "@/lib/community/locale";
import { ProjectCard } from "@/components/community/ui";
import Avatar from "@/components/community/Avatar";
import ProfileLinks from "@/components/community/ProfileLinks";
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
      <header className="community-hero">
        <div className="maker-heading">
          <Avatar src={user.avatar_id ? `/api/media/${user.avatar_id}` : undefined} name={user.name} size={136} />
          <div className="min-w-0">
            <p className="community-eyebrow break-all">@{user.username}</p>
            <h1>{user.name}</h1>
          </div>
        </div>
        {user.bio && <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{user.bio}</p>}
        <ProfileLinks user={user} c={c} />
      </header>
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
