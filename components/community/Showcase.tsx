import Link from "next/link";
import { projects, publicMakers, stats } from "@/lib/community/queries";
import { communityCopy } from "@/lib/community/locale";
import { ProjectCard, MakerCard, StatsGrid } from "./ui";
export default async function Showcase() {
  const [list, people, counts, c] = await Promise.all([
    projects(null),
    publicMakers(),
    stats(),
    communityCopy(),
  ]);
  if (!list.length) return null;
  const featured = list.filter((p) => p.featured).slice(0, 6),
    makers = people.filter((u) => u.featured).slice(0, 6);
  return (
    <section id="projects" className="community-section bg-mondrian-white">
      <h2>{c.impact}</h2>
      <StatsGrid stats={counts} c={c} />
      <p className="community-hint mb-8">{c.statsHint}</p>
      {featured.length > 0 && (
        <>
          <h2>{c.featuredProjects}</h2>
          <div className="community-grid mb-8">
            {featured.map((p) => (
              <ProjectCard key={p.id} project={p} c={c} />
            ))}
          </div>
        </>
      )}
      {makers.length > 0 && (
        <>
          <h2>{c.featuredMakers}</h2>
          <div className="community-grid mb-8">
            {makers.map((u) => (
              <MakerCard key={u.id} user={u} />
            ))}
          </div>
        </>
      )}
      <Link href="/projects" className="community-button">
        {c.archive}
      </Link>
    </section>
  );
}
