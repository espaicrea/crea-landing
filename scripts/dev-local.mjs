import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

// This server is only for local development. Keep its database separate from Postgres.
await mkdir("data", { recursive: true, mode: 0o700 });
const port = 55432;
const db = new PGlite("data/community-dev");
const socket = new PGLiteSocketServer({ db, host: "127.0.0.1", port, maxConnections: 10 });
// PGlite has one transaction context. Serialize access through a single pool client.
process.env.CREA_EMBEDDED_DB = "1";
process.env.DATABASE_URL = `postgresql://postgres:postgres@127.0.0.1:${port}/postgres`;
process.env.APP_URL = "http://localhost:3000";
process.env.UPLOAD_DIR = "./data/community-dev-uploads";
try {
  await socket.start();
  await import("./migrate.mjs");
  const child = spawn(process.execPath, [
    "node_modules/next/dist/bin/next", "dev", "--hostname", "localhost", "--port", "3000",
  ], { stdio: "inherit" });
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(signal, () => child.kill(signal));
  }
  const [code] = await once(child, "exit");
  process.exitCode = code ?? 0;
} finally {
  await socket.stop();
  await db.close();
}
