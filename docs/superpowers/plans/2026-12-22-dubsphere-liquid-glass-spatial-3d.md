# DUBSPHERE Liquid Glass + Spatial 3D Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restore unmistakable Liquid Glass and extend coordinated 3D depth/motion across every existing DUBSPHERE page without changing product behavior.

**Architecture:** Replace the current motion stylesheet with one coherent glass/depth system. Extend the existing vanilla motion controller to add pointer-driven CSS variables, scroll choreography, and dynamic-content support. Preserve graceful fallbacks and current page selectors.

**Tech Stack:** Existing HTML/CSS/vanilla JavaScript; IntersectionObserver + CSS transforms. External GSAP is blocked by the current Content Security Policy, so no CDN or CSP changes are planned.

**Spec:** docs/superpowers/specs/2026-12-22-dubsphere-liquid-glass-spatial-3d-design.md

## Global Constraints
- Preserve DUBSPHERE's red/black visual identity.
- No backend, API, database, authentication, upload, membership, or video playback changes.
- No planet/orb decoration.
- No new package dependency.
- Respect prefers-reduced-motion and touch input.
- Preserve search particles and opt-in sound effects.

## Review Focus
- iPhone/iPad Safari: no persistent hover tilt or scroll-jank.
- Reduced-motion: no hidden content or forced scroll animation.
- Dynamic catalogue/admin content: newly inserted cards receive depth behavior.
- Video/player/modal controls: no tilt or transform collision.
- Existing restrictive CSP: no third-party script dependency or security-header change is introduced.

---

## Task 1: Replace motion CSS with a coherent glass and spatial system
- [ ] Define material tokens and layered glass surfaces.
- [ ] Add optical highlights, edge reflections, bevels, and depth variables.
- [ ] Add page-wide perspective and controlled card depth.
- [ ] Keep blur limited to floating surfaces and overlays.
- [ ] Add responsive and reduced-motion fallbacks.

## Task 2: Upgrade the motion controller
- [ ] Add IntersectionObserver-based scroll reveals with CSS transform/opacity motion (GSAP CDN is blocked by the existing CSP; do not weaken security headers).
- [ ] Add pointer-following glare and tilt via CSS custom properties.
- [ ] Bind dynamically inserted cards safely.
- [ ] Preserve hero parallax, search particles, sound toggle, and scroll progress.
- [ ] Exclude modal/player and nested interactive controls from tilt.

## Task 3: Static verification and review
- [ ] Check JavaScript syntax.
- [ ] Check all HTML pages still load the shared motion assets.
- [ ] Check CSS braces, selectors, and reduced-motion coverage.
- [ ] Confirm only frontend motion files changed, plus design/plan documentation.
- [ ] Open a PR and report any browser-only checks that could not be run.
