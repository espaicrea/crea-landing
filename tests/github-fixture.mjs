// Loaded only by the isolated HTTP test server. Keep OAuth requests off the network.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const request = new Request(input, init);
  const url = new URL(request.url);
  if (url.hostname === "github.com") {
    assert.equal(url.pathname, "/login/oauth/access_token");
    const body = await request.json();
    assert.equal(body.client_id, "fixture-client");
    assert.equal(body.client_secret, "fixture-secret");
    assert.equal(body.redirect_uri, "https://crea.example/api/auth/callback");
    // The test uses the challenge as the fake code so we can verify PKCE.
    assert.equal(createHash("sha256").update(body.code_verifier).digest("base64url"), body.code);
    return Response.json({ access_token: "fixture-access-token" });
  }
  if (url.hostname === "api.github.com") {
    assert.equal(url.pathname, "/user");
    assert.equal(request.headers.get("authorization"), "Bearer fixture-access-token");
    return Response.json({ id: 123456, login: "FixtureMaker", name: "Test Maker" });
  }
  return originalFetch(input, init);
};
