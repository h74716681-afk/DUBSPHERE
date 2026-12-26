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
  for (const asset of ["styles.css", "pages.js", "liquid-glass.js", "robots.txt", "sitemap.xml", "og-image.svg"]) {
    assert.equal(publicFiles.has(asset), true, asset + " should be public");
  }
  for (const privateFile of ["server.js", "package.json", ".env", ".env.example", "README.md", "db/schema.sql", "tests/liquid-world-smoke.test.js"]) {
    assert.equal(publicFiles.has(privateFile), false, privateFile + " must not be public");
  }
  assert.match(server, /PUBLIC_STATIC_FILES\.has\(relativePath\)/);
  assert.doesNotMatch(server, /app\.use\(express\.static\(path\.join\(__dirname\)\)\)/);
});

test("public pages include complete Open Graph and Twitter share metadata", () => {
  const pages = ["index", "explore", "anime", "watch", "account", "studio", "schedule", "team"];
  for (const page of pages) {
    const html = fs.readFileSync(path.join(root, page + ".html"), "utf8");
    assert.match(html, /property="og:title"/, page + " should define an Open Graph title");
    assert.match(html, /property="og:description"/, page + " should define an Open Graph description");
    assert.match(html, /property="og:url"/, page + " should define its canonical share URL");
    assert.match(html, /property="og:image" content="https:\/\/dubsphere\.onrender\.com\/og-image\.svg"/, page + " should use the shared preview artwork");
    assert.match(html, /name="twitter:card" content="summary_large_image"/, page + " should define a large Twitter card");
  }
  assert.equal(publicFiles.has("og-image.svg"), true, "the social preview artwork must be publicly served");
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

test("episode, season, and anime deletion clean all linked media assets", () => {
  const helperStart = server.indexOf("async function deleteEpisodeAssets");
  const helperEnd = server.indexOf("async function signedStorageUrl", helperStart);
  const helper = server.slice(helperStart, helperEnd);
  assert.match(helper, /thumbnail_key/);
  assert.match(helper, /character_avatar_key/);
  for (const route of [
    'app.delete("/api/admin/media/seasons"',
    'app.delete("/api/admin/media/episodes/:id"',
    'app.delete("/api/admin/media/titles"'
  ]) {
    const start = server.indexOf(route);
    const nextRoute = server.indexOf("\napp.", start + route.length);
    const block = server.slice(start, nextRoute < 0 ? server.length : nextRoute);
    assert.ok(start >= 0, route + " should exist");
    assert.match(block, /deleteEpisodeAssets\(found\.rows\)/, route + " should clean linked assets");
  }
});

test("replaced episode credit photos are cleaned after the new credits are saved", () => {
  const start = server.indexOf('app.put("/api/admin/media/episodes/:id/credits"');
  const end = server.indexOf("// Dedicated page routes", start);
  const block = server.slice(start, end);
  assert.match(block, /retainedPhotoKeys/);
  assert.match(block, /Old character photo cleanup failed/);
});

test("fresh database initialization creates media episodes before altering them", () => {
  const createIndex = server.indexOf("CREATE TABLE IF NOT EXISTS media_episodes");
  const alterIndex = server.indexOf("ALTER TABLE media_episodes ADD COLUMN IF NOT EXISTS");
  assert.ok(createIndex >= 0, "media_episodes must be created at startup");
  assert.ok(alterIndex > createIndex, "episode table must exist before its additive migrations");
  const schema = fs.readFileSync(path.join(root, "db", "schema.sql"), "utf8");
  assert.match(schema, /updated_at TIMESTAMPTZ NOT NULL DEFAULT now\(\)/);
  assert.match(schema, /UNIQUE \(storage_key\)/);
  assert.match(schema, /media_episodes_catalog_idx/);
});
