// Presentation only: receives the authoritative game state; never owns physics.
(function(root,factory){
  if(typeof module==='object'&&module.exports) module.exports=factory;
  else root.createSuikaArt=factory;
})(typeof globalThis!=='undefined'?globalThis:this,function(dependencies){
  'use strict';
  const { THEMES, FRUIT_TIERS }=dependencies;
  function render(game, ctx, options = {}) {
      const pal = THEMES[game.theme] || THEMES.dark_arcade;

      // 1. Fullscreen Background
      ctx.fillStyle = pal.bg;
      ctx.fillRect(0, 0, 1080, 1920);

      // Subtle Background Grid Dots
      ctx.fillStyle = pal.gridDot;
      for (let y = 30; y < 1920; y += 48) {
        for (let x = 30; x < 1080; x += 48) {
          ctx.beginPath();
          ctx.arc(x, y, 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 2. State A (Opening Hook: 0s to 1.8s) or State B (Live Broadcast Header)
      if (game.simTime < 1.8) {
        game._renderStateA_MatchIntro(ctx, pal);
      } else {
        game._renderStateB_LiveHeader(ctx, pal);
      }

      // 3. Central Glass Jar Container
      game._renderGlassJar(ctx, pal);

      // 4. Settled Fruit Spheres
      for (const f of game.fruits) {
        game._drawFruit(ctx, f.x, f.y, f.radius, f.tier, pal);
      }

      // 5. Dropper Mechanism & Active Fruit
      game._renderDropper(ctx, pal);

      // 6. Burst Particles & Floating Score Text
      for (const p of game.particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.alpha);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      for (const s of game.floatingScores) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, s.alpha);
        ctx.fillStyle = s.color;
        ctx.font = '900 32px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(s.text, s.x, s.y);
        ctx.restore();
      }

      // 7. Right-Side Fruit Evolution Ladder (Visual Guide)
      game._renderEvolutionLadder(ctx, pal);

      // 8. State C: Decisive Victory Climax Card
      if (game.finished) {
        game._renderStateC_VictoryCard(ctx, pal);
      }
    }

  function _renderStateA_MatchIntro(game, ctx, pal) {
      const top = 60;
      const cardW = 960;
      const cardH = 260;
      const cardX = (1080 - cardW) / 2;

      ctx.save();
      ctx.fillStyle = pal.cardBg;
      ctx.shadowColor = pal.jarGlow;
      ctx.shadowBlur = 24;
      ctx.beginPath();
      ctx.roundRect(cardX, top, cardW, cardH, 20);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = pal.cardBorder;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(cardX, top, cardW, cardH, 20);
      ctx.stroke();

      // Title
      ctx.fillStyle = pal.accentCyan;
      ctx.font = '950 32px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(game.title.toUpperCase(), 540, top + 52);

      // Hook Question
      ctx.fillStyle = pal.accentGold;
      ctx.font = '800 22px Inter, system-ui, sans-serif';
      ctx.fillText('⚡ CAN SLOW & STEADY MERGE THE WATERMELON? ⚡', 540, top + 94);

      // Target Badge
      const targetConfig = FRUIT_TIERS[game.targetTier];
      ctx.fillStyle = pal.dark ? '#1a2238' : '#f1f5f9';
      ctx.beginPath();
      ctx.roundRect(540 - 240, top + 120, 480, 56, 12);
      ctx.fill();

      ctx.fillStyle = pal.textMain;
      ctx.font = '700 22px Inter, system-ui, sans-serif';
      ctx.fillText(`TARGET: ${targetConfig.emoji} ${targetConfig.name.toUpperCase()} · ${game.targetScore} PTS`, 540, top + 156);

      // Action Transition
      ctx.fillStyle = pal.accentGreen;
      ctx.font = '900 24px Inter, system-ui, sans-serif';
      ctx.fillText('MAKE YOUR PREDICTION · MATCH STARTS NOW', 540, top + 224);
    }

  function _renderStateB_LiveHeader(game, ctx, pal) {
      const top = 50;
      const cardW = 960;
      const cardH = 170;
      const cardX = (1080 - cardW) / 2;

      ctx.save();
      ctx.fillStyle = pal.cardBg;
      ctx.shadowColor = pal.jarGlow;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.roundRect(cardX, top, cardW, cardH, 16);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = pal.cardBorder;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(cardX, top, cardW, cardH, 16);
      ctx.stroke();

      // 4 Scoreboard Stats
      const colW = cardW / 4;
      const stats = [
        { label: 'SCORE', val: game.score.toString(), color: pal.accentCyan },
        { label: 'HIGHEST', val: `${FRUIT_TIERS[game.highestTier].emoji} ${FRUIT_TIERS[game.highestTier].name}`, color: pal.accentGold },
        { label: 'NEXT FRUIT', val: `${FRUIT_TIERS[game.nextFruitTier].emoji} ${FRUIT_TIERS[game.nextFruitTier].name}`, color: pal.accentGreen },
        { label: 'MERGES', val: game.mergesCount.toString(), color: pal.textMain }
      ];

      stats.forEach((s, i) => {
        const cx = cardX + (i + 0.5) * colW;
        ctx.fillStyle = pal.textMuted;
        ctx.font = '800 16px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(s.label, cx, top + 42);

        ctx.fillStyle = s.color;
        ctx.font = '900 28px Inter, system-ui, sans-serif';
        ctx.fillText(s.val, cx, top + 86);
      });

      // Target Progress Bar
      const progRatio = Math.min(1.0, Math.max(game.highestTier / game.targetTier, game.score / game.targetScore));
      const barW = cardW - 60;
      const barH = 14;
      const barX = cardX + 30;
      const barY = top + 130;

      ctx.fillStyle = pal.dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)';
      ctx.beginPath();
      ctx.roundRect(barX, barY, barW, barH, 7);
      ctx.fill();

      ctx.fillStyle = pal.accentCyan;
      ctx.beginPath();
      ctx.roundRect(barX, barY, barW * progRatio, barH, 7);
      ctx.fill();
    }

  function _renderGlassJar(game, ctx, pal) {
      // Container Glass Body
      ctx.save();
      ctx.fillStyle = pal.jarBg;
      ctx.shadowColor = pal.jarGlow;
      ctx.shadowBlur = pal.dark ? 28 : 14;
      ctx.beginPath();
      ctx.roundRect(game.jarX, game.jarY, game.jarWidth, game.jarHeight, 20);
      ctx.fill();
      ctx.restore();

      // Glass Border Walls
      ctx.strokeStyle = pal.jarBorder;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(game.jarX, game.jarY, game.jarWidth, game.jarHeight, 20);
      ctx.stroke();

      // Pulsing Danger Line
      const pulseAlpha = 0.4 + 0.3 * Math.sin(game.simTime * 6);
      ctx.save();
      ctx.strokeStyle = pal.dangerLine;
      ctx.globalAlpha = pulseAlpha;
      ctx.lineWidth = 3;
      ctx.setLineDash([12, 8]);
      ctx.beginPath();
      ctx.moveTo(game.jarX + 10, game.dangerLineY);
      ctx.lineTo(game.jarX + game.jarWidth - 10, game.dangerLineY);
      ctx.stroke();

      ctx.fillStyle = pal.dangerLine;
      ctx.font = '800 16px Inter, system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('⚠️ DANGER LINE', game.jarX + game.jarWidth - 20, game.dangerLineY - 10);
      ctx.restore();
    }

  function _drawFruit(game, ctx, x, y, radius, tier, pal) {
      const fConfig = FRUIT_TIERS[tier];

      ctx.save();
      // Outer 3D radial gradient
      const grad = ctx.createRadialGradient(
        x - radius * 0.35, y - radius * 0.35, radius * 0.1,
        x, y, radius
      );
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.3, fConfig.color);
      grad.addColorStop(1.0, fConfig.glow);

      ctx.fillStyle = grad;
      ctx.shadowColor = pal.dark ? fConfig.glow : 'rgba(0,0,0,0.18)';
      ctx.shadowBlur = pal.dark ? 16 : 8;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Fruit Specular Highlight
      ctx.save();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.beginPath();
      ctx.ellipse(x - radius * 0.3, y - radius * 0.35, radius * 0.28, radius * 0.16, -Math.PI / 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Centered Emoji Icon
      ctx.font = `${Math.round(radius * 0.95)}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(fConfig.emoji, x, y + 2);
    }

  function _renderDropper(game, ctx, pal) {
      // Guide Line from Dropper down to Container
      ctx.save();
      ctx.strokeStyle = pal.dark ? 'rgba(0, 240, 255, 0.3)' : 'rgba(2, 132, 199, 0.3)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(game.dropperX, game.spawnY + 30);
      ctx.lineTo(game.dropperX, game.jarY + game.jarHeight);
      ctx.stroke();
      ctx.restore();

      // Dropper Rail / Arrow Indicator
      ctx.fillStyle = pal.accentCyan;
      ctx.beginPath();
      ctx.moveTo(game.dropperX - 14, game.spawnY - 35);
      ctx.lineTo(game.dropperX + 14, game.spawnY - 35);
      ctx.lineTo(game.dropperX, game.spawnY - 15);
      ctx.closePath();
      ctx.fill();

      // Ready Fruit in Dropper Slot
      if (game.currentDropperFruit) {
        const fConfig = FRUIT_TIERS[game.currentDropperFruit.tier];
        game._drawFruit(ctx, game.dropperX, game.spawnY, fConfig.radius, game.currentDropperFruit.tier, pal);
      }
    }

  function _renderEvolutionLadder(game, ctx, pal) {
      const startX = game.jarX + game.jarWidth + 20;
      const startY = game.jarY + 60;
      const stepY = 100;

      ctx.fillStyle = pal.textMuted;
      ctx.font = '800 16px Inter, system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('EVOLUTION', startX, startY - 20);

      // Draw ladder items from current tier upward
      const maxDisplay = Math.min(FRUIT_TIERS.length, 11);
      for (let i = 0; i < maxDisplay; i++) {
        const f = FRUIT_TIERS[i];
        const y = startY + i * stepY;
        const isCurrent = i === game.highestTier;

        ctx.save();
        if (isCurrent) {
          ctx.fillStyle = pal.dark ? 'rgba(0, 240, 255, 0.18)' : 'rgba(2, 132, 199, 0.14)';
          ctx.beginPath();
          ctx.roundRect(startX - 6, y - 22, 130, 44, 8);
          ctx.fill();
        }

        ctx.font = '28px "Segoe UI Emoji", sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(f.emoji, startX, y);

        ctx.fillStyle = isCurrent ? pal.accentCyan : (i < game.highestTier ? pal.textMain : pal.textMuted);
        ctx.font = isCurrent ? '900 16px Inter, sans-serif' : '700 14px Inter, sans-serif';
        ctx.fillText(f.name, startX + 38, y);
        ctx.restore();
      }
    }

  function _renderStateC_VictoryCard(game, ctx, pal) {
      ctx.save();
      // Backdrop Dimmer
      ctx.fillStyle = pal.dark ? 'rgba(5, 8, 18, 0.88)' : 'rgba(240, 244, 255, 0.88)';
      ctx.fillRect(0, 0, 1080, 1920);

      const topFruit = FRUIT_TIERS[game.highestTier];
      const cardW = 900;
      const cardH = 580;
      const cardX = (1080 - cardW) / 2;
      const cardY = (1920 - cardH) / 2;

      // Glowing Victory Box
      ctx.fillStyle = pal.cardBg;
      ctx.shadowColor = topFruit.glow;
      ctx.shadowBlur = 40;
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, 24);
      ctx.fill();

      ctx.strokeStyle = topFruit.glow;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, 24);
      ctx.stroke();

      // Huge Fruit Emoji
      ctx.font = '100px "Segoe UI Emoji", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(topFruit.emoji, 540, cardY + 130);

      // Winner Announcement
      ctx.fillStyle = topFruit.glow;
      ctx.font = '950 48px Inter, system-ui, sans-serif';
      ctx.fillText(game.finishReason === 'TARGET_OBJECTIVE_ACHIEVED' ? '🍉 TARGET ACHIEVED! 🍉' : game.finishReason === 'CONTAINER_OVERFLOW' ? 'CONTAINER OVERFLOW' : 'MATCH COMPLETE', 540, cardY + 210);

      ctx.fillStyle = pal.textMain;
      ctx.font = '800 32px Inter, system-ui, sans-serif';
      ctx.fillText(`HIGHEST FRUIT: ${topFruit.name.toUpperCase()}`, 540, cardY + 265);

      // Score and Merges Badges
      const stats = [
        { label: 'FINAL SCORE', val: game.score.toString() },
        { label: 'TOTAL MERGES', val: game.mergesCount.toString() },
        { label: 'SURVIVAL TIME', val: `${(game.finishTime || game.simTime).toFixed(1)}s` }
      ];

      stats.forEach((s, idx) => {
        const bx = cardX + 80 + idx * 260;
        const by = cardY + 320;
        ctx.fillStyle = pal.dark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)';
        ctx.beginPath();
        ctx.roundRect(bx, by, 220, 90, 14);
        ctx.fill();

        ctx.fillStyle = pal.textMuted;
        ctx.font = '800 16px Inter, sans-serif';
        ctx.fillText(s.label, bx + 110, by + 34);

        ctx.fillStyle = pal.accentCyan;
        ctx.font = '950 32px Inter, sans-serif';
        ctx.fillText(s.val, bx + 110, by + 72);
      });

      // Decisive Status Message
      ctx.fillStyle = pal.accentGold;
      ctx.font = '900 24px Inter, system-ui, sans-serif';
      ctx.fillText(game.finishReason === 'CONTAINER_OVERFLOW'
        ? 'CONTAINER DANGER LINE EXCEEDED · AMAZING RUN!'
        : 'SLOW & STEADY PRECISION CREATED THE MASTERPIECE!',
        540, cardY + 470
      );

      ctx.restore();
    }
  return { render, _renderStateA_MatchIntro, _renderStateB_LiveHeader, _renderGlassJar, _drawFruit, _renderDropper, _renderEvolutionLadder, _renderStateC_VictoryCard };
});
