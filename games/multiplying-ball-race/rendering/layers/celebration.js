// Multiplying Ball Race - Celebration, Finish Line & Watermark Layer
// Renders collector trays, finish line, race progress bar, winner spotlight/reservoir aura,
// centered floating victory results rectangle box with AI match telemetry, and brand watermark.

function drawFinishLineAndProgress(renderer, engine) {
  const ctx = renderer.ctx;
  const w = renderer.width;
  const bottomY = engine.bottomY;
  const tok = renderer.getThemeTokens();

  // Collector trays at bottom
  for (const side of ['left', 'right']) {
    const lane = engine.lanes[side];
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(lane.minX + 8, bottomY - 55, lane.width - 16, 60, 12);
    ctx.fillStyle = tok.reservoir.trayBg;
    ctx.fill();
    ctx.strokeStyle = tok.reservoir.trayBorder;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
  }

  // Dashed finish line
  ctx.save();
  ctx.strokeStyle = tok.reservoir.finishLine;
  ctx.lineWidth = 2.0;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.moveTo(50, bottomY - 60);
  ctx.lineTo(520, bottomY - 60);
  ctx.moveTo(560, bottomY - 60);
  ctx.lineTo(1030, bottomY - 60);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Sleek progress bar at bottom edge
  const progress = Math.min(1.0, engine.simTime / (engine.durationSeconds || 20));
  const barY = 1888;
  const barH = 6;
  ctx.save();
  ctx.fillStyle = tok.reservoir.progressBg;
  ctx.fillRect(60, barY, w - 120, barH);

  const activeColor = engine.winner ? tok.celebration.gold : tok.text.gold;
  ctx.fillStyle = activeColor;
  ctx.shadowColor = activeColor;
  ctx.shadowBlur = 6;
  ctx.fillRect(60, barY, (w - 120) * progress, barH);
  ctx.restore();
}

function drawArenaCelebrationGlow(renderer, engine) {
  const ctx = renderer.ctx;
  const winner = engine.winner;
  if (!winner) return;
  const tok = renderer.getThemeTokens();

  ctx.save();
  ctx.globalAlpha = engine.winnerBannerAlpha;

  const isDraw = !!winner.isDraw || winner.side === 'draw';

  if (isDraw) {
    // Balanced highlight for both reservoir collector trays on draw
    for (const side of ['left', 'right']) {
      const lane = engine.lanes[side];
      if (lane) {
        ctx.strokeStyle = tok.scoreboard.statusActive;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(lane.minX + 8, engine.bottomY - 55, lane.width - 16, 60, 12);
        ctx.stroke();
      }
    }
    ctx.restore();
    return;
  }

  const winLane = engine.lanes[winner.side];
  const otherSide = winner.side === 'left' ? 'right' : 'left';
  const loseLane = engine.lanes[otherSide];
  const winTok = tok.lanes[winner.side] || tok.lanes.left;

  // 1. Subtle, elegant dimming veil over losing lane to direct focal attention
  if (loseLane) {
    ctx.fillStyle = renderer.theme === 'dark' ? 'rgba(0, 0, 0, 0.35)' : 'rgba(0, 0, 0, 0.12)';
    ctx.fillRect(loseLane.minX - 6, engine.topY, loseLane.width + 12, engine.trackHeight + 70);
  }

  // 2. Crisp, Professional Spotlight over Winning Chassis & Reservoir
  if (winLane) {
    const reservoirCenterX = winLane.minX + winLane.width / 2;
    const reservoirFloorY = engine.bottomY - 25;

    const winAura = ctx.createRadialGradient(
      reservoirCenterX,
      reservoirFloorY,
      15,
      reservoirCenterX,
      reservoirFloorY,
      220
    );
    winAura.addColorStop(0, winTok.glowColor);
    winAura.addColorStop(0.5, winTok.subtleBg || 'rgba(0,0,0,0)');
    winAura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = winAura;
    ctx.fillRect(winLane.minX - 20, engine.bottomY - 100, winLane.width + 40, 140);

    // Clean, refined team-accented outline around the winning lane chassis
    ctx.strokeStyle = tok.celebration.gold;
    ctx.lineWidth = 2.0;
    ctx.shadowColor = tok.celebration.gold;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.roundRect(winLane.minX, engine.topY, winLane.width, engine.trackHeight, 20);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Crisp metallic trim on reservoir collector tray
    ctx.strokeStyle = tok.reservoir.trayBorder;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(winLane.minX + 8, engine.bottomY - 55, winLane.width - 16, 60, 12);
    ctx.stroke();
  }

  ctx.restore();
}

