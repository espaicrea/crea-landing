import Link from "next/link";
import { viewer } from "@/lib/community/auth";
import { projects } from "@/lib/community/queries";
import { communityCopy, communityMetadata } from "@/lib/community/locale";
import { Heading, ProjectCard, ProjectForm } from "@/components/community/ui";

export async function generateMetadata() {
  return communityMetadata("projects");
}

export default async function ProjectsPage() {
  const [user, c] = await Promise.all([viewer(), communityCopy()]);
  const list = await projects(user);
  return (
    <>
      <Heading eyebrow={c.community} title={c.intro}>
        <p>{c.introBody}</p>
        {user ? (
          <ProjectForm c={c} />
        ) : (
          <Link className="community-button" href="/login">
            {c.newProject}
          </Link>
        )}
      </Heading>
      <section className="community-section">
        <h2>{c.projects}</h2>
        {list.length ? (
          <div className="community-grid">
            {list.map((p) => (
              <ProjectCard project={p} c={c} key={p.id} showStatus={!!user} />
            ))}
          </div>
        ) : (
          <p className="community-empty">{c.noProjects}</p>
        )}
      </section>
    </>
  );
}
