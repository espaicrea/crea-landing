import { redirect } from "next/navigation";
import { viewer } from "@/lib/community/auth";
import { projects } from "@/lib/community/queries";
import { communityCopy, communityMetadata } from "@/lib/community/locale";
import {
  Heading,
  ProjectCard,
  ProjectForm,
  Field,
} from "@/components/community/ui";
import ActionForm from "@/components/community/ActionForm";

export async function generateMetadata() {
  return communityMetadata("dashboard");
}

export default async function DashboardPage() {
  const user = await viewer();
  if (!user) redirect("/login");
  const [list, c] = await Promise.all([projects(user, true), communityCopy()]);
  return (
    <>
      <Heading eyebrow={`@${user.username}`} title={c.dashboard} />
      <section className="community-section">
        <h2>{c.projects}</h2>
        {list.length ? (
          <div className="community-grid">
            {list.map((p) => (
              <ProjectCard key={p.id} project={p} c={c} showStatus />
            ))}
          </div>
        ) : (
          <p>{c.noProjects}</p>
        )}
      </section>
      <div className="community-split">
        <section className="community-section" id="new-project">
          <h2>{c.newProject}</h2>
          <ProjectForm c={c} />
        </section>
        <section className="community-section">
          <h2>{c.profile}</h2>
          <ActionForm action="profile">
            <Field label={c.name}>
              <input
                name="name"
                required
                maxLength={100}
                defaultValue={user.name}
              />
            </Field>
            <Field label={c.bio}>
              <textarea
                name="bio"
                maxLength={2000}
                rows={4}
                defaultValue={user.bio}
              />
            </Field>
          </ActionForm>
          <div className="mt-8">
            <ActionForm action="logout" label={c.logout} />
          </div>
        </section>
      </div>
    </>
  );
}
