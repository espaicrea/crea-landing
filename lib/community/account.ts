import { createHash } from "node:crypto";
import type { Database } from "./db";
import { validNewUsername } from "./handles";
import {
  allowAttempt,
  hashPassword,
  matchesPassword,
  validPassword,
} from "./local-auth";

const recent = "a.github_verified_at > now() - interval '10 minutes'";

export async function accountStatus(
  db: Database,
  userId: string,
  session: string,
) {
  const { rows } = await db.query<{ local: boolean; verified: boolean }>(
    `SELECT c.user_id IS NOT NULL AS local, coalesce(${recent}, false) AS verified
     FROM auth_sessions a LEFT JOIN local_credentials c ON c.user_id=a.user_id
     WHERE a.user_id=$1 AND a.token_hash=$2 AND a.expires_at>now()`,
    [userId, session],
  );
  return rows[0];
}

// Run in a transaction. Password changes and disconnects require a new session.
export async function updateAccount(
  db: Database,
  userId: string,
  session: string,
  form: FormData,
) {
  const action = form.get("action");
  if (action !== "rename" && action !== "password" && action !== "disconnect")
    return "invalid";
  const {
    rows: [user],
  } = await db.query<{ username: string; github_id: string | null }>(
    "SELECT username, github_id FROM users WHERE id=$1 AND NOT suspended FOR UPDATE",
    [userId],
  );
  if (!user) return "forbidden";
  const status = await accountStatus(db, userId, session);
  if (!status) return "forbidden";
  if (
    action === "disconnect" &&
    (!user.github_id || !status.local || form.get("confirm") !== "yes")
  )
    return "forbidden";

  if (status.local) {
    const current = form.get("currentPassword");
    if (!validPassword(current)) return "wrongPassword";
    const bucket = "account:" + userId;
    if (!(await allowAttempt(db, bucket, 10))) return "tooManyAttempts";
    const {
      rows: [credential],
    } = await db.query<{ password_hash: string }>(
      "SELECT password_hash FROM local_credentials WHERE user_id=$1",
      [userId],
    );
    if (!(await matchesPassword(current, credential.password_hash)))
      return "wrongPassword";
    await db.query("DELETE FROM local_auth_attempts WHERE bucket=$1", [bucket]);
  } else if (!user.github_id || !status.verified) {
    return "verifyRequired";
  }

  if (action === "rename") {
    const raw = form.get("username");
    const username = typeof raw === "string" ? raw.trim().toLowerCase() : "";
    if (username === user.username) return "sameUsername";
    if (!validNewUsername(username)) return "usernameHint";
    await db.query("UPDATE users SET username=$1 WHERE id=$2", [
      username,
      userId,
    ]);
  } else if (action === "password") {
    const password = form.get("password");
    if (!validPassword(password)) return "passwordHint";
    if (form.get("confirmPassword") !== password) return "passwordMismatch";
    await db.query(
      `INSERT INTO local_credentials(user_id,password_hash) VALUES($1,$2)
       ON CONFLICT (user_id) DO UPDATE SET password_hash=excluded.password_hash`,
      [userId, await hashPassword(password)],
    );
  } else {
    await db.query("INSERT INTO disconnected_github_ids(id_hash) VALUES($1)", [
      createHash("sha256").update(user.github_id!).digest("hex"),
    ]);
    await db.query(
      "UPDATE users SET github_id=NULL, github_login=NULL WHERE id=$1",
      [userId],
    );
  }
  await db.query(
    "INSERT INTO audit_log(actor_id,action,target_id) VALUES($1,$2,$1)",
    [userId, action],
  );
  if (action !== "rename") {
    await db.query("DELETE FROM auth_sessions WHERE user_id=$1", [userId]);
  }
  return null;
}
