import {
  createHash,
  randomBytes,
  randomUUID,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { isIP } from "node:net";
import type { Database } from "./db";
import { validHandle, validNewUsername } from "./handles";

const scheme = "scrypt-32768-8-3";
function deriveKey(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(
      password,
      salt,
      32,
      { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 ** 2 },
      (error, key) => (error ? reject(error) : resolve(key)),
    );
  });
}

export function validPassword(password: unknown): password is string {
  return (
    typeof password === "string" &&
    password.length <= 128 &&
    Array.from(password).length >= 15
  );
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await deriveKey(password, salt);
  return [scheme, salt.toString("hex"), key.toString("hex")].join("$");
}

export async function matchesPassword(password: string, hash?: string) {
  // Do the same expensive work for unknown usernames and GitHub-only accounts.
  const [version, salt, digest] = hash?.split("$") ?? [];
  const key = await deriveKey(
    password,
    salt ? Buffer.from(salt, "hex") : randomBytes(16),
  );
  const expected = digest ? Buffer.from(digest, "hex") : Buffer.alloc(32);
  return (
    expected.length === key.length &&
    timingSafeEqual(key, expected) &&
    version === scheme
  );
}

export async function allowAttempt(
  db: Database,
  bucket: string,
  limit: number,
) {
  const { rows } = await db.query(
    `INSERT INTO local_auth_attempts AS a (bucket, attempts, expires_at)
     VALUES ($1, 1, now() + interval '10 minutes')
     ON CONFLICT (bucket) DO UPDATE SET
       attempts = CASE WHEN a.expires_at <= now() THEN 1 ELSE a.attempts + 1 END,
       expires_at = CASE WHEN a.expires_at <= now() THEN excluded.expires_at ELSE a.expires_at END
     WHERE a.attempts < $2 OR a.expires_at <= now()
     RETURNING 1`,
    [bucket, limit],
  );
  return rows.length > 0;
}

type LocalResult =
  | { userId: string }
  | {
      error:
        | "invalid"
        | "usernameHint"
        | "passwordHint"
        | "passwordMismatch"
        | "usernameTaken"
        | "invalidCredentials"
        | "tooManyAttempts";
    };

export async function authenticateLocal(
  db: Database,
  form: FormData,
  ip?: string | null,
): Promise<LocalResult> {
  const mode = form.get("mode");
  const raw = form.get("username");
  const password = form.get("password");
  if (
    (mode !== "register" && mode !== "login") ||
    typeof raw !== "string" ||
    typeof password !== "string"
  )
    return { error: "invalid" };
  const username = raw.trim().toLowerCase();
  if (
    mode === "register" ? !validNewUsername(username) : !validHandle(username)
  )
    return {
      error: mode === "register" ? "usernameHint" : "invalidCredentials",
    };
  if (!validPassword(password))
    return {
      error: mode === "register" ? "passwordHint" : "invalidCredentials",
    };
  if (mode === "register" && password !== form.get("confirmPassword"))
    return { error: "passwordMismatch" };

  if (ip && isIP(ip)) {
    const source = createHash("sha256").update(ip).digest("hex");
    if (!(await allowAttempt(db, "ip:" + source, 60)))
      return { error: "tooManyAttempts" };
  }
  await db.query("DELETE FROM local_auth_attempts WHERE expires_at <= now()");
  const bucket = mode + ":" + username;
  if (!(await allowAttempt(db, bucket, 10)))
    return { error: "tooManyAttempts" };

  if (mode === "register") {
    const { rows } = await db.query<{ user_id: string }>(
      `WITH account AS (
         INSERT INTO users (id, username, name) VALUES ($1, $2, $2)
         ON CONFLICT (username) DO NOTHING RETURNING id
       )
       INSERT INTO local_credentials (user_id, password_hash)
       SELECT id, $3 FROM account RETURNING user_id`,
      [randomUUID(), username, await hashPassword(password)],
    );
    return rows[0] ? { userId: rows[0].user_id } : { error: "usernameTaken" };
  }

  const {
    rows: [user],
  } = await db.query<{ id: string; password_hash: string }>(
    `SELECT u.id, c.password_hash FROM users u JOIN local_credentials c ON c.user_id = u.id
     WHERE u.username = $1 AND NOT u.suspended FOR SHARE OF u, c`,
    [username],
  );
  if (!(await matchesPassword(password, user?.password_hash)) || !user)
    return { error: "invalidCredentials" };
  await db.query("DELETE FROM local_auth_attempts WHERE bucket = $1", [bucket]);
  return { userId: user.id };
}
