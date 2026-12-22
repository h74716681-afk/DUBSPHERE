# DUBSPHERE Liquid World Implementation Plan

> **For agentic workers:** Use the task sequence below and verify each task before proceeding.

**Goal:** Add a real WebGL abstract liquid environment and site-wide Liquid Glass styling to all DUBSPHERE pages.

**Architecture:** A local `scene3d.js` owns a single fixed WebGL canvas and procedural fragment shader. A separate `liquid-world.css` owns glass materials, z-order, responsive behavior, and accessibility; all existing app logic stays intact.

**Tech Stack:** Native WebGL 1, GLSL ES 1.00, vanilla JavaScript, CSS.

**Spec:** `docs/superpowers/specs/2026-12-22-dubsphere-liquid-world-design.md`

## Global Constraints
- Keep the existing red/black DUBSPHERE theme.
- No anime visual motifs, planets, or floating orbs.
- No external CDN, new package, build tool, inline script, or CSP change.
- Preserve all current app behavior and page content.
- Respect reduced motion and mobile performance.

## Review Focus
- WebGL unsupported or shader compile failure: CSS fallback remains visible.
- iOS Safari / touch: no pointer capture, no hover dependency, DPR capped.
- Background layering: canvas never covers controls or steals input.
- Reduced motion: no perpetual render loop.
- Dynamic page content: glass class is applied after `pages.js` injects elements.

---

### Task 1: Add the procedural WebGL scene
**Files:**
- Create: `scene3d.js`
- Test: `tests/liquid-world-smoke.test.js`

**Interfaces:**
- Scene script is a self-starting IIFE.
- It creates `canvas.ds-liquid-world-canvas` inside `div.ds-liquid-world`.
- It exposes no globals and does not modify application state.

- [ ] Add smoke tests for shader presence, fallback guards, reduced-motion handling, visibility pause, and no external dependency.
- [ ] Run the tests and verify they fail before implementation.
- [ ] Implement WebGL shader setup, ray-marched abstract glass ribbons, pointer/scroll uniforms, DPR and frame-rate caps, resize, visibility pause, and fallback.
- [ ] Run tests and `node --check scene3d.js`.

### Task 2: Add the global Liquid Glass material layer
**Files:**
- Create: `liquid-world.css`

**Interfaces:**
- `.ds-liquid-world` is the fixed background stage.
- `.ds-liquid-world-canvas` is the only canvas.
- `.ds-liquid-surface` is the shared material class assigned by the scene script to current and newly added elements.

- [ ] Add z-layering, translucent surfaces, inner highlights, moving reflection, edge bevels, hover depth, focus states, and responsive fallbacks.
- [ ] Confirm no CSS selector hides page content or changes the existing page layout.
- [ ] Check CSS braces and key selectors.

### Task 3: Wire the shared experience into all pages
**Files:**
- Modify: `index.html`
- Modify: `explore.html`
- Modify: `anime.html`
- Modify: `watch.html`
- Modify: `account.html`
- Modify: `studio.html`
- Modify: `team.html`
- Modify: `schedule.html`

- [ ] Load `liquid-world.css` after `motion.css`.
- [ ] Load `scene3d.js` before `motion.js` and `pages.js`.
- [ ] Verify all eight pages contain the same shared asset references.

### Task 4: Verify and review
**Files:**
- Test: `tests/liquid-world-smoke.test.js`

- [ ] Run `node --test tests/liquid-world-smoke.test.js`.
- [ ] Run `node --check scene3d.js`.
- [ ] Verify all page wiring, no external scene dependencies, no CSP/server changes, and no changes to existing application logic.
