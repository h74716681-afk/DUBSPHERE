const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const source = fs.readFileSync(path.join(__dirname, "..", "scene3d.js"), "utf8");
const css = fs.readFileSync(path.join(__dirname, "..", "liquid-world.css"), "utf8");
const pages = ["index.html", "explore.html", "anime.html", "watch.html", "account.html", "studio.html", "team.html", "schedule.html"];

test("scene uses native WebGL and an abstract shader without external runtime imports", () => {
  assert.match(source, /getContext\(["']webgl["']/);
  assert.match(source, /gl\.createShader/);
  assert.match(source, /precision highp float/);
  assert.doesNotMatch(source, /https?:\/\//);
  assert.doesNotMatch(source, /three\.js|babylon|import\s/);
});

test("scene has reduced-motion, visibility, and WebGL fallback paths", () => {
  assert.match(source, /prefers-reduced-motion/);
  assert.match(source, /visibilitychange/);
  assert.match(source, /getContext\(["']webgl["']/);
  assert.match(source, /fallback/);
});

test("scene pauses when hidden and caps pixel ratio and frame rate", () => {
  assert.match(source, /document\.hidden/);
  assert.match(source, /Math\.min\([^\n]*devicePixelRatio/);
  assert.match(source, /frameInterval/);
});

test("Liquid Glass styles cover global interactive and content surfaces", () => {
  assert.match(css, /\.ds-liquid-surface/);
  assert.match(css, /backdrop-filter/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /prefers-reduced-motion/);
});

test("all eight pages load the shared scene and material stylesheet", () => {
  for (const file of pages) {
    const html = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
    assert.match(html, /liquid-world\.css/);
    assert.match(html, /scene3d\.js/);
    assert.ok(html.indexOf("scene3d.js") < html.indexOf("motion.js"));
  }
});
