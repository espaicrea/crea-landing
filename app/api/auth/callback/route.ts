import { randomUUID, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { appUrl, createSession } from "@/lib/community/auth";
import { pool } from "@/lib/community/db";
import type { User } from "@/lib/community/types";
export async function GET(request: Request) {
  const base = appUrl();
  const url = new URL(request.url),
    jar = await cookies();
  const expected = jar.get("crea-oauth-state")?.value,
    verifier = jar.get("crea-oauth-verifier")?.value;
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
    return NextResponse.redirect(new URL("/login?error=auth", base));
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
    const admin = (process.env.ADMIN_GITHUB_IDS || "")
      .split(",")
      .map((s) => s.trim())
      .includes(String(profile.id));
    const { rows } = await pool().query<User>(
      `INSERT INTO users(id,github_id,username,name,role) VALUES($1,$2,$3,$4,$5) ON CONFLICT(github_id) DO UPDATE SET username=excluded.username RETURNING *`,
      [
        randomUUID(),
        String(profile.id),
        profile.login.toLowerCase(),
        (profile.name || profile.login).slice(0, 100),
        admin ? "admin" : "maker",
      ],
    );
    if (rows[0].suspended)
      return NextResponse.redirect(new URL("/login?error=suspended", base));
    await createSession(rows[0].id);
    return NextResponse.redirect(new URL("/dashboard", base));
  } catch {
    console.error("GitHub sign-in failed");
    return NextResponse.redirect(new URL("/login?error=auth", base));
  }
}
