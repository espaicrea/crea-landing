import Link from "next/link";
import { redirect } from "next/navigation";
import { viewer } from "@/lib/community/auth";
import { makerPath } from "@/lib/community/handles";
import { projects } from "@/lib/community/queries";
import { communityCopy, communityMetadata } from "@/lib/community/locale";
import {
  Heading,
  ProjectCard,
  ProjectForm,
  Field,
} from "@/components/community/ui";
import ActionForm from "@/components/community/ActionForm";
import AccountSettings from "./AccountSettings";

export async function generateMetadata() {
  return communityMetadata("dashboard");
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; updated?: string }>;
}) {
  const user = await viewer();
  if (!user) redirect("/login");
  const [list, c] = await Promise.all([projects(user, true), communityCopy()]);
  return (
    <>
      <Heading
        eyebrow={
          <Link
            className="underline underline-offset-4 hover:text-mondrian-blue"
            href={makerPath(user.username)}
          >
            {`@${user.username}`}
          </Link>
        }
        title={c.dashboard}
      >
        <a className="community-button secondary" href="#account">
          {c.accountSettings}
        </a>
      </Heading>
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
        </section>
      </div>
      <AccountSettings user={user} c={c} params={await searchParams} />
    </>
  );
}
