import { readdir, readFile } from "node:fs/promises";
import type { PGlite } from "@electric-sql/pglite";

export async function applyMigrations(db: PGlite) {
  const dir = new URL("../db/migrations/", import.meta.url);
  for (const file of (await readdir(dir)).filter((name) => name.endsWith(".sql")).sort()) {
    await db.exec(await readFile(new URL(file, dir), "utf8"));
  }
}
