# DUBSPHERE Liquid Glass + Spatial 3D Design

## Intent
Make the existing multi-page DUBSPHERE interface visibly feel like a premium, cinematic, touch-friendly spatial surface while preserving the established red/black identity and all existing product behavior.

## Goals
- Make Liquid Glass unmistakable: translucent layered materials, restrained backdrop blur on floating surfaces, specular highlights, edge reflections, and pointer-responsive light.
- Extend spatial depth beyond the hero to navigation, page sections, cards, panels, media surfaces, dialogs, and admin/account areas.
- Add coherent 3D pointer response on desktop and press feedback on touch devices.
- Keep scroll motion smooth and respect reduced-motion settings.
- Preserve search particles and optional sound controls.

## Non-goals
- No backend, API, authentication, database, storage, upload, membership, or playback behavior changes.
- No replacement of DUBSPHERE branding, red/black palette, or page structure.
- No floating planet/orb motif.
- No 3D model/character scene or WebGL renderer in this pass.

## Approaches
1. **CSS spatial system + vanilla interaction layer (selected):** works with the current HTML/CSS/JS architecture, avoids a new framework/dependency, supports iPhone/iPad fallback, and can be applied consistently across all existing pages.
2. WebGL/Three.js scene: capable of true rendered 3D, but requires assets, a renderer lifecycle, extra payload, and a deliberate mobile performance budget; it does not automatically make ordinary account/admin content spatial.
3. Static glass-only restyle: lowest risk but does not satisfy the request for whole-site 3D depth.

## Visual direction
Deep charcoal and black surfaces with DUBSPHERE crimson accents. Floating glass navigation and dialogs use translucent material, blur, inner highlights, and luminous edge reflections. Content cards use layered bevels and perspective depth without blurring every poster or scrolling image. Hero art gets restrained parallax; no decorative sphere.

## Motion and interaction
Use native IntersectionObserver and CSS transforms for scroll choreography. The existing server Content Security Policy permits scripts only from self and Google's sign-in origin; a third-party GSAP CDN would be blocked. Do not weaken the CSP or touch backend configuration for a decorative effect. Pointer tilt is limited to fine-pointer devices, uses CSS custom properties rather than competing inline transforms, and is disabled for reduced motion. Touch devices get depth cues and press states, not hover tilt.

## Constraints
- Only frontend motion/style assets and page presentation are in scope.
- Keep existing IDs, data attributes, dynamic rendering hooks, and player controls intact.
- Avoid layout-affecting animation; animate transform and opacity.
- Keep focus states visible and sound off by default.
- Do not apply expensive backdrop blur to every catalogue card.
