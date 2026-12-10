// Presentation only: receives the authoritative game state; never owns physics.
(function(root,factory){
  if(typeof module==='object'&&module.exports) module.exports=factory;
  else root.createKnifeHitArt=factory;
})(typeof globalThis!=='undefined'?globalThis:this,function(dependencies){
  'use strict';
  const { THEME_PALETTES }=dependencies;
  function render(game, ctx, options = {}) {
      const activeTheme = (options.theme || game.theme || 'dark_arcade').toLowerCase();
      const pal = (activeTheme === 'light' || activeTheme === 'light_clean')
        ? THEME_PALETTES.light_clean
        : THEME_PALETTES.dark_arcade;

      ctx.save();
      ctx.clearRect(0, 0, game.width, game.height);

      // 1. Background Canvas
      game._renderBackground(ctx, pal);

      // 2. HUD Header & Progress
      game._renderHUD(ctx, pal);

      // 3. Rotating Target Log (or Shattered Chunks)
      if (!game.logShattered) {
        game._renderRotatingTarget(ctx, pal);
      } else {
        game._renderShatteredChunks(ctx, pal);
      }

      // 4. In-Flight Active Knife
      if (game.activeKnife) {
        game._renderKnife(ctx, game.activeKnife.x, game.activeKnife.y, 0, pal);
      }

      // 5. Rest Knife Ready at Bottom
      if (game.knivesRemaining > 0 && !game.activeKnife && !game.finished) {
        game._renderKnife(ctx, game.knifeRestX, game.knifeRestY, 0, pal, true);
      }

      // 6. Deflected Knives
      for (const dk of game.deflectedKnives) {
        game._renderKnife(ctx, dk.x, dk.y, dk.rot, pal);
      }

      // 7. Particles & Floating Score Text
      game._renderParticles(ctx);
      game._renderFloatingText(ctx);

      // 8. Presentation Lifecycle Overlays (State A & State C)
      if (game.simTime < game.stateAPeriod) {
        game._renderStateAOverlay(ctx, pal);
      } else if (game.finished) {
        game._renderStateCOverlay(ctx, pal);
      }

      ctx.restore();
    }

  function _renderBackground(game, ctx, pal) {
      // Radial deep gradient
      const bgGrad = ctx.createRadialGradient(540, 960, 200, 540, 960, 1100);
      bgGrad.addColorStop(0, pal.bgGlow);
      bgGrad.addColorStop(1, pal.bg);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, game.width, game.height);

      // Subtle tech background grid dots
      ctx.fillStyle = pal.gridDot;
      const step = 80;
      for (let x = 40; x < game.width; x += step) {
        for (let y = 40; y < game.height; y += step) {
          ctx.beginPath();
          ctx.arc(x, y, 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

  function _renderHUD(game, ctx, pal) {
      // Top Navigation Card
      const cardX = 60;
      const cardY = 60;
      const cardW = 960;
      const cardH = 140;

      ctx.fillStyle = pal.cardBg;
      ctx.strokeStyle = pal.cardBorder;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, 20);
      ctx.fill();
      ctx.stroke();

      // Title & Game Identity
      ctx.fillStyle = pal.accentGold;
      ctx.font = '900 24px Inter, system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('🎯 KNIFE HIT · ASMR TRICK SHOT', cardX + 36, cardY + 48);

      // Knife Remaining Count Pills
      ctx.fillStyle = pal.textMuted;
      ctx.font = '700 18px Inter, sans-serif';
      ctx.fillText(`KNIVES: ${game.knivesLanded} / ${game.totalKnives}`, cardX + 36, cardY + 95);

      // Knives remaining visual stack
      const pillStartX = cardX + 240;
      const pillY = cardY + 78;
      for (let i = 0; i < game.totalKnives; i++) {
        const isLanded = i < game.knivesLanded;
        ctx.fillStyle = isLanded ? pal.accentGold : (pal.dark ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.12)');
        ctx.beginPath();
        ctx.roundRect(pillStartX + i * 28, pillY, 18, 22, 4);
        ctx.fill();
      }

      // Live Score on Right
      ctx.textAlign = 'right';
      ctx.fillStyle = pal.textMuted;
      ctx.font = '700 16px Inter, sans-serif';
      ctx.fillText('SCORE', cardX + cardW - 36, cardY + 46);

      ctx.fillStyle = pal.textMain;
      ctx.font = '950 44px Inter, sans-serif';
      ctx.fillText(game.score.toString(), cardX + cardW - 36, cardY + 98);
    }

  function _renderRotatingTarget(game, ctx, pal) {
      const cy = game.targetY + game.targetRecoilY;

      ctx.save();
      ctx.translate(game.targetX, cy);
      ctx.rotate(game.targetAngle);

      // Target Glow Shadow
      ctx.shadowColor = pal.logGlow;
      ctx.shadowBlur = 30;

      // 1. Outer Bark Rim
      ctx.fillStyle = pal.logBark;
      ctx.beginPath();
      ctx.arc(0, 0, game.targetRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      // 2. Main Wood Cross-Section
      ctx.fillStyle = pal.logWood;
      ctx.beginPath();
      ctx.arc(0, 0, game.targetRadius - 16, 0, Math.PI * 2);
      ctx.fill();

      // 3. Concentric Growth Rings
      ctx.strokeStyle = pal.logRings;
      ctx.lineWidth = 4;
      [0.32, 0.55, 0.76].forEach(ratio => {
        ctx.beginPath();
        ctx.arc(0, 0, (game.targetRadius - 16) * ratio, 0, Math.PI * 2);
        ctx.stroke();
      });

      // 4. Center Core Emblem
      ctx.fillStyle = pal.logCore;
      ctx.beginPath();
      ctx.arc(0, 0, 32, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = pal.guard;
      ctx.lineWidth = 3;
      ctx.stroke();

      // 5. Render Embedded Knives (spinning with log)
      for (const k of game.embeddedKnives) {
        ctx.save();
        ctx.rotate(k.relAngle);
        // Knife points outwards from perimeter
        game._renderKnife(ctx, 0, game.targetRadius - k.embedDepth, Math.PI, pal);
        ctx.restore();
      }

      // 6. Render Apples on perimeter
      for (const apple of game.apples) {
        if (!apple.sliced) {
          ctx.save();
          ctx.rotate(apple.relAngle);
          game._renderApple(ctx, 0, game.targetRadius + 18, pal);
          ctx.restore();
        }
      }

      ctx.restore();
    }

  function _renderKnife(game, ctx, x, y, rot = 0, pal, isReady = false) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);

      if (isReady) {
        // Poised pulse glow
        const pulse = Math.sin(game.simTime * 6) * 0.15 + 0.85;
        ctx.shadowColor = pal.accentGold;
        ctx.shadowBlur = 18 * pulse;
      }

      const w = 32;
      const bladeH = 88;
      const guardW = 46;
      const guardH = 10;
      const hiltH = 46;

      // 1. Blade Tip (Triangular steel point)
      ctx.fillStyle = pal.bladeFill;
      ctx.beginPath();
      ctx.moveTo(0, -bladeH);
      ctx.lineTo(w / 2, -guardH);
      ctx.lineTo(-w / 2, -guardH);
      ctx.closePath();
      ctx.fill();

      // Blade Spine Highlight (reflection line)
      ctx.fillStyle = pal.bladeHighlight;
      ctx.beginPath();
      ctx.moveTo(0, -bladeH);
      ctx.lineTo(0, -guardH);
      ctx.lineTo(-w / 2, -guardH);
      ctx.closePath();
      ctx.fill();

      // 2. Crossguard (Gold or brass)
      ctx.fillStyle = pal.guard;
      ctx.beginPath();
      ctx.roundRect(-guardW / 2, -guardH, guardW, guardH, 3);
      ctx.fill();

      // 3. Handle Grip
      ctx.fillStyle = pal.handle;
      ctx.beginPath();
      ctx.roundRect(-w / 3.5, 0, (w * 2) / 3.5, hiltH, 4);
      ctx.fill();

      // Grip wraps / ribbing
      ctx.strokeStyle = pal.guard;
      ctx.lineWidth = 2;
      for (let g = 8; g < hiltH; g += 10) {
        ctx.beginPath();
        ctx.moveTo(-w / 3.5, g);
        ctx.lineTo(w / 3.5, g);
        ctx.stroke();
      }

      // 4. Pommel
      ctx.fillStyle = pal.guard;
      ctx.beginPath();
      ctx.arc(0, hiltH + 4, 7, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

  function _renderApple(game, ctx, x, y, pal) {
      ctx.save();
      ctx.translate(x, y);

      // Red Apple Body
      ctx.fillStyle = '#ef4444';
      ctx.shadowColor = 'rgba(239, 68, 68, 0.4)';
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(-8, 0, 14, 0, Math.PI * 2);
      ctx.arc(8, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      // Apple Specular Highlight
      ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
      ctx.beginPath();
      ctx.arc(-6, -6, 4, 0, Math.PI * 2);
      ctx.fill();

      // Green Stem & Leaf
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.quadraticCurveTo(4, -20, 8, -22);
      ctx.stroke();

      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.ellipse(8, -20, 6, 3, Math.PI / 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

  function _renderShatteredChunks(game, ctx, pal) {
      for (const c of game.logChunks) {
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(c.rot);
        ctx.fillStyle = c.color;
        ctx.beginPath();
        ctx.arc(0, 0, c.radius, 0, Math.PI * 1.4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

  function _renderParticles(game, ctx) {
      for (const p of game.particles) {
        const alpha = Math.max(0, p.life / p.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

  function _renderFloatingText(game, ctx) {
      for (const t of game.floatingTexts) {
        const alpha = Math.max(0, t.life / t.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = t.color;
        ctx.font = '900 28px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(t.text, t.x, t.y);
        ctx.restore();
      }
    }

  function _renderStateAOverlay(game, ctx, pal) {
      const cardW = 860;
      const cardH = 240;
      const cardX = (game.width - cardW) / 2;
      const cardY = 1100;

      ctx.save();
      ctx.fillStyle = pal.cardBg;
      ctx.strokeStyle = pal.accentGold;
      ctx.lineWidth = 3;
      ctx.shadowColor = pal.accentGold;
      ctx.shadowBlur = 24;

      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, 20);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = pal.accentGold;
      ctx.font = '900 36px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🎯 TRICK SHOT CHALLENGE 🎯', 540, cardY + 70);

      ctx.fillStyle = pal.textMain;
      ctx.font = '700 24px Inter, sans-serif';
      ctx.fillText(`EMBED ALL ${game.totalKnives} BLADES WITHOUT CLASHING`, 540, cardY + 125);

      ctx.fillStyle = pal.textMuted;
      ctx.font = '600 20px Inter, sans-serif';
      ctx.fillText('PREDICT ROTATION · THREAD THE GAPS · SLICE APPLES', 540, cardY + 180);

      ctx.restore();
    }

  function _renderStateCOverlay(game, ctx, pal) {
      const cardW = 880;
      const cardH = 460;
      const cardX = (game.width - cardW) / 2;
      const cardY = (game.height - cardH) / 2;

      ctx.save();
      ctx.fillStyle = pal.cardBg;
      ctx.strokeStyle = pal.accentGold;
      ctx.lineWidth = 3;
      ctx.shadowColor = pal.accentGold;
      ctx.shadowBlur = 36;

      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, 24);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.font = '90px "Segoe UI Emoji", sans-serif';
      ctx.fillText(game.logShattered ? '🪵💥' : '🏆', 540, cardY + 120);

      ctx.fillStyle = pal.accentGold;
      ctx.font = '950 46px Inter, system-ui, sans-serif';
      ctx.fillText(game.logShattered ? 'TARGET SHATTERED!' : 'MATCH COMPLETE', 540, cardY + 190);

      ctx.fillStyle = pal.textMain;
      ctx.font = '800 26px Inter, sans-serif';
      ctx.fillText(`TOTAL SCORE: ${game.score} PTS · ${game.knivesLanded}/${game.totalKnives} EMBEDDED`, 540, cardY + 245);

      // Stats Pills
      const stats = [
        { label: 'ACCURACY', val: `${game.totalKnives > 0 ? ((game.knivesLanded / game.totalKnives) * 100).toFixed(0) : '0'}%` },
        { label: 'APPLES SLICED', val: game.applesSliced.toString() },
        { label: 'CLEAR TIME', val: `${(game.finishTime || game.simTime).toFixed(1)}s` }
      ];

      stats.forEach((s, idx) => {
        const bx = cardX + 70 + idx * 255;
        const by = cardY + 290;
        ctx.fillStyle = pal.dark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)';
        ctx.beginPath();
        ctx.roundRect(bx, by, 220, 85, 14);
        ctx.fill();

        ctx.fillStyle = pal.textMuted;
        ctx.font = '800 15px Inter, sans-serif';
        ctx.fillText(s.label, bx + 110, by + 30);

        ctx.fillStyle = pal.accentCyan;
        ctx.font = '950 30px Inter, sans-serif';
        ctx.fillText(s.val, bx + 110, by + 66);
      });

      ctx.fillStyle = pal.accentGold;
      ctx.font = '900 22px Inter, sans-serif';
      ctx.fillText('HYPNOTIC CADENCE · PRECISION TIMING ACHIEVED', 540, cardY + 420);

      ctx.restore();
    }
  return { render, _renderBackground, _renderHUD, _renderRotatingTarget, _renderKnife, _renderApple, _renderShatteredChunks, _renderParticles, _renderFloatingText, _renderStateAOverlay, _renderStateCOverlay };
});
