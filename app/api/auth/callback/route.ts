import { randomUUID, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  appUrl,
  hashToken,
  issueSession,
  setSessionCookie,
  viewer,
  SESSION_COOKIE,
} from "@/lib/community/auth";
import { usernameConflict } from "@/lib/community/handles";
import { transaction } from "@/lib/community/db";
import type { User } from "@/lib/community/types";
class Disconnected extends Error {}

export async function GET(request: Request) {
  const base = appUrl();
  const url = new URL(request.url),
    jar = await cookies();
  const [expected, verifyUser] = (
    jar.get("crea-oauth-state")?.value ?? ""
  ).split(".");
  const verifier = jar.get("crea-oauth-verifier")?.value;
  const failure = new URL(
    verifyUser ? "/dashboard?error=verify#account" : "/login?error=auth",
    base,
  );
  jar.delete("crea-oauth-state");
  jar.delete("crea-oauth-verifier");
  const state = url.searchParams.get("state") || "",
    code = url.searchParams.get("code");
  if (
    !expected ||
    !verifier ||
    !code ||
    !/^[A-Za-z0-9_-]{43}$/.test(state) ||
    !/^[A-Za-z0-9_-]{43}$/.test(expected) ||
    !timingSafeEqual(Buffer.from(state), Buffer.from(expected))
  )
    return NextResponse.redirect(failure);
  try {
    const response = await fetch(
      "https://github.com/login/oauth/access_token",
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          client_id: process.env.GITHUB_CLIENT_ID,
          client_secret: process.env.GITHUB_CLIENT_SECRET,
          code,
          code_verifier: verifier,
          redirect_uri: `${base}/api/auth/callback`,
        }),
        signal: AbortSignal.timeout(15000),
      },
    );
    const token = await response.json();
    if (!response.ok || !token.access_token)
      throw new Error("OAuth exchange failed");
    const profileResponse = await fetch("https://api.github.com/user", {
      headers: {
        Authorization: `Bearer ${token.access_token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      signal: AbortSignal.timeout(15000),
      cache: "no-store",
    });
    const profile = await profileResponse.json();
    if (
      !profileResponse.ok ||
      !Number.isSafeInteger(profile.id) ||
      !/^[a-z\d-]{1,39}$/i.test(profile.login)
    )
      throw new Error("Invalid GitHub profile");
    if (verifyUser) {
      const current = await viewer();
      if (
        current?.id !== verifyUser ||
        current.github_id !== String(profile.id)
      )
        return NextResponse.redirect(failure);
    }
    const admin = (process.env.ADMIN_GITHUB_IDS || "")
      .split(",")
      .map((s) => s.trim())
      .includes(String(profile.id));
    const login = profile.login.toLowerCase();
    const githubId = String(profile.id);
    const saveAccount = (username: string) =>
      transaction(async (db) => {
        const disconnected = async () =>
          (
            await db.query(
              "SELECT 1 FROM disconnected_github_ids WHERE id_hash=$1",
              [hashToken(githubId)],
            )
          ).rows.length > 0;
        if (await disconnected()) throw new Disconnected();
        // Only the provider login follows GitHub renames. The community handle
        // belongs to the user and may already have been customized.
        const {
          rows: [user],
        } = await db.query<User>(
          `INSERT INTO users(id,github_id,github_login,username,name,role) VALUES($1,$2,$3,$4,$5,$6)
         ON CONFLICT(github_id) DO UPDATE SET github_login=excluded.github_login
         RETURNING *`,
          [
            randomUUID(),
            githubId,
            login,
            username,
            (profile.name || profile.login).slice(0, 100),
            admin ? "admin" : "maker",
          ],
        );
        // Check after taking the identity lock so a concurrent disconnect cannot
        // recreate an account or mint a new session. Throw to roll back the insert.
        if (await disconnected()) throw new Disconnected();
        if (user.suspended) return null;
        if (verifyUser) {
          const previous = jar.get(SESSION_COOKIE)?.value;
          const { rows } = await db.query(
            "DELETE FROM auth_sessions WHERE token_hash=$1 AND user_id=$2 AND expires_at>now() RETURNING user_id",
            [hashToken(previous ?? ""), user.id],
          );
          if (!rows.length || user.id !== verifyUser)
            throw new Error("Session changed");
        }
        return issueSession(db, user.id, true);
      });
    const session = await saveAccount(login).catch((error) => {
      if (!usernameConflict(error)) throw error;
      const suffix = "." + githubId;
      return saveAccount(login.slice(0, 39 - suffix.length) + suffix);
    });
    if (!session)
      return NextResponse.redirect(new URL("/login?error=suspended", base));
    await setSessionCookie(session);
    return NextResponse.redirect(
      new URL(verifyUser ? "/dashboard#account" : "/dashboard", base),
    );
  } catch (error) {
    if (error instanceof Disconnected)
      return NextResponse.redirect(new URL("/login?error=disconnected", base));
    console.error("GitHub sign-in failed");
    return NextResponse.redirect(failure);
  }
}
