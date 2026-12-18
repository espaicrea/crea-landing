import { test } from "node:test";
import assert from "node:assert/strict";
import { profileUrl } from "../lib/community/social";

test("social profiles accept handles and pasted links and strip tracking parameters", () => {
  assert.equal(
    profileUrl("website", "example.org/my-work"),
    "https://example.org/my-work",
  );
  assert.equal(
    profileUrl("website", "http://example.org/"),
    "http://example.org/",
  );
  assert.equal(
    profileUrl("instagram", "https://www.instagram.com/my.name/?igsh=abc"),
    "https://instagram.com/my.name",
  );
  assert.equal(
    profileUrl("github", "@my-account"),
    "https://github.com/my-account",
  );
  assert.equal(
    profileUrl("linkedin", "es.linkedin.com/in/my-profile/"),
    "https://www.linkedin.com/in/my-profile",
  );
  assert.equal(
    profileUrl("twitter", "https://twitter.com/test_123"),
    "https://x.com/test_123",
  );
  assert.equal(
    profileUrl("bluesky", "bsky.app/profile/maker.example.org"),
    "https://bsky.app/profile/maker.example.org",
  );
  assert.equal(
    profileUrl("discord", "123456789012345678"),
    "https://discord.com/users/123456789012345678",
  );
  assert.equal(
    profileUrl("discord", "discord.com/invite/abc-123"),
    "https://discord.gg/abc-123",
  );
});

test("social profiles reject unsafe URLs, misleading domains and invalid paths", () => {
  for (const value of [
    "javascript:alert(1)",
    "data:text/html,test",
    "ftp://example.com",
    "https://fake@example.com",
    "not a website",
  ]) {
    assert.equal(profileUrl("website", value), null);
  }
  for (const value of [
    "https://github.com.fake.org/user",
    "https://example.org/github.com/user",
    "https://github.com/user/repo",
    "https://fake.org@github.com/user",
    "https://github.com/a%2Fb",
  ]) {
    assert.equal(profileUrl("github", value), null);
  }
  assert.equal(profileUrl("discord", "https://discord.com/login"), null);
  assert.equal(profileUrl("twitter", "https://x.com/user/status/123"), null);
  assert.equal(profileUrl("linkedin", "https://www.linkedin.com/feed/"), null);
});
