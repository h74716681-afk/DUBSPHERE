"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { isValidIsoDate } = require("../lib/validation");
const publicFiles = require("../lib/public-files");

const root = path.join(__dirname, "..");
const server = fs.readFileSync(path.join(root, "server.js"), "utf8");

test("release date validation accepts real calendar dates only", () => {
  assert.equal(isValidIsoDate("2026-12-23"), true);
  assert.equal(isValidIsoDate("2024-02-29"), true);
  assert.equal(isValidIsoDate("2025-02-29"), false);
  assert.equal(isValidIsoDate("2026-13-01"), false);
  assert.equal(isValidIsoDate("2026-04-31"), false);
  assert.equal(isValidIsoDate("2026/12/23"), false);
  assert.equal(isValidIsoDate(""), false);
});

test("public asset allowlist excludes backend and repository files", () => {
  for (const asset of ["styles.css", "pages.js", "liquid-glass.js", "robots.txt", "sitemap.xml"]) {
    assert.equal(publicFiles.has(asset), true, asset + " should be public");
  }
  for (const privateFile of ["server.js", "package.json", ".env", ".env.example", "README.md", "db/schema.sql", "tests/liquid-world-smoke.test.js"]) {
    assert.equal(publicFiles.has(privateFile), false, privateFile + " must not be public");
  }
  assert.match(server, /PUBLIC_STATIC_FILES\.has\(relativePath\)/);
  assert.doesNotMatch(server, /app\.use\(express\.static\(path\.join\(__dirname\)\)\)/);
});

test("free episode access is not restricted by an account-wide trial timer", () => {
  const heartbeatStart = server.indexOf('app.post("/api/playback/heartbeat"');
  const heartbeatEnd = server.indexOf('app.post("/api/playback/stop"', heartbeatStart);
  const heartbeat = server.slice(heartbeatStart, heartbeatEnd);
  assert.ok(heartbeatStart >= 0 && heartbeatEnd > heartbeatStart);
  assert.doesNotMatch(heartbeat, /trial_usage/);
  assert.doesNotMatch(heartbeat, /FROM trial_usage|UPDATE trial_usage/);
  assert.match(server, /is_free_episode/);
});

test("episode settings route is registered independently of delete requests", () => {
  const patchRoute = server.indexOf('app.patch("/api/admin/media/episodes/:id/settings"');
  const deleteRoute = server.indexOf('app.delete("/api/admin/media/episodes/:id"');
  assert.ok(patchRoute >= 0 && deleteRoute > patchRoute, "PATCH settings route must be registered before the DELETE route");
});

test("fresh database initialization creates media episodes before altering them", () => {
  const createIndex = server.indexOf("CREATE TABLE IF NOT EXISTS media_episodes");
  const alterIndex = server.indexOf("ALTER TABLE media_episodes ADD COLUMN IF NOT EXISTS");
  assert.ok(createIndex >= 0, "media_episodes must be created at startup");
  assert.ok(alterIndex > createIndex, "episode table must exist before its additive migrations");
});
