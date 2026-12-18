import { randomBytes, createHash } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { appUrl, cookieOptions, viewer } from "@/lib/community/auth";
export async function GET() {
  const base = appUrl();
  if (
    !process.env.GITHUB_CLIENT_ID ||
    !process.env.GITHUB_CLIENT_SECRET ||
    !process.env.DATABASE_URL
  )
    return NextResponse.redirect(new URL("/login?error=setup", base));
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const jar = await cookies();
  const user = await viewer();
  // Bind an in-session verification to the original community account.
  jar.set(
    "crea-oauth-state",
    user ? `${state}.${user.id}` : state,
    cookieOptions(600),
  );
  jar.set("crea-oauth-verifier", verifier, cookieOptions(600));
  const url = new URL("https://github.com/login/oauth/authorize");
  url.search = new URLSearchParams({
    client_id: process.env.GITHUB_CLIENT_ID,
    redirect_uri: `${base}/api/auth/callback`,
    scope: "read:user",
    state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  }).toString();
  return NextResponse.redirect(url);
}
