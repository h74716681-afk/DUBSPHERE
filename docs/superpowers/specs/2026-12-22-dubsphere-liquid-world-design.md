# DUBSPHERE Liquid World — Design Spec

**Status:** Approved by the user on 2026-12-22.
**Goal:** Make every DUBSPHERE page feel like a premium abstract 3D liquid-glass digital environment without making the website visually anime-themed.

## Product direction
- Preserve the existing DUBSPHERE red/black identity, typography, copy, page layouts, and all current product flows.
- Anime remains content only. Do not add anime characters, anime-inspired art, themed symbols, planets, or floating orb motifs.
- Build a real, procedural WebGL scene behind the entire site: dark architectural depth, flowing glass ribbons/sheets, crimson light, soft volumetric haze, and sparse particles. It must not resemble a planet or a single spherical object.
- Apply a consistent Liquid Glass material system to navigation, search, filters, cards, buttons, forms, dialogs, account/admin panels, player controls, and dynamic content.
- Add pointer-driven light/reflection, subtle 3D perspective, scroll-linked camera drift, and smooth reveal/hover motion.
- Respect reduced-motion, visibility changes, touch devices, and low-power/mobile performance.

## Architecture
- Add a standalone `scene3d.js` loaded locally on all eight HTML pages before existing `motion.js` and `pages.js`.
- Use native WebGL and inline shader source; no CDN, new runtime dependency, build step, inline script, or CSP relaxation.
- Use a single fixed canvas behind content. Render a procedural ray-marched abstract glass-ribbon environment with a bounded resolution scale and capped frame rate.
- Add `liquid-world.css` after `motion.css` on all pages for global material and layering rules.
- Keep the existing `motion.js`, `pages.js`, `server.js`, API, authentication, database, uploads, membership, and video playback behavior unchanged.
- Gracefully fall back to the existing CSS background if WebGL or shader compilation is unavailable.

## Interaction and accessibility
- Pointer movement changes scene lighting and surface highlights, not layout or hit targets.
- Touch devices receive restrained ambient animation; no hover-only interaction is required.
- Reduced-motion users receive a static WebGL frame or CSS fallback, with no continuous animation.
- Pause rendering while the document is hidden; resize with device-pixel-ratio capped.
- Keep all controls readable, keyboard focus visible, and glass surfaces sufficiently opaque for contrast.

## Acceptance criteria
1. WebGL context and shader program are created without external libraries.
2. The background is abstract, red/black, spatial, liquid/glass-like, and contains no planet/orb or anime imagery.
3. The scene is behind all page content and never intercepts pointer/touch/keyboard input.
4. Liquid Glass styling is consistently applied to shared and dynamically generated UI across Home, Explore, Anime, Watch, Account, Studio, Team, and Schedule.
5. Existing application scripts and server CSP remain unchanged.
6. Reduced-motion, WebGL-unavailable, hidden-tab, and mobile paths are handled.
7. JavaScript syntax and repository-level smoke checks pass.
