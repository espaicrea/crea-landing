import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cp, mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { parseEnv } from "node:util";

function check(env: Record<string, string | undefined>) {
  const services = {
    app: { environment: env },
    migrate: { environment: { DATABASE_URL: env.DATABASE_URL } },
    db: {
      environment: {
        POSTGRES_PASSWORD: env.POSTGRES_PASSWORD,
        POSTGRES_DB: "crea",
        POSTGRES_USER: "crea",
      },
    },
  };
  return spawnSync(process.execPath, ["deploy/check.mjs"], {
    input: JSON.stringify({ services }),
    encoding: "utf8",
  });
}

test("VPS initialization creates a private, valid environment only once", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "crea-init-"));
  try {
    await cp("deploy/vps.sh", path.join(dir, "deploy/vps.sh"));
    const init = () =>
      spawnSync("bash", ["deploy/vps.sh", "init", "https://crea.example"], {
        cwd: dir,
      });
    const file = path.join(dir, ".env");
    assert.equal(init().status, 0);
    const original = await readFile(file, "utf8");
    assert.equal((await stat(file)).mode & 0o777, 0o600);
    const env = parseEnv(original);
    assert.match(env.POSTGRES_PASSWORD ?? "", /^[a-f0-9]{64}$/);
    assert.equal(check(env).status, 0);
    assert.notEqual(init().status, 0);
    assert.equal(await readFile(file, "utf8"), original);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("VPS check catches configuration errors without printing secrets", () => {
  const env = {
    APP_URL: "https://crea.example",
    DATABASE_URL: "postgresql://crea:fixture-password@db:5432/crea",
    POSTGRES_PASSWORD: "fixture-password",
    GITHUB_CLIENT_ID: "fixture-client",
    GITHUB_CLIENT_SECRET: "fixture-secret",
    ADMIN_GITHUB_IDS: "123, 456",
  };
  assert.equal(check(env).status, 0);
  for (const invalid of [
    { APP_URL: "http://localhost:3000" },
    { APP_URL: "https://crea.example/path" },
    { POSTGRES_PASSWORD: "wrong" },
    { DATABASE_URL: "postgresql://crea:fixture-password@localhost:5432/crea" },
    { GITHUB_CLIENT_ID: "" },
    { GITHUB_CLIENT_SECRET: "" },
    { ADMIN_GITHUB_IDS: "username" },
  ]) {
    const result = check({ ...env, ...invalid });
    assert.equal(result.status, 1);
    assert.doesNotMatch(result.stdout + result.stderr, /fixture-/);
  }
});
