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
import ProfileVisibility from "@/components/community/ProfileVisibility";
import AccountSettings from "./AccountSettings";
import { AvatarField, SocialFields } from "./ProfileFields";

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
        <div className="project-list-heading">
          <h2>{c.projects}</h2>
          <ProjectForm c={c} />
        </div>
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
      <section className="community-section" id="profile">
        <h2>{c.profile}</h2>
        <ActionForm action="profile">
          <div className="profile-columns">
            <div className="grid min-w-0 content-start gap-5">
              <AvatarField
                key={`avatar-${user.avatar_id}`}
                id={user.avatar_id}
                name={user.name}
              />
              <ProfileVisibility initial={user.profile_visibility} />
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
            </div>
            <SocialFields
              key={`links-${user.github_login}`}
              links={user.social_links}
              githubLogin={user.github_login}
            />
          </div>
        </ActionForm>
      </section>
      <AccountSettings user={user} c={c} params={await searchParams} />
    </>
  );
}
