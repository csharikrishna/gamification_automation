// Mob Multiplier Rush — Procedural audio mapping. Events are consumed by core/audio (live WebAudio + offline WAV mix).
// Event types: bounce, gate, multiplication, finish.
// Prototype mix-in: methods run with `this` bound to a MobMultiplierRushGame instance.
// Loaded after game-adapter.js (browser) or required by it (Node).

(function (root, factory) {
  const methods = factory();
  if (typeof module === 'object' && module.exports) module.exports = methods;
  else root.MobMultiplierRushGame.mixin(methods);
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  return {

    _emitAudio(type, pitch = 440, volume = 0.1, force = 1.0) {
      const ev = {
        type,
        time: this.simTime,
        pitch,
        volume,
        impactForce: force
      };
      this.events.push(ev);
      this.audioEvents.push(ev);
    }
  };
});