// Generate dynamic contextual AI post-match analysis
function generateAIMatchInsight(engine, winner, isDraw, isLeftWin) {
  const leftLane = engine.lanes.left;
  const rightLane = engine.lanes.right;
  const leftBalls = leftLane.balls ? leftLane.balls.length : (leftLane.exactScore || 0);
  const rightBalls = rightLane.balls ? rightLane.balls.length : (rightLane.exactScore || 0);
  const isMath = !!engine.config.isMathShowdown;

  if (isDraw) {
    if (winner.isTimeout) {
      return 'AI TELEMETRY: Both algorithms demonstrated identical barrier throughput, reaching parity at match timeout.';
    }
    return 'AI TELEMETRY: Symmetrical momentum achieved. Both marble swarms breached final targets simultaneously.';
  }

  const winLane = isLeftWin ? leftLane : rightLane;
  const loseLane = isLeftWin ? rightLane : leftLane;
  const winBalls = isLeftWin ? leftBalls : rightBalls;
  const loseBalls = isLeftWin ? rightBalls : leftBalls;

  if (isMath) {
    const winFormula = winLane.formulaName || winLane.name || 'Function';
    const loseFormula = loseLane.formulaName || loseLane.name || 'Opponent';
    const winTime = (typeof winner.finishTime === 'number') ? `${winner.finishTime.toFixed(2)}s` : 'rapid time';
    return `AI ANALYSIS: ${winFormula} reached exponential runaway at Tier 3, delivering ${winBalls} balls into the reservoir at ${winTime} while ${loseFormula} held at Tier ${Math.min(6, loseLane.currentTier + 1)}.`;
  }

  // Underdog / Multiplier Challenge
  if (winLane.initialBalls < loseLane.initialBalls) {
    return `AI ANALYSIS: Underdog victory confirmed! Starting from ${winLane.initialBalls} vs ${loseLane.initialBalls} balls, compound multipliers generated ${winBalls} peak marbles to overwhelm the favorite.`;
  }

  return `AI ANALYSIS: Decisive swarm escalation observed. Dominant lane maintained +${Math.round(winBalls - loseBalls)} marble advantage through consecutive barrier thresholds.`;
}

