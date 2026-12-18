import { redirect } from "next/navigation";
import Link from "next/link";
import { Github } from "lucide-react";
import { viewer } from "@/lib/community/auth";
import { configured } from "@/lib/community/db";
import { communityCopy, communityMetadata } from "@/lib/community/locale";
import { Heading } from "@/components/community/ui";
import LocalForm from "./LocalForm";

export async function generateMetadata() {
  return communityMetadata("login");
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; mode?: string }>;
}) {
  if (await viewer()) redirect("/dashboard");
  const c = await communityCopy();
  const { error, mode } = await searchParams;
  const register = mode === "register";
  const github = Boolean(
    process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET,
  );
  return (
    <div className="community-split community-login">
      <Heading eyebrow="[crea]" title={c.loginTitle}>
        <p>{c.loginBody}</p>
      </Heading>
      <section className="community-section">
        <h2>{register ? c.createAccount : c.login}</h2>
        {!configured() ? (
          <p role="alert" className="community-alert">
            {c.unavailable}
          </p>
        ) : (
          <>
            <p className="mb-6">
              {register ? c.haveAccount : c.noAccount}{" "}
              <Link
                className="inline-block font-extrabold underline underline-offset-4 hover:text-mondrian-blue"
                href={register ? "/login" : "/login?mode=register"}
              >
                {register ? c.login : c.createAccount}
              </Link>
            </p>
            {error && (
              <p role="alert" className="community-alert">
                {error === "setup"
                  ? c.setup
                  : error === "disconnected"
                    ? c.githubDisconnected
                    : error === "suspended"
                      ? c.forbidden
                      : c.auth}
              </p>
            )}
            {github && (
              <>
                {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- OAuth requires full browser navigation to the redirect endpoint. */}
                <a
                  className="community-button secondary"
                  href="/api/auth/github"
                >
                  <Github size={20} aria-hidden="true" />
                  {c.githubLogin}
                </a>
                <div className="flex items-center gap-4 my-4 font-bold">
                  <hr className="flex-1 border-black" />
                  {c.or}
                  <hr className="flex-1 border-black" />
                </div>
              </>
            )}
            {!register && <h3 className="mb-4">{c.creaAccount}</h3>}
            <LocalForm
              key={register ? "register" : "login"}
              register={register}
            />
          </>
        )}
      </section>
    </div>
  );
}
