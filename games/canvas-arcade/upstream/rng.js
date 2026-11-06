// Upstream source: https://github.com/FabianoArthur/canvas-arcade/blob/main/src/engine/rng.ts
// License: MIT (c) 2026 Fabiano Arthur

(function(root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CanvasArcadeRng = factory();
  }
})(typeof self !== 'undefined' ? self : this, function() {
  /** mulberry32: tiny, fast, seedable. Good enough for games, and deterministic in tests. */
  function createRng(seed) {
    let a = seed >>> 0;
    const next = function() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const int = function(n) {
      return Math.floor(next() * n);
    };
    const shuffle = function(items) {
      const out = [...items];
      for (let i = out.length - 1; i > 0; i--) {
        const j = int(i + 1);
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    };
    return { next, int, shuffle };
  }

  function randomSeed() {
    return (Math.random() * (2 ** 32)) >>> 0;
  }

  return { createRng, randomSeed };
});