function drawCelebration(renderer, engine) {
  const ctx = renderer.ctx;
  const w = renderer.width;
  const h = renderer.height;
  const winner = engine.winner;
  if (!winner) return;

  const alpha = Math.max(0, Math.min(1.0, engine.winnerBannerAlpha));
  if (alpha <= 0.01) return;

  ctx.save();
  ctx.globalAlpha = alpha;
  const tok = renderer.getThemeTokens();

  const leftLane = engine.lanes.left;
  const rightLane = engine.lanes.right;
  const isDraw = !!winner.isDraw || winner.side === 'draw';
  const isLeftWin = !isDraw && winner.side === 'left';
  const isRightWin = !isDraw && winner.side === 'right';

  const leftBalls = leftLane.balls ? leftLane.balls.length : (leftLane.exactScore || 0);
  const rightBalls = rightLane.balls ? rightLane.balls.length : (rightLane.exactScore || 0);
  const winnerTeamName = isDraw ? 'DRAW' : (isLeftWin ? 'PURPLE' : 'GREEN');

  // 1. Soft Ambient Arena Backdrop Dimming (Directs focus to the completion box)
  ctx.fillStyle = renderer.theme === 'dark' ? 'rgba(4, 7, 16, 0.72)' : 'rgba(235, 240, 248, 0.68)';
  ctx.fillRect(0, 0, w, h);

  // 2. Centered Floating Victory Results Rectangle Box
  const boxW = 880;
  const boxH = 590;
  const boxX = (w - boxW) / 2;
  const boxY = 560; // Perfectly centered in 1920 viewport

  // Smooth pop-in scale animation
  const scale = 0.94 + 0.06 * Math.min(1.0, alpha * 1.5);
  ctx.save();
  ctx.translate(w / 2, boxY + boxH / 2);
  ctx.scale(scale, scale);
  ctx.translate(-w / 2, -(boxY + boxH / 2));

  // Ambient Drop Shadow
  ctx.save();
  ctx.shadowColor = renderer.theme === 'dark' ? 'rgba(0, 0, 0, 0.75)' : 'rgba(15, 23, 42, 0.20)';
  ctx.shadowBlur = 36;
  ctx.shadowOffsetY = 16;
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, 24);
  ctx.fillStyle = renderer.theme === 'dark' ? 'rgba(11, 16, 28, 0.96)' : 'rgba(255, 255, 255, 0.97)';
  ctx.fill();
  ctx.restore();

  // Glass Container Fill & Border
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, 24);
  ctx.fillStyle = renderer.theme === 'dark' ? 'rgba(11, 16, 28, 0.96)' : 'rgba(255, 255, 255, 0.97)';
  ctx.fill();

  const borderColor = isDraw
    ? tok.scoreboard.statusActive
    : (isLeftWin ? tok.lanes.left.color : tok.celebration.gold);
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1.8;
  ctx.shadowColor = borderColor;
  ctx.shadowBlur = 12;
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Specular Top Sheen Sweep
  const sheenProgress = Math.min(1.0, alpha * 1.4);
  const sheenX = boxX - 100 + sheenProgress * (boxW + 200);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, 24);
  ctx.clip();
  const sheenGrad = ctx.createLinearGradient(sheenX - 60, boxY, sheenX + 60, boxY + boxH);
  sheenGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
  sheenGrad.addColorStop(0.5, renderer.theme === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.03)');
  sheenGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = sheenGrad;
  ctx.fillRect(sheenX - 80, boxY, 160, boxH);
  ctx.restore();

  // -------------------------------------------------------------
  // Section A: Top Header & Championship Announcement (boxY + 24 to boxY + 80)
  // -------------------------------------------------------------
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  let titleBadgeText;
  let titleBadgeColor;
  if (isDraw) {
    titleBadgeText = '⚖️ OFFICIAL DRAW · MATCH TIED';
    titleBadgeColor = tok.scoreboard.statusActive;
  } else {
    titleBadgeText = `👑 VICTORY · ${winnerTeamName} TEAM CHAMPION`;
    titleBadgeColor = tok.celebration.gold;
  }

  ctx.font = '900 28px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = titleBadgeColor;
  ctx.shadowColor = titleBadgeColor;
  ctx.shadowBlur = 8;
  ctx.fillText(titleBadgeText, w / 2, boxY + 44);
  ctx.shadowBlur = 0;

  // Deciding Condition Headline Pill
  let decidingReason = '';
  if (winner.decidingReason && typeof winner.decidingReason === 'string') {
    decidingReason = winner.decidingReason.trim();
  } else if (winner.condition && typeof winner.condition === 'string') {
    decidingReason = winner.condition.trim();
  } else if (engine.result && engine.result.decidingReason) {
    decidingReason = String(engine.result.decidingReason).trim();
  } else if (engine.config && engine.config.decidingReason) {
    decidingReason = String(engine.config.decidingReason).trim();
  }

  if (!decidingReason) {
    const totalTiers = (leftLane.tiles && leftLane.tiles.length) || 6;
    if (isDraw) {
      decidingReason = winner.isTimeout ? 'EQUAL TIER PROGRESS AT TIMEOUT' : 'SIMULTANEOUS FINISH IN RESERVOIR';
    } else if (typeof winner.finishTime === 'number' && !winner.isTimeout) {
      decidingReason = `FIRST TO SHATTER ALL ${totalTiers} TARGETS (${winner.finishTime.toFixed(2)}s)`;
    } else if (winner.isTimeout) {
      decidingReason = 'DECIDED ON TIEBREAKER HP AT MATCH TIMEOUT';
    } else {
      decidingReason = 'TARGET BARRIERS CLEARED · RESERVOIR REACHED';
    }
  }

  // Pill styling
  const decPillW = Math.min(boxW - 60, Math.max(340, ctx.measureText(decidingReason).width + 36));
  const decPillH = 28;
  const decPillX = w / 2 - decPillW / 2;
  const decPillY = boxY + 74;

  ctx.beginPath();
  ctx.roundRect(decPillX, decPillY, decPillW, decPillH, 14);
  ctx.fillStyle = renderer.theme === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.05)';
  ctx.fill();
  ctx.strokeStyle = tok.celebration.cardBorder;
  ctx.lineWidth = 1.0;
  ctx.stroke();

  ctx.font = '800 12px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = tok.celebration.headline;
  ctx.fillText(decidingReason, w / 2, decPillY + decPillH / 2);
  ctx.restore();

  // -------------------------------------------------------------
  // Section B: Side-by-Side Team Stat Cards (boxY + 116 to boxY + 346)
  // -------------------------------------------------------------
  const teamCardW = 395;
  const teamCardH = 205;
  const teamCardY = boxY + 116;

  // Left Team Card (Purple)
  const leftCardX = boxX + 30;
  drawTeamResultCard(
    ctx, renderer, leftLane, leftCardX, teamCardY, teamCardW, teamCardH,
    'PURPLE', leftBalls, isLeftWin, isDraw, tok
  );

  // Right Team Card (Green)
  const rightCardX = boxX + boxW - 30 - teamCardW;
  drawTeamResultCard(
    ctx, renderer, rightLane, rightCardX, teamCardY, teamCardW, teamCardH,
    'GREEN', rightBalls, isRightWin, isDraw, tok
  );

  // -------------------------------------------------------------
  // Section C: AI Match Telemetry & Insight Console (boxY + 338 to boxY + 490)
  // -------------------------------------------------------------
  const aiBoxX = boxX + 30;
  const aiBoxY = boxY + 338;
  const aiBoxW = boxW - 60;
  const aiBoxH = 138;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(aiBoxX, aiBoxY, aiBoxW, aiBoxH, 14);
  ctx.fillStyle = renderer.theme === 'dark' ? 'rgba(7, 12, 22, 0.85)' : 'rgba(241, 245, 249, 0.90)';
  ctx.fill();
  ctx.strokeStyle = renderer.theme === 'dark' ? 'rgba(56, 189, 248, 0.35)' : 'rgba(2, 132, 199, 0.30)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // AI Header Tag
  ctx.beginPath();
  ctx.roundRect(aiBoxX + 16, aiBoxY + 14, 185, 22, 6);
  ctx.fillStyle = renderer.theme === 'dark' ? 'rgba(56, 189, 248, 0.15)' : 'rgba(2, 132, 199, 0.12)';
  ctx.fill();

  ctx.font = '800 11px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = renderer.theme === 'dark' ? '#38bdf8' : '#0284c7';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('🤖 AI MATCH TELEMETRY', aiBoxX + 16 + 92, aiBoxY + 25);

  // AI Insight Text
  const aiInsight = generateAIMatchInsight(engine, winner, isDraw, isLeftWin);
  ctx.font = '600 14px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = renderer.theme === 'dark' ? '#e2e8f0' : '#1e293b';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  // Multi-line wrap inside the AI box
  wrapText(ctx, aiInsight, aiBoxX + 20, aiBoxY + 48, aiBoxW - 40, 22);

  // Micro telemetry tags at bottom of AI box
  const tDuration = (typeof winner.finishTime === 'number' ? winner.finishTime : engine.simTime).toFixed(2);
  const totalEvents = engine.events ? engine.events.length : 0;
  ctx.font = '700 11px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = renderer.theme === 'dark' ? '#94a3b8' : '#64748b';
  ctx.fillText(`ELAPSED: ${tDuration}s   ·   AUDIO-PHYSICS EVENTS: ${totalEvents}   ·   60 FPS SYNCHRONIZED`, aiBoxX + 20, aiBoxY + aiBoxH - 22);
  ctx.restore();

  // -------------------------------------------------------------
  // Section D: Footer Bar & Replay Cue (boxY + 494 to boxY + 570)
  // -------------------------------------------------------------
  ctx.save();
  const footerY = boxY + boxH - 60;

  // Horizontal hairline
  ctx.beginPath();
  ctx.moveTo(boxX + 30, footerY);
  ctx.lineTo(boxX + boxW - 30, footerY);
  ctx.strokeStyle = tok.celebration.divider;
  ctx.lineWidth = 1.0;
  ctx.stroke();

  // Left Brand Text
  ctx.font = '800 13px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = tok.celebration.statLabel;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('⚡ BURSTPOINT ARCADE SIMULATION', boxX + 35, footerY + 30);

  // Right Replay Cue Pill
  const replayPillW = 120;
  const replayPillH = 28;
  const replayPillX = boxX + boxW - 35 - replayPillW;
  const replayPillY = footerY + 16;

  ctx.beginPath();
  ctx.roundRect(replayPillX, replayPillY, replayPillW, replayPillH, 8);
  ctx.fillStyle = renderer.theme === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)';
  ctx.fill();
  ctx.strokeStyle = tok.celebration.cardBorder;
  ctx.lineWidth = 1.0;
  ctx.stroke();

  ctx.font = '800 12px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = tok.celebration.statNumber;
  ctx.textAlign = 'center';
  ctx.fillText('REPLAY ↻', replayPillX + replayPillW / 2, replayPillY + replayPillH / 2);
  ctx.restore();

  ctx.restore(); // end scale
  ctx.restore(); // end alpha
}

