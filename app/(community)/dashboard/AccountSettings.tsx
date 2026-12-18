import { cookies } from "next/headers";
import { accountStatus } from "@/lib/community/account";
import { SESSION_COOKIE, hashToken } from "@/lib/community/auth";
import { pool } from "@/lib/community/db";
import type { User } from "@/lib/community/types";
import ActionForm from "@/components/community/ActionForm";
import { Field, type Copy } from "@/components/community/ui";
import UsernameField from "./UsernameField";

export default async function AccountSettings({
  user,
  c,
  params,
}: {
  user: User;
  c: Copy;
  params: { error?: string; updated?: string };
}) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const status = await accountStatus(pool(), user.id, hashToken(token));
  if (!status) return null;
  const { local, verified } = status;
  const canVerify = Boolean(
    process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET,
  );
  const currentPassword = local && (
    <Field label={c.currentPassword}>
      <input
        name="currentPassword"
        type="password"
        autoComplete="current-password"
        required
        maxLength={128}
      />
    </Field>
  );
  return (
    <section id="account" className="community-section scroll-mt-32">
      <h2>{c.accountSettings}</h2>
      {params.error === "verify" && (
        <p role="alert" className="community-alert">
          {c.verifyFailed}
        </p>
      )}
      {params.updated && (
        <p role="status" className="font-bold mb-4">
          {params.updated === "rename"
            ? c.usernameChanged
            : params.updated === "password"
              ? c.passwordChanged
              : params.updated === "disconnect"
                ? c.githubDisconnected
                : null}
        </p>
      )}
      <p className="mb-6 font-bold break-all">
        {local ? c.localEnabled : c.githubOnly}
        {user.github_login && <> · GitHub @{user.github_login}</>}
      </p>
      {!local && !verified ? (
        <div>
          <p className="mb-4">{canVerify ? c.verifyRequired : c.setup}</p>
          {canVerify && (
            // eslint-disable-next-line @next/next/no-html-link-for-pages -- OAuth requires full browser navigation.
            <a className="community-button" href="/api/auth/github">
              {c.verifyGithub}
            </a>
          )}
        </div>
      ) : (
        <div className="community-columns">
          <div className="min-w-0 pr-2">
            <h3 className="mb-3">{c.changeUsername}</h3>
            <p className="community-hint mb-4">{c.renameHint}</p>
            <ActionForm action="rename" label={c.changeUsername}>
              <UsernameField key={user.username} username={user.username} />
              {currentPassword}
            </ActionForm>
          </div>
          <div className="min-w-0">
            <h3 className="mb-3">{local ? c.changePassword : c.setPassword}</h3>
            <p className="community-hint mb-4">
              {local ? c.passwordChangeHint : c.addPasswordHint}
            </p>
            <ActionForm
              action="password"
              label={local ? c.changePassword : c.setPassword}
            >
              <input
                type="hidden"
                name="username"
                value={user.username}
                autoComplete="username"
              />
              {currentPassword}
              <Field label={c.newPassword} hint={c.passwordHint}>
                <input
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={15}
                  maxLength={128}
                />
              </Field>
              <Field label={c.confirmPassword}>
                <input
                  name="confirmPassword"
                  type="password"
                  autoComplete="new-password"
                  required
                  maxLength={128}
                />
              </Field>
            </ActionForm>
          </div>
        </div>
      )}
      {local && user.github_id && (
        <details className="mt-8">
          <summary>{c.disconnectGithub}</summary>
          <ActionForm action="disconnect" label={c.disconnectGithub}>
            <p>{c.disconnectHint}</p>
            <input
              type="hidden"
              name="username"
              value={user.username}
              autoComplete="username"
            />
            {currentPassword}
            <label className="community-check">
              <input type="checkbox" name="confirm" value="yes" required />
              {c.confirmDisconnect}
            </label>
          </ActionForm>
        </details>
      )}
    </section>
  );
}
