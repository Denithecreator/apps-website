(function (root) {
  "use strict";

  const PRESET_SWATCHES = [
    { name: "Sky", r: 14, g: 165, b: 233 },
    { name: "Cobalt", r: 29, g: 78, b: 216 },
    { name: "Aqua", r: 6, g: 182, b: 212 },
    { name: "Emerald", r: 16, g: 185, b: 129 },
    { name: "Lime", r: 132, g: 204, b: 22 },
    { name: "Sunbeam", r: 245, g: 158, b: 11 },
    { name: "Coral", r: 244, g: 63, b: 94 },
    { name: "Berry", r: 168, g: 85, b: 247 },
    { name: "Ink", r: 15, g: 23, b: 42 },
    { name: "Cloud", r: 255, g: 255, b: 255 },
  ];

  /** Clamp a numeric channel value into the valid 0..255 integer range. */
  function clampChannel(value) {
    const num = Number(value);
    if (!Number.isFinite(num)) return 0;
    return Math.max(0, Math.min(255, Math.round(num)));
  }

  /** Clamp an opacity percentage into the valid 0..100 integer range. */
  function clampOpacityPercent(value) {
    const num = Number(value);
    if (!Number.isFinite(num)) return 100;
    return Math.max(0, Math.min(100, Math.round(num)));
  }

  /** Convert an opacity percentage (0..100) into a normalized alpha (0..1). */
  function percentToAlpha(percent) {
    return Math.round(clampOpacityPercent(percent)) / 100;
  }

  /** Normalize an { r, g, b } colour object into clamped integers. */
  function normalizeRgb(rgb) {
    return {
      r: clampChannel(rgb?.r),
      g: clampChannel(rgb?.g),
      b: clampChannel(rgb?.b),
    };
  }

  /** Format an { r, g, b } object as a CSS/SVG rgb(...) string. */
  function formatRgb(rgb) {
    const { r, g, b } = normalizeRgb(rgb);
    return `rgb(${r}, ${g}, ${b})`;
  }

  /** Format an { r, g, b } object and alpha (0..1) as an rgba(...) CSS string. */
  function formatRgba(rgb, alpha = 1) {
    const { r, g, b } = normalizeRgb(rgb);
    const num = Number(alpha);
    const clampedAlpha = Number.isFinite(num)
      ? Math.max(0, Math.min(1, Math.round(num * 100) / 100))
      : 1;
    return `rgba(${r}, ${g}, ${b}, ${clampedAlpha})`;
  }

  /** Parse an rgb(r, g, b) string into { r, g, b }, or return null if invalid. */
  function parseRgb(value) {
    const match = /^\s*rgb\(\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)\s*\)\s*$/i.exec(
      String(value ?? ""),
    );
    if (!match) return null;
    return normalizeRgb({ r: match[1], g: match[2], b: match[3] });
  }

  const api = {
    PRESET_SWATCHES,
    clampChannel,
    clampOpacityPercent,
    percentToAlpha,
    normalizeRgb,
    formatRgb,
    formatRgba,
    parseRgb,
  };

  root.DenevaDraw = root.DenevaDraw || {};
  root.DenevaDraw.palette = api;

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : window);