// Helper to draw an individual team's result card inside the victory modal
function drawTeamResultCard(ctx, renderer, lane, x, y, w, h, teamName, ballCount, isWinner, isDraw, tok) {
  ctx.save();
  const laneTok = tok.lanes[lane.side] || tok.lanes.left;

  // Background
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 16);
  ctx.fillStyle = isWinner
    ? (renderer.theme === 'dark' ? 'rgba(24, 32, 54, 0.95)' : 'rgba(248, 250, 252, 0.98)')
    : (renderer.theme === 'dark' ? 'rgba(15, 20, 34, 0.88)' : 'rgba(241, 245, 249, 0.92)');
  ctx.fill();

  // Border & Glow
  const cardBorder = isWinner
    ? tok.celebration.gold
    : (isDraw ? tok.scoreboard.statusActive : tok.scoreboard.cardBorder);
  ctx.strokeStyle = cardBorder;
  ctx.lineWidth = isWinner ? 2.0 : 1.0;
  if (isWinner) {
    ctx.shadowColor = tok.celebration.gold;
    ctx.shadowBlur = 10;
  }
  ctx.stroke();
  ctx.shadowBlur = 0;

  // 1. Top Row: Team Name & Formula Pill (left) + Placement Badge (right)
  const ruleName = lane.ruleLabel || lane.formulaName || (lane.side === 'left' ? '×2' : '+8');
  ctx.beginPath();
  ctx.roundRect(x + 14, y + 14, 150, 24, 12);
  ctx.fillStyle = renderer.theme === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)';
  ctx.fill();
  ctx.strokeStyle = laneTok.color;
  ctx.lineWidth = 1.0;
  ctx.stroke();

  ctx.font = '800 12px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = laneTok.color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${teamName} · ${ruleName}`, x + 14 + 75, y + 26);

  // Placement Badge
  let badgeText = '';
  let badgeColor = tok.scoreboard.metaPillText;
  let badgeBg = renderer.theme === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.05)';

  if (isDraw) {
    badgeText = '⚖️ DRAW';
    badgeColor = tok.scoreboard.statusActive;
  } else if (isWinner) {
    badgeText = '🏆 1st PLACE';
    badgeColor = tok.celebration.gold;
    badgeBg = renderer.theme === 'dark' ? 'rgba(255, 215, 0, 0.15)' : 'rgba(217, 119, 6, 0.12)';
  } else {
    badgeText = '2nd PLACE';
  }

  const badgeW = 95;
  ctx.beginPath();
  ctx.roundRect(x + w - 14 - badgeW, y + 14, badgeW, 24, 12);
  ctx.fillStyle = badgeBg;
  ctx.fill();
  ctx.strokeStyle = isWinner ? tok.celebration.gold : tok.scoreboard.cardBorder;
  ctx.lineWidth = 0.8;
  ctx.stroke();

  ctx.font = '800 11px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = badgeColor;
  ctx.fillText(badgeText, x + w - 14 - badgeW / 2, y + 26);

  // 2. Middle Row: Big Final Marble Count
  ctx.font = '950 48px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = isWinner ? tok.celebration.statNumber : tok.scoreboard.numberColor;
  if (isWinner) {
    ctx.shadowColor = laneTok.color;
    ctx.shadowBlur = 8;
  }
  ctx.textAlign = 'left';
  ctx.fillText(ballCount.toLocaleString(), x + 20, y + 92);
  ctx.shadowBlur = 0;

  ctx.font = '700 11px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = tok.scoreboard.labelColor;
  ctx.fillText('FINAL MARBLES IN ARENA', x + 22, y + 128);

  // 3. Bottom Row: Tiers Cleared + Initial Balls
  const totalTiers = (lane.tiles && lane.tiles.length) || 6;
  const currentTier = Math.min(totalTiers, (lane.currentTier || 0) + (lane.reachedBottom ? 0 : 1));
  const startCount = lane.initialBalls || 1;

  ctx.font = '800 12px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = isWinner ? tok.celebration.gold : tok.scoreboard.metaPillText;
  ctx.fillText(`TIERS: ${currentTier} / ${totalTiers} CLEARED`, x + 20, y + 168);

  ctx.font = '700 11px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = tok.scoreboard.metaPillText;
  ctx.textAlign = 'right';
  ctx.fillText(`START: ${startCount}`, x + w - 20, y + 168);

  ctx.restore();
}

