import { cache } from "react";
import { cookies } from "next/headers";
import { createHash, randomBytes } from "node:crypto";
import { configured, pool } from "./db";
import type { User } from "./types";
export const SESSION_COOKIE = "crea-session";
export const hashToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");
export function appUrl() {
  const url = new URL(process.env.APP_URL || "http://localhost:3000");
  if (process.env.NODE_ENV === "production" && url.protocol !== "https:")
    throw new Error("APP_URL must use HTTPS in production");
  return url.origin;
}
export function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}
export const viewer = cache(async (): Promise<User | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || !configured()) return null;
  const { rows } = await pool().query<User>(
    `SELECT u.* FROM users u JOIN auth_sessions a ON a.user_id=u.id WHERE a.token_hash=$1 AND a.expires_at>now() AND NOT u.suspended`,
    [hashToken(token)],
  );
  return rows[0] ?? null;
});
export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  await pool().query(
    "INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '30 days')",
    [hashToken(token), userId],
  );
  (await cookies()).set(
    SESSION_COOKIE,
    token,
    cookieOptions(60 * 60 * 24 * 30),
  );
  await pool().query("DELETE FROM auth_sessions WHERE expires_at<now()");
}
