// Mob Multiplier Rush — Classic mode renderers: HUD, rails, gates, boss vault, swarms and turret.
// Prototype mix-in: methods run with `this` bound to a MobMultiplierRushGame instance.
// Loaded after game-adapter.js (browser) or required by it (Node).

(function (root, factory) {
  const methods = factory();
  if (typeof module === 'object' && module.exports) module.exports = methods;
  else root.MobMultiplierRushGame.mixin(methods);
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  return {

    // =========================================================================
    // Classic Mode Scene Renderer
    // =========================================================================
    _renderClassicScene(ctx, pal) {
      // 1. HUD Header & Stats
      this._renderHUD(ctx, pal);

      // 2. 3D Track Bed & Glowing Glass Rails
      this._renderTrackRails(ctx, pal);

      // 3. Multiplier Gates
      this._renderGates(ctx, pal);

      // 4. Boss Vault / Fortress (or Shattered Chunks)
      if (!this.vaultDestroyed) {
        this._renderBossVault(ctx, pal);
      } else {
        this._renderVaultChunks(ctx, pal);
      }

      // 5. Enemy Balls (Red Hordes)
      this._renderEnemyBalls(ctx, pal);

      // 6. Player Swarm (3D Specular Spheres)
      this._renderPlayerSwarm(ctx, pal);

      // 7. Player Cannon Turret at Bottom
      this._renderTurret(ctx, pal);
    },


    _renderHUD(ctx, pal) {
      const cardX = 60, cardY = 50, cardW = 960, cardH = 150;

      ctx.save();
      ctx.fillStyle = pal.cardBg;
      ctx.strokeStyle = pal.cardBorder;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, 20);
      ctx.fill();
      ctx.stroke();

      // Top Title Hook
      ctx.fillStyle = pal.accentCyan;
      ctx.font = '900 24px Inter, system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('🚀 MOB MULTIPLIER RUSH · PICK THE RIGHT GATE', cardX + 36, cardY + 44);

      // Swarm Size Ticker
      ctx.fillStyle = pal.textMuted;
      ctx.font = '700 16px Inter, sans-serif';
      ctx.fillText('ACTIVE SWARM', cardX + 36, cardY + 86);

      ctx.fillStyle = pal.accentCyan;
      ctx.font = '950 48px Inter, sans-serif';
      ctx.fillText(`${this.playerBalls.length}`, cardX + 36, cardY + 132);

      // Boss Vault HP Bar in Center
      const barX = cardX + 320;
      const barY = cardY + 76;
      const barW = 340;
      const barH = 36;
      const hpRatio = Math.max(0, this.vaultHp / this.vaultMaxHp);

      ctx.fillStyle = pal.dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)';
      ctx.beginPath();
      ctx.roundRect(barX, barY, barW, barH, 10);
      ctx.fill();

      if (hpRatio > 0) {
        ctx.fillStyle = pal.accentGold;
        ctx.shadowColor = pal.accentGold;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.roundRect(barX, barY, barW * hpRatio, barH, 10);
        ctx.fill();
        ctx.shadowBlur = 0;
      }

      ctx.fillStyle = '#ffffff';
      ctx.font = '800 16px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`VAULT HP: ${this.vaultHp} / ${this.vaultMaxHp}`, barX + barW * 0.5, barY + 24);

      // Score on Right
      ctx.textAlign = 'right';
      ctx.fillStyle = pal.textMuted;
      ctx.font = '700 16px Inter, sans-serif';
      ctx.fillText('SCORE', cardX + cardW - 36, cardY + 54);

      ctx.fillStyle = pal.textMain;
      ctx.font = '950 48px Inter, sans-serif';
      ctx.fillText(this.score.toString(), cardX + cardW - 36, cardY + 116);

      ctx.restore();
    },


    _renderTrackRails(ctx, pal) {
      ctx.save();

      // Track Bed
      ctx.fillStyle = pal.trackBed;
      ctx.beginPath();
      ctx.roundRect(this.trackX, this.trackTopY, this.trackW, this.trackH, 28);
      ctx.fill();
      if (!pal.dark) {
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.08)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // 3D Glass Tube Rails (Left and Right)
      const railW = 14;

      // Left Rail
      ctx.fillStyle = pal.railBorder;
      ctx.shadowColor = pal.railGlow;
      ctx.shadowBlur = 20;
      ctx.beginPath();
      ctx.roundRect(this.trackX - railW, this.trackTopY, railW, this.trackH, 7);
      ctx.fill();

      // Right Rail
      ctx.beginPath();
      ctx.roundRect(this.trackX + this.trackW, this.trackTopY, railW, this.trackH, 7);
      ctx.fill();
      ctx.shadowBlur = 0;

      // Rail Highlights
      ctx.fillStyle = pal.railInner;
      ctx.fillRect(this.trackX - railW + 4, this.trackTopY + 10, railW - 8, this.trackH - 20);
      ctx.fillRect(this.trackX + this.trackW + 4, this.trackTopY + 10, railW - 8, this.trackH - 20);

      ctx.restore();
    },


    _renderGates(ctx, pal) {
      for (const row of this.gateRows) {
        for (const gate of [row.left, row.right]) {
          ctx.save();
          const cx = gate.x + gate.w * 0.5;
          const cy = row.y;
          ctx.translate(cx, cy);
          ctx.scale(gate.punchScale, gate.punchScale);

          const bg = gate.isBad ? pal.gateBadBg : pal.gateGoodBg;
          const border = gate.isBad ? pal.gateBadBorder : pal.gateGoodBorder;

          // Gate Glass Panel
          ctx.fillStyle = bg;
          ctx.strokeStyle = border;
          ctx.lineWidth = 3;
          ctx.shadowColor = border;
          ctx.shadowBlur = gate.flashT > 0 ? 32 : 16;

          ctx.beginPath();
          ctx.roundRect(-gate.w * 0.5, -row.h * 0.5, gate.w, row.h, 12);
          ctx.fill();
          ctx.stroke();

          // Gate Text Badge
          ctx.fillStyle = pal.dark ? '#ffffff' : (gate.isBad ? '#dc2626' : '#0284c7');
          ctx.font = '950 30px Inter, system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`${gate.op}${gate.val}`, 0, 0);

          ctx.restore();
        }
      }
    },


    _renderBossVault(ctx, pal) {
      ctx.save();
      const cy = this.vaultY + this.vaultRecoil;

      // Vault Box
      ctx.fillStyle = pal.vaultBg;
      ctx.strokeStyle = pal.vaultBorder;
      ctx.lineWidth = 4;
      ctx.shadowColor = pal.vaultGlow;
      ctx.shadowBlur = 24;

      ctx.beginPath();
      ctx.roundRect(this.vaultX - this.vaultW * 0.5, cy - this.vaultH * 0.5, this.vaultW, this.vaultH, 20);
      ctx.fill();
      ctx.stroke();

      // Vault Emblem
      ctx.font = '42px "Segoe UI Emoji", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🏰', this.vaultX, cy + 8);

      ctx.fillStyle = pal.accentGold;
      ctx.font = '900 22px Inter, sans-serif';
      ctx.fillText('BOSS VAULT', this.vaultX, cy + 42);

      ctx.restore();
    },


    _renderVaultChunks(ctx, pal) {
      for (const c of this.vaultChunks) {
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(c.rot);
        ctx.fillStyle = c.color;
        ctx.fillRect(-c.w * 0.5, -c.h * 0.5, c.w, c.h);
        ctx.restore();
      }
    },


    _renderPlayerSwarm(ctx, pal) {
      for (const b of this.playerBalls) {
        ctx.save();
        ctx.translate(b.x, b.y);

        const grad = ctx.createRadialGradient(-3, -3, 1, 0, 0, b.radius);
        grad.addColorStop(0, pal.playerBallSpec);
        grad.addColorStop(0.35, pal.playerBall);
        grad.addColorStop(1, '#0284c7');

        ctx.fillStyle = grad;
        ctx.shadowColor = pal.playerBallGlow;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(0, 0, b.radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }
    },


    _renderEnemyBalls(ctx, pal) {
      for (const eb of this.enemyBalls) {
        ctx.save();
        ctx.translate(eb.x, eb.y);

        const grad = ctx.createRadialGradient(-4, -4, 1, 0, 0, eb.radius);
        grad.addColorStop(0, '#fca5a5');
        grad.addColorStop(0.4, pal.enemyBall);
        grad.addColorStop(1, '#991b1b');

        ctx.fillStyle = grad;
        ctx.shadowColor = pal.enemyBallGlow;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(0, 0, eb.radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }
    },


    _renderTurret(ctx, pal) {
      ctx.save();
      const cy = this.cannonY + this.cannonRecoil;
      ctx.translate(this.cannonX, cy);
      ctx.rotate(this.cannonAngle);

      // Aiming laser guide
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.25)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 8]);
      ctx.beginPath();
      ctx.moveTo(0, -50);
      ctx.lineTo(0, -320);
      ctx.stroke();
      ctx.setLineDash([]);

      // Cannon Base Socle
      ctx.fillStyle = pal.cannonBody;
      ctx.strokeStyle = pal.cannonBarrel;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-42, 10, 84, 34, 10);
      ctx.fill();
      ctx.stroke();

      // Barrel
      ctx.fillStyle = pal.cannonBarrel;
      ctx.shadowColor = pal.accentCyan;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.roundRect(-16, -42, 32, 54, 8);
      ctx.fill();

      // Muzzle Ring
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(-20, -48, 40, 10, 4);
      ctx.fill();

      // Muzzle Flash
      if (this.muzzleFlashT > 0) {
        ctx.fillStyle = '#ffffff';
        ctx.shadowColor = '#00f0ff';
        ctx.shadowBlur = 28;
        ctx.beginPath();
        ctx.arc(0, -52, 16, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();

      // Render shell casings
      for (const s of this.shellCasings) {
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(s.rot);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(-3, -7, 6, 14);
        ctx.restore();
      }
    }
  };
});
