/* DUBSPHERE — apply and track Liquid Glass materials on static and dynamic UI. */
(() => {
  "use strict";
  const surfaceSelector = [
    "#site-header .topbar", "#site-header .desktop-nav a", ".mobile-navigation",
    ".explore-search", ".search-panel", ".filter", ".filter-row",
    ".primary-button", ".login-button", ".subtle-button", ".secondary-button",
    ".danger-button", ".icon-button", ".mobile-menu-toggle", ".save-title-button",
    ".modal", ".account-menu", ".anime-card", ".poster-card", ".team-card",
    ".episode-card", ".schedule-card", ".review-card", ".price-card",
    ".membership", ".account-panel", ".studio-panel", ".detail-panel",
    ".season-block", ".credits-panel", ".review-summary", ".locked-membership-card",
    ".watch-tools", ".video-frame", ".home-welcome", ".explore-endcap",
    ".toast", "input", "textarea", "select", ".studio-page table", ".account-page table"
  ].join(",");
  const glowSelector = [".primary-button", ".login-button", ".price-card", ".membership", ".anime-card", ".poster-card", ".episode-card", ".team-card", ".schedule-card", ".account-panel", ".studio-panel", ".explore-endcap"].join(",");

  function markSurfaces(scope) {
    if (!scope || scope.nodeType !== 1) return;
    if (scope.matches?.(surfaceSelector)) scope.classList.add("ds-liquid-surface");
    if (scope.matches?.(glowSelector)) scope.classList.add("ds-soft-glow");
    scope.querySelectorAll?.(surfaceSelector).forEach((element) => {
      element.classList.add("ds-liquid-surface");
    });
    scope.querySelectorAll?.(glowSelector).forEach((element) => {
      element.classList.add("ds-soft-glow");
    });
  }

  function setGlassLight(event) {
    const surface = event.target.closest?.(".ds-liquid-surface");
    if (!surface) return;
    const rect = surface.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, ((event.clientX - rect.left) / Math.max(rect.width, 1)) * 100));
    const y = Math.max(0, Math.min(100, ((event.clientY - rect.top) / Math.max(rect.height, 1)) * 100));
    surface.style.setProperty("--ds-glass-x", x.toFixed(1) + "%");
    surface.style.setProperty("--ds-glass-y", y.toFixed(1) + "%");
  }

  function init() {
    markSurfaces(document.body);
    if ("MutationObserver" in window) {
      const observer = new MutationObserver((records) => {
        for (const record of records) {
          for (const node of record.addedNodes) {
            if (node.nodeType === 1) markSurfaces(node);
          }
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
    }
    document.addEventListener("pointermove", setGlassLight, { passive: true });
    document.addEventListener("pointerdown", setGlassLight, { passive: true });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
