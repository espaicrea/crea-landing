import { redirect } from "next/navigation";
import { viewer } from "@/lib/community/auth";
import { communityCopy, communityMetadata } from "@/lib/community/locale";
import { Heading } from "@/components/community/ui";

export async function generateMetadata() {
  return communityMetadata("login");
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  if (await viewer()) redirect("/dashboard");
  const c = await communityCopy(),
    { error } = await searchParams;
  return (
    <>
      <Heading eyebrow="[crea]" title={c.loginTitle}>
        <p>{c.loginBody}</p>
      </Heading>
      <section className="community-section community-narrow">
        {error && (
          <p role="alert" className="community-alert">
            {error === "setup"
              ? c.setup
              : error === "suspended"
                ? c.forbidden
                : c.auth}
          </p>
        )}
        <a className="community-button" href="/api/auth/github">
          {c.login}
        </a>
      </section>
    </>
  );
}
