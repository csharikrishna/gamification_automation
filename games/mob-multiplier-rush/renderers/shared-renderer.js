// Mob Multiplier Rush — Renderers shared by both modes: background, particles, confetti, callouts, intro/outro cards.
// Prototype mix-in: methods run with `this` bound to a MobMultiplierRushGame instance.
// Loaded after game-adapter.js (browser) or required by it (Node).

(function (root, factory) {
  const methods = factory();
  if (typeof module === 'object' && module.exports) module.exports = methods;
  else root.MobMultiplierRushGame.mixin(methods);
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  return {

    _renderBackground(ctx, pal) {
      const bgGrad = ctx.createRadialGradient(540, 960, 200, 540, 960, 1100);
      bgGrad.addColorStop(0, pal.bgGlow);
      bgGrad.addColorStop(1, pal.bg);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, this.width, this.height);

      ctx.fillStyle = pal.gridDot;
      const step = 65;
      for (let x = 30; x < this.width; x += step) {
        for (let y = 30; y < this.height; y += step) {
          ctx.beginPath();
          ctx.arc(x, y, 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    },


    _renderParticles(ctx) {
      for (const p of this.particles) {
        const alpha = Math.max(0, p.life / p.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    },


    _renderConfetti(ctx) {
      for (const c of this.confetti) {
        const alpha = Math.max(0, c.life / c.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(c.x, c.y);
        ctx.rotate(c.rot);
        ctx.fillStyle = c.color;
        ctx.fillRect(-c.w * 0.5, -c.h * 0.5, c.w, c.h);
        ctx.restore();
      }
    },


    _renderFloatingText(ctx) {
      for (const t of this.floatingTexts) {
        const lifeFrac = Math.max(0, t.life / t.maxLife);
        // Boxed headlines hold full opacity, then fade over their last 30%
        const alpha = t.boxed ? Math.min(1, lifeFrac / 0.3) : lifeFrac;
        const popScale = t.boxed ? 1.0 + Math.max(0, lifeFrac - 0.85) * 1.2 : 1.0 + (1.0 - alpha) * 0.25;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(t.x, t.y);
        ctx.scale(popScale, popScale);
        if (t.boxed) {
          const size = t.size || 32;
          ctx.font = `950 ${size}px Inter, system-ui, sans-serif`;
          const m = typeof ctx.measureText === 'function' ? ctx.measureText(t.text) : null;
          const w = ((m && m.width) || t.text.length * size * 0.6) + size * 1.2;
          const h = size * 1.7;
          ctx.fillStyle = 'rgba(3, 6, 14, 0.92)';
          ctx.strokeStyle = t.color;
          ctx.lineWidth = 3;
          ctx.shadowColor = t.color;
          ctx.shadowBlur = 28;
          ctx.beginPath();
          ctx.roundRect(-w * 0.5, -h * 0.5, w, h, h * 0.3);
          ctx.fill();
          ctx.stroke();
        }
        ctx.fillStyle = t.color;
        ctx.shadowColor = t.color;
        ctx.shadowBlur = 20;
        ctx.font = `950 ${t.size || 32}px Inter, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(t.text, 0, 0);
        ctx.restore();
      }
    },


    _renderStateAOverlay(ctx, pal) {
      const cardW = 860, cardH = 240;
      const cardX = (this.width - cardW) / 2;
      const cardY = 1100;

      ctx.save();
      ctx.fillStyle = pal.cardBg;
      ctx.strokeStyle = pal.accentCyan;
      ctx.lineWidth = 3;
      ctx.shadowColor = pal.accentCyan;
      ctx.shadowBlur = 24;

      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, 20);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = pal.accentCyan;
      ctx.font = '950 36px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(this.isVs ? '⚡ CAN 1 BALL BEAT 10,000? ⚡' : '🚀 MOB MULTIPLIER RUSH 🚀', 540, cardY + 70);

      ctx.fillStyle = pal.textMain;
      ctx.font = '700 24px Inter, sans-serif';
      ctx.fillText(this.isVs ? 'EXPONENTIAL (×4 EVERY FLOOR) VS LINEAR (+1,000)' : 'PICK THE RIGHT GATES · MULTIPLY YOUR SWARM', 540, cardY + 125);

      ctx.fillStyle = pal.textMuted;
      ctx.font = '600 20px Inter, sans-serif';
      ctx.fillText(this.isVs ? 'WATCH THE EXPONENTIAL INFLECTION CURVE!' : 'OVERPOWER ENEMY RED HORDES · DEMOLISH THE VAULT!', 540, cardY + 180);

      ctx.restore();
    },


    _renderStateCOverlay(ctx, pal) {
      const cardW = 900, cardH = 480;
      const cardX = (this.width - cardW) / 2;
      const cardY = (this.height - cardH) / 2;

      ctx.save();
      ctx.fillStyle = pal.cardBg;
      ctx.strokeStyle = pal.accentGold;
      ctx.lineWidth = 3.5;
      ctx.shadowColor = pal.accentGold;
      ctx.shadowBlur = 36;

      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, 24);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.font = '90px "Segoe UI Emoji", sans-serif';
      ctx.fillText('🏆💥', 540, cardY + 115);

      ctx.fillStyle = pal.accentGold;
      ctx.font = '950 46px Inter, system-ui, sans-serif';
      const victoryTitle = this.isVs ? 'CAN 1 BALL BEAT 10,000? YES!' : (this.vaultDestroyed ? 'BOSS VAULT DEMOLISHED!' : 'TIME LIMIT REACHED');
      ctx.fillText(victoryTitle, 540, cardY + 185);

      ctx.fillStyle = pal.textMain;
      ctx.font = '800 26px Inter, sans-serif';
      if (this.isVs) {
        ctx.fillText(`EXPONENTIAL PEAK: ${this.leftTrack.ballCount.toLocaleString()} BALLS!`, 540, cardY + 240);
      } else {
        ctx.fillText(`FINAL SCORE: ${this.score} PTS · PEAK SWARM: ${this.maxSwarmSize}`, 540, cardY + 240);
      }

      const stats = this.isVs ? [
        { label: 'EXPONENTIAL', val: this.leftTrack.ballCount.toLocaleString() },
        { label: 'LINEAR GIANT', val: this.rightTrack.ballCount.toLocaleString() },
        { label: 'ADVANTAGE', val: `${(this.leftTrack.ballCount / Math.max(1, this.rightTrack.ballCount)).toFixed(1)}×` }
      ] : [
        { label: 'PEAK SWARM', val: this.maxSwarmSize.toString() },
        { label: 'GATES CROSSED', val: this.gatesCrossed.toString() },
        { label: 'CLEAR TIME', val: `${(this.finishTime || this.simTime).toFixed(1)}s` }
      ];

      stats.forEach((s, idx) => {
        const bx = cardX + 50 + idx * 270;
        const by = cardY + 285;
        ctx.fillStyle = pal.dark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)';
        ctx.beginPath();
        ctx.roundRect(bx, by, 250, 90, 14);
        ctx.fill();

        ctx.fillStyle = pal.textMuted;
        ctx.font = '800 15px Inter, sans-serif';
        ctx.fillText(s.label, bx + 125, by + 32);

        ctx.fillStyle = idx === 0 ? pal.accentCyan : (idx === 1 ? pal.accentPink : pal.accentGold);
        ctx.font = '950 28px Inter, sans-serif';
        ctx.fillText(s.val, bx + 125, by + 70);
      });

      ctx.fillStyle = pal.accentGold;
      ctx.font = '900 22px Inter, sans-serif';
      ctx.fillText('PURE EXPONENTIAL MOB MULTIPLICATION ACHIEVED', 540, cardY + 435);

      ctx.restore();
    }
  };
});
