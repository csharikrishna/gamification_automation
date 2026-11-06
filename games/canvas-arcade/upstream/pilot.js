// Upstream source: https://github.com/FabianoArthur/canvas-arcade/blob/main/src/games/pilot.ts
// License: MIT (c) 2026 Fabiano Arthur

(function(root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CanvasArcadePilot = factory();
  }
})(typeof self !== 'undefined' ? self : this, function() {
  /** Build an InputFrame the way the InputBuffer would, for scripted players. */
  function pilotFrame(pressed = [], held = []) {
    return {
      pressed: new Set(pressed),
      order: pressed.slice(),
      held: new Set(held),
      pointerX: null
    };
  }

  return { pilotFrame };
});
