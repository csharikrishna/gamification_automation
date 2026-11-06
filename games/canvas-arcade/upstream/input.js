// Upstream source: https://github.com/FabianoArthur/canvas-arcade/blob/main/src/engine/input.ts
// License: MIT (c) 2026 Fabiano Arthur

(function(root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CanvasArcadeInput = factory();
  }
})(typeof self !== 'undefined' ? self : this, function() {
  const KEYMAP = {
    ArrowLeft: 'left',
    KeyA: 'left',
    ArrowRight: 'right',
    KeyD: 'right',
    ArrowUp: 'up',
    KeyW: 'up',
    ArrowDown: 'down',
    KeyS: 'down',
    Space: 'action',
    Enter: 'action',
    KeyP: 'pause',
    Escape: 'pause'
  };

  function keyToAction(code) {
    return KEYMAP[code] || null;
  }

  class InputBuffer {
    constructor() {
      this.held = new Set();
      this.pending = [];
      this.pointer = null;
    }

    press(action) {
      if (this.held.has(action)) return;
      this.held.add(action);
      this.pending.push(action);
    }

    release(action) {
      this.held.delete(action);
    }

    frame() {
      const pressed = new Set(this.pending);
      const order = this.pending.slice();
      this.pending = [];
      return {
        pressed,
        order,
        held: new Set(this.held),
        pointerX: this.pointer
      };
    }
  }

  return { keyToAction, InputBuffer };
});
