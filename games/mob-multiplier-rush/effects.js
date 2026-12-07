// Mob Multiplier Rush — Shared visual effects simulation: particles, sparks, confetti and floating callout text.
// Prototype mix-in: methods run with `this` bound to a MobMultiplierRushGame instance.
// Loaded after game-adapter.js (browser) or required by it (Node).

(function (root, factory) {
  const methods = factory();
  if (typeof module === 'object' && module.exports) module.exports = methods;
  else root.MobMultiplierRushGame.mixin(methods);
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  return {

    _spawnVictoryConfetti() {
      const colors = ['#00f0ff', '#ff2a85', '#ffd700', '#ffffff', '#10b981', '#a855f7'];
      for (let i = 0; i < 220; i++) {
        this.confetti.push({
          x: this.rng.range(100, 980),
          y: this.rng.range(200, 700),
          vx: this.rng.range(-420, 420),
          vy: this.rng.range(-750, 100),
          w: this.rng.range(10, 22),
          h: this.rng.range(6, 14),
          rot: this.rng.range(0, Math.PI * 2),
          rotSpeed: this.rng.range(-14, 14),
          color: colors[i % colors.length],
          life: this.rng.range(2.0, 4.0),
          maxLife: 4.0
        });
      }
    },


    _updateConfetti(dt) {
      for (let i = this.confetti.length - 1; i >= 0; i--) {
        const c = this.confetti[i];
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.vy += 700 * dt; // gravity
        c.vx += Math.sin(this.simTime * 8 + c.rot) * 25 * dt; // air wobble
        c.rot += c.rotSpeed * dt;
        c.life -= dt;
        if (c.life <= 0 || c.y > 2100) {
          this.confetti.splice(i, 1);
        }
      }
    },


    _spawnGateRingParticles(x, y, color) {
      for (let i = 0; i < 20; i++) {
        const theta = (Math.PI * 2 * i) / 20;
        this.particles.push({
          x,
          y,
          vx: Math.cos(theta) * this.rng.range(140, 320),
          vy: Math.sin(theta) * this.rng.range(140, 320),
          radius: this.rng.range(3, 6.5),
          color,
          life: 0.45,
          maxLife: 0.45
        });
      }
    },


    _spawnClashSparks(x, y) {
      for (let i = 0; i < 12; i++) {
        this.particles.push({
          x,
          y,
          vx: this.rng.range(-280, 280),
          vy: this.rng.range(-280, 280),
          radius: this.rng.range(2.5, 5),
          color: this.rng.random() > 0.5 ? '#f59e0b' : '#ffffff',
          life: 0.35,
          maxLife: 0.35
        });
      }
    },


    _spawnImpactSparks(x, y, color = '#00f0ff') {
      if (this.particles.length > 250) return;
      const count = 3 + this.rng.rangeInt(1, 3);
      for (let i = 0; i < count; i++) {
        const angle = this.rng.range(-Math.PI * 0.85, -Math.PI * 0.15);
        const speed = this.rng.range(120, 320);
        this.particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          radius: this.rng.range(1.6, 3.2),
          color: this.rng.random() > 0.4 ? color : '#ffffff',
          life: 0.25,
          maxLife: 0.25
        });
      }
    },


    _spawnPoofParticles(x, y, color) {
      for (let i = 0; i < 8; i++) {
        this.particles.push({
          x,
          y,
          vx: this.rng.range(-150, 150),
          vy: this.rng.range(-150, 150),
          radius: this.rng.range(2, 4.5),
          color,
          life: 0.4,
          maxLife: 0.4
        });
      }
    },


    // opts.boxed draws a solid backing pill (for headline moments over busy fluid);
    // opts.life / opts.vy override the default quick upward pop.
    _spawnFloatingText(text, x, y, color, size = 32, opts = {}) {
      const life = opts.life ?? 0.95;
      this.floatingTexts.push({
        text,
        x,
        y,
        vy: opts.vy ?? 95,
        color,
        size,
        boxed: !!opts.boxed,
        life,
        maxLife: life
      });
    },


    _updateParticles(dt) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 650 * dt;
        p.life -= dt;
        if (p.life <= 0) {
          this.particles.splice(i, 1);
        }
      }

      for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
        const t = this.floatingTexts[i];
        t.y -= t.vy * dt;
        t.life -= dt;
        if (t.life <= 0) {
          this.floatingTexts.splice(i, 1);
        }
      }
    }
  };
});
