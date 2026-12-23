const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const css = fs.readFileSync(path.join(root, "liquid-world.css"), "utf8");
const js = fs.readFileSync(path.join(root, "liquid-glass.js"), "utf8");
const pages = ["index.html", "explore.html", "anime.html", "watch.html", "account.html", "studio.html", "team.html", "schedule.html"];

test("no added WebGL canvas or artificial background is loaded", () => {
  assert.doesNotMatch(css, /\.ds-liquid-world|\.ds-liquid-world-canvas/);
  assert.doesNotMatch(css, /body\s*\{[^}]*background:\s*transparent\s*!important/s);
  assert.doesNotMatch(js, /getContext\(["']webgl["']\)/);
  assert.doesNotMatch(js, /createElement\(["']canvas["']\)/);
});

test("Liquid Glass has layered reflections, bevels, blur and pointer light", () => {
  assert.match(css, /backdrop-filter:\s*blur\(26px\)/);
  assert.match(css, /saturate\(165%\)/);
  assert.match(css, /::before/);
  assert.match(css, /::after/);
  assert.match(css, /inset 0 1px 0/);
  assert.match(css, /var\(--ds-glass-x/);
  assert.match(js, /setGlassLight/);
  assert.match(js, /MutationObserver/);
});

test("Liquid Glass uses rounded corners and dimensional material blending", () => {
  assert.match(css, /\.ds-liquid-surface\s*\{[^}]*border-radius:\s*var\(--ds-liquid-radius,\s*22px\)\s*!important/s);
  assert.match(css, /transform-style:\s*preserve-3d/);
  assert.match(css, /background-blend-mode:\s*screen,\s*normal/);
  assert.match(css, /inset 0 -2px 0/);
});

test("membership CTA keeps its label and arrow in one aligned button", () => {
  assert.match(css, /\.price-card > a\.primary-button\.wide\s*\{[^}]*display:\s*inline-flex\s*!important/s);
  assert.match(css, /align-items:\s*center/);
  assert.match(css, /justify-content:\s*center/);
  assert.match(css, /\.price-card > a\.primary-button\.wide > span\s*\{[^}]*margin:\s*0\s*!important/s);
  assert.match(css, /border-radius:\s*0\s*!important/);
});

test("crimson glow is diffuse and applied only to selected UI surfaces", () => {
  assert.match(css, /\.ds-soft-glow\s*\{[^}]*0 0 34px 10px rgba\(239,52,60,var\(--ds-glow-strength\)\)/s);
  assert.match(css, /0 0 72px 18px rgba\(239,52,60,.025\)/);
  const glowRule = css.match(/\.ds-soft-glow\s*\{[^}]*\}/s)?.[0] ?? "";
  assert.ok(glowRule, "the diffuse glow rule must exist");
  assert.doesNotMatch(glowRule, /outline:\s*[^;]+/);
  assert.ok(glowRule, "the diffuse glow rule must exist");
  assert.doesNotMatch(glowRule, /outline:\s*[^;]+/);
  assert.match(js, /const glowSelector/);
  assert.match(js, /classList\.add\("ds-soft-glow"\)/);
});

test("Liquid Glass supports focus, mobile and reduced motion", () => {
  assert.match(css, /:focus-visible/);
  assert.match(css, /max-width:760px/);
  assert.match(css, /prefers-reduced-motion/);
});

test("all eight pages load only the Liquid Glass enhancer before existing motion", () => {
  for (const file of pages) {
    const html = fs.readFileSync(path.join(root, file), "utf8");
    assert.match(html, /liquid-world\.css/);
    assert.match(html, /liquid-glass\.js/);
    assert.doesNotMatch(html, /scene3d\.js/);
    assert.ok(html.indexOf("liquid-glass.js") < html.indexOf("motion.js"));
  }
});

test("Explore search is a prominent touch-first control", () => {
  assert.match(css, /\.explore-tools-wrap\s*\{[^}]*width:\s*min\(calc\(100%\s*-\s*48px\),\s*1120px\)/s);
  assert.match(css, /\.explore-search\s*\{[^}]*min-height:\s*72px/s);
  assert.match(css, /\.explore-search input[^}]*font-size:\s*16px/s);
  assert.match(css, /\.ds-search-awake/);
});

test("anime cards have an intentional touch interaction on coarse pointers", () => {
  assert.match(css, /\.anime-card\.ds-touch-active/);
  const universeJs = fs.readFileSync(path.join(root, "universe-effects.js"), "utf8");
  assert.match(universeJs, /pointerdown/);
  assert.match(universeJs, /pointerup/);
  assert.match(universeJs, /ds-touch-active/);
});

test("genre universe becomes a tactile visual grid on tablets", () => {
  assert.match(css, /\.ds-universe-map button[^}]*min-height:\s*88px/s);
  assert.match(css, /\.ds-universe-map button::before/);
  assert.match(css, /@media\s*\(min-width:\s*761px\)/);
});


test("Explore page includes a dedicated Anime Universe mount", () => {
  const html = fs.readFileSync(path.join(root, "explore.html"), "utf8");
  assert.match(html, /id="ds-genre-universe"/);
  assert.match(html, /Anime Universe/);
});

test("Anime Universe renders fallback genres without waiting for catalogue data", () => {
  const universeJs = fs.readFileSync(path.join(root, "universe-effects.js"), "utf8");
  assert.match(universeJs, /const fallback=\["Action","Adventure","Comedy","Drama","Fantasy","Romance","Sci-Fi","Isekai"/);
  assert.match(universeJs, /build\(\);/);
  assert.match(universeJs, /data-universe-genre/);
});
