import { notFound } from "next/navigation";
import { z } from "zod";
import { makerById, makerWork } from "@/lib/community/queries";
import { viewer } from "@/lib/community/auth";
import { communityCopy, communityMetadata } from "@/lib/community/locale";
import { Heading, ProjectCard } from "@/components/community/ui";
import SubmissionView from "@/components/community/SubmissionView";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return communityMetadata("makers", (await params).id);
}

export default async function MakerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const [c, current] = await Promise.all([communityCopy(), viewer()]);
  const user = await makerById(id, current);
  if (!user) notFound();
  const { own, work } = await makerWork(id, current);
  return (
    <>
      <Heading eyebrow={`@${user.username}`} title={user.name}>
        <p className="whitespace-pre-wrap">{user.bio}</p>
        <a
          href={`https://github.com/${user.username}`}
          className="community-button"
          target="_blank"
          rel="noopener noreferrer"
        >
          GitHub
        </a>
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
