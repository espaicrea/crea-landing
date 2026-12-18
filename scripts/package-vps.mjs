import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";

// Include new source and SQL files before commit. Never archive the whole checkout.
const files = [
  "Dockerfile",
  ".dockerignore",
  ".env.example",
  "compose.yaml",
  "README.md",
  "package.json",
  "bun.lock",
  "next.config.ts",
  "next-env.d.ts",
  "tsconfig.json",
  "postcss.config.mjs",
  "scripts/migrate.mjs",
  "deploy/check.mjs",
  "deploy/vps.sh",
  "deploy/nginx.conf",
];
for (const dir of [
  "app",
  "components",
  "hooks",
  "lib",
  "public",
  "db/migrations",
]) {
  for (const entry of await readdir(dir, {
    recursive: true,
    withFileTypes: true,
  })) {
    const file = path.join(entry.parentPath, entry.name);
    if (
      entry.isDirectory() ||
      file.split(path.sep).some((part) => part.startsWith("."))
    )
      continue;
    if (
      !entry.isFile() ||
      !/\.(tsx?|css|sql|ico|jpe?g|png|svg|webp|ttf|woff2?|txt)$/.test(file)
    )
      throw new Error(`Review unexpected release file: ${file}`);
    files.push(file);
  }
}
await mkdir("dist", { recursive: true });
const name = "crea-vps.tar.gz";
const archive = path.join("dist", name);
execFileSync("tar", ["-czf", archive, ...files.sort()], {
  env: { ...process.env, COPYFILE_DISABLE: "1" },
});
const hash = createHash("sha256")
  .update(await readFile(archive))
  .digest("hex");
await writeFile(archive + ".sha256", `${hash}  ${name}\n`);
console.log(`${archive} (${files.length} files)\nSHA-256 ${hash}`);
