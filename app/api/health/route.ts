import { access, constants, mkdir, readdir } from "node:fs/promises";
import path from "node:path";
import { pool } from "@/lib/community/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const migrations = (
      await readdir(path.join(process.cwd(), "db/migrations"))
    ).filter((name) => name.endsWith(".sql"));
    const { rows } = await pool().query<{ name: string }>(
      "SELECT name FROM schema_migrations WHERE name = ANY($1::text[])",
      [migrations],
    );
    if (!migrations.length || rows.length !== migrations.length)
      return Response.json({ status: "unavailable" }, { status: 503 });

    const uploads =
      process.env.UPLOAD_DIR || path.join(process.cwd(), "data/uploads");
    await mkdir(uploads, { recursive: true });
    await access(uploads, constants.R_OK | constants.W_OK | constants.X_OK);
    return Response.json({ status: "ok" });
  } catch {
    return Response.json({ status: "unavailable" }, { status: 503 });
  }
}
