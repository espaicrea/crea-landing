import { readFile } from "node:fs/promises";
import { z } from "zod";
import { viewer } from "@/lib/community/auth";
import { configured, pool } from "@/lib/community/db";
import { makerAccessSQL, publicProjectSQL, publicSubmissionSQL } from "@/lib/community/policy";
import { mediaPath } from "@/lib/community/uploads";
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success || !configured())
    return new Response(null, { status: 404 });
  const user = await viewer();
  const memberAccess = `$3 OR p.owner_id=$2 OR EXISTS (
    SELECT 1 FROM project_members pm WHERE pm.project_id=p.id AND pm.user_id=$2
  )`;
  const result = await pool().query(
    `SELECT u.id FROM users u WHERE u.avatar_id=$1 AND ${makerAccessSQL()}
     UNION ALL
     SELECT p.id FROM projects p
     WHERE p.banner_id=$1 AND (${publicProjectSQL()} OR ${memberAccess})
     UNION ALL
     SELECT m.id FROM media m JOIN submissions s ON s.id=m.submission_id
     JOIN projects p ON p.id=s.project_id
     WHERE m.id=$1 AND (${publicSubmissionSQL()} OR ${memberAccess})`,
    [id, user?.id ?? null, user?.role === "admin"],
  );
  if (!result.rows.length) return new Response(null, { status: 404 });
  try {
    const bytes = await readFile(mediaPath(id));
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "inline",
      },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}
