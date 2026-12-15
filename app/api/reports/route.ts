import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { viewer } from "@/lib/community/auth";
import { pool } from "@/lib/community/db";
import { communityCopy } from "@/lib/community/locale";
import { reportData, renderReport } from "@/lib/community/reports";
import { mediaPath } from "@/lib/community/uploads";
export async function GET(request: Request) {
  const user = await viewer();
  if (user?.role !== "admin") return new Response(null, { status: 403 });
  const url = new URL(request.url),
    sessionId = url.searchParams.get("session"),
    scope = url.searchParams.get("scope");
  if (
    (sessionId && !z.string().uuid().safeParse(sessionId).success) ||
    !["public", "internal"].includes(scope || "")
  )
    return new Response(null, { status: 400 });
  // Snapshot prevents mixed privacy/approval states while an export is assembled.
  const client = await pool().connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const data = await reportData(client, scope === "internal", sessionId);
    if (sessionId && !data.events.length) {
      await client.query("ROLLBACK");
      return new Response(null, { status: 404 });
    }
    const c = await communityCopy(),
      font = await readFile(
        path.join(process.cwd(), "public/fonts/PlusJakartaSans.ttf"),
      );
    const bytes = await renderReport(data, c, font, async (id) =>
      readFile(mediaPath(id)),
    );
    await client.query("COMMIT");
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="crea-${sessionId ? "session" : "statistics"}-${scope}.pdf"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    await client.query("ROLLBACK");
    console.error("Report generation failed");
    return new Response("Report generation failed", { status: 500 });
  } finally {
    client.release();
  }
}