// Text word wrap helper
function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  let curY = y;

  for (let n = 0; n < words.length; n++) {
    const testLine = line + words[n] + ' ';
    const metrics = ctx.measureText(testLine);
    if (metrics.width > maxWidth && n > 0) {
      ctx.fillText(line.trim(), x, curY);
      line = words[n] + ' ';
      curY += lineHeight;
    } else {
      line = testLine;
    }
  }
  ctx.fillText(line.trim(), x, curY);
}

function drawWinnerBanner(renderer, engine) {
  drawCelebration(renderer, engine);
}

function drawWatermark(renderer) {
  const ctx = renderer.ctx;
  const tok = renderer.getThemeTokens();
  ctx.save();
  ctx.font = '800 13px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = tok.watermark;
  ctx.textAlign = 'center';
  ctx.fillText('BURSTPOINT · ARCADE SIMULATION', renderer.width / 2, 1905);
  ctx.restore();
}

if (typeof window !== 'undefined') {
  window.drawFinishLineAndProgress = drawFinishLineAndProgress;
  window.drawArenaCelebrationGlow = drawArenaCelebrationGlow;
  window.drawCelebration = drawCelebration;
  window.drawWinnerBanner = drawWinnerBanner;
  window.drawWatermark = drawWatermark;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    drawFinishLineAndProgress,
    drawArenaCelebrationGlow,
    drawCelebration,
    drawWinnerBanner,
    drawWatermark
  };
}
