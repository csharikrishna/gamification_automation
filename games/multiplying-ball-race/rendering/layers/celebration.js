// Multiplying Ball Race - Celebration & Finish Line Layer
// Minimal, clean, premium arcade victory results presentation.
// Prioritizes winner, final comparable scores, and actual deciding condition. Zero clutter.

function drawFinishLineAndProgress(renderer, engine) {
  const ctx = renderer.ctx;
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

  // Subtle dimming over losing lane
  if (loseLane) {
    ctx.fillStyle = renderer.theme === 'dark' ? 'rgba(0, 0, 0, 0.35)' : 'rgba(0, 0, 0, 0.12)';
    ctx.fillRect(loseLane.minX - 6, engine.topY, loseLane.width + 12, engine.trackHeight + 70);
  }

  // Spotlight over winning reservoir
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

    // Clean outline around winning lane
    ctx.strokeStyle = tok.celebration.gold;
    ctx.lineWidth = 2.0;
    ctx.shadowColor = tok.celebration.gold;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.roundRect(winLane.minX, engine.topY, winLane.width, engine.trackHeight, 20);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Trim on reservoir collector tray
    ctx.strokeStyle = tok.reservoir.trayBorder;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(winLane.minX + 8, engine.bottomY - 55, winLane.width - 16, 60, 12);
    ctx.stroke();
  }

  ctx.restore();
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

  const leftBalls = leftLane.balls ? leftLane.balls.length : 0;
  const rightBalls = rightLane.balls ? rightLane.balls.length : 0;
  const winnerTeamName = isDraw ? 'DRAW' : (isLeftWin ? 'PURPLE' : 'GREEN');

  // 1. Soft Ambient Backdrop Dimming
  ctx.fillStyle = renderer.theme === 'dark' ? 'rgba(4, 7, 16, 0.70)' : 'rgba(235, 240, 248, 0.65)';
  ctx.fillRect(0, 0, w, h);

  // 2. Centered Floating Victory Results Rectangle Box (Compact 820x350)
  const boxW = 820;
  const boxH = 350;
  const boxX = (w - boxW) / 2;
  const boxY = 660;

  // Smooth pop-in scale
  const scale = 0.95 + 0.05 * Math.min(1.0, alpha * 1.5);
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
  ctx.roundRect(boxX, boxY, boxW, boxH, 20);
  ctx.fillStyle = renderer.theme === 'dark' ? 'rgba(11, 16, 28, 0.96)' : 'rgba(255, 255, 255, 0.97)';
  ctx.fill();
  ctx.restore();

  // Glass Container Fill & Border
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, 20);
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

  // -------------------------------------------------------------
  // Section A: Top Header & Deciding Headline (boxY + 22 to boxY + 76)
  // -------------------------------------------------------------
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  let titleBadgeText;
  let titleBadgeColor;
  if (isDraw) {
    titleBadgeText = 'OFFICIAL DRAW · MATCH TIED';
    titleBadgeColor = tok.scoreboard.statusActive;
  } else {
    titleBadgeText = `👑 ${winnerTeamName} TEAM WINS 👑`;
    titleBadgeColor = tok.celebration.gold;
  }

  ctx.font = '900 30px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = titleBadgeColor;
  ctx.shadowColor = titleBadgeColor;
  ctx.shadowBlur = 8;
  ctx.fillText(titleBadgeText, w / 2, boxY + 40);
  ctx.shadowBlur = 0;

  // Deciding Condition Headline
  let decidingReason = '';
  if (isDraw) {
    decidingReason = 'SIMULTANEOUS FINISH IN RESERVOIR';
  } else if (typeof winner.finishTime === 'number' && !winner.isTimeout) {
    decidingReason = `SMASHED ALL 6 GATES FIRST IN ${winner.finishTime.toFixed(1)}s`;
  } else {
    decidingReason = 'MOST MARBLES AT FINISH';
  }

  ctx.font = '800 13px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = tok.celebration.headline;
  ctx.fillText(decidingReason, w / 2, boxY + 72);
  ctx.restore();

  // Horizontal Hairline Divider
  ctx.beginPath();
  ctx.moveTo(boxX + 24, boxY + 94);
  ctx.lineTo(boxX + boxW - 24, boxY + 94);
  ctx.strokeStyle = tok.celebration.divider;
  ctx.lineWidth = 1.0;
  ctx.stroke();

  // -------------------------------------------------------------
  // Section B: Side-by-Side Final Comparable Scores (boxY + 110 to boxY + 285)
  // -------------------------------------------------------------
  const teamCardW = 365;
  const teamCardH = 175;
  const teamCardY = boxY + 110;

  // Left Card (Purple)
  drawSimpleResultCard(
    ctx, renderer, leftLane, boxX + 24, teamCardY, teamCardW, teamCardH,
    'PURPLE', leftBalls, isLeftWin, isDraw, tok
  );

  // Right Card (Green)
  drawSimpleResultCard(
    ctx, renderer, rightLane, boxX + boxW - 24 - teamCardW, teamCardY, teamCardW, teamCardH,
    'GREEN', rightBalls, isRightWin, isDraw, tok
  );

  // -------------------------------------------------------------
  // Section C: Footer Bar (boxY + 300 to boxY + 338)
  // -------------------------------------------------------------
  ctx.save();
  const footerY = boxY + boxH - 42;

  // Horizontal hairline
  ctx.beginPath();
  ctx.moveTo(boxX + 24, footerY);
  ctx.lineTo(boxX + boxW - 24, footerY);
  ctx.strokeStyle = tok.celebration.divider;
  ctx.lineWidth = 1.0;
  ctx.stroke();

  // Left: Single Clean Brand Touch
  ctx.font = '800 12px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = tok.celebration.statLabel;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('BURSTPOINT ARCADE', boxX + 30, footerY + 22);

  // Right: Replay Cue
  const replayW = 100;
  const replayH = 24;
  const replayX = boxX + boxW - 30 - replayW;
  const replayY = footerY + 10;

  ctx.beginPath();
  ctx.roundRect(replayX, replayY, replayW, replayH, 6);
  ctx.fillStyle = renderer.theme === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)';
  ctx.fill();
  ctx.strokeStyle = tok.celebration.cardBorder;
  ctx.lineWidth = 1.0;
  ctx.stroke();

  ctx.font = '800 11px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = tok.celebration.statNumber;
  ctx.textAlign = 'center';
  ctx.fillText('REPLAY ↻', replayX + replayW / 2, replayY + replayH / 2);
  ctx.restore();

  ctx.restore(); // end scale
  ctx.restore(); // end alpha
}

// Clean, comparable individual team result card
function drawSimpleResultCard(ctx, renderer, lane, x, y, w, h, teamName, ballCount, isWinner, isDraw, tok) {
  ctx.save();
  const laneTok = tok.lanes[lane.side] || tok.lanes.left;

  // Background
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.fillStyle = isWinner
    ? (renderer.theme === 'dark' ? 'rgba(24, 32, 54, 0.95)' : 'rgba(248, 250, 252, 0.98)')
    : (renderer.theme === 'dark' ? 'rgba(15, 20, 34, 0.88)' : 'rgba(241, 245, 249, 0.92)');
  ctx.fill();

  const cardBorder = isWinner
    ? tok.celebration.gold
    : (isDraw ? tok.scoreboard.statusActive : tok.scoreboard.cardBorder);
  ctx.strokeStyle = cardBorder;
  ctx.lineWidth = isWinner ? 2.0 : 1.0;
  if (isWinner) {
    ctx.shadowColor = tok.celebration.gold;
    ctx.shadowBlur = 8;
  }
  ctx.stroke();
  ctx.shadowBlur = 0;

  // 1. Top Row: Team Name & Placement Badge
  const teamIcon = teamName === 'PURPLE' ? '🟣' : '🟢';
  ctx.font = '800 13px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = laneTok.color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${teamIcon} ${teamName}`, x + 16, y + 22);

  let badgeText = '';
  let badgeColor = tok.scoreboard.metaPillText;
  let badgeBg = renderer.theme === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.05)';

  if (isDraw) {
    badgeText = 'DRAW';
    badgeColor = tok.scoreboard.statusActive;
  } else if (isWinner) {
    badgeText = '🏆 WINNER';
    badgeColor = tok.celebration.gold;
    badgeBg = renderer.theme === 'dark' ? 'rgba(255, 215, 0, 0.15)' : 'rgba(217, 119, 6, 0.12)';
  } else {
    badgeText = '2nd PLACE';
  }

  ctx.font = '800 11px "Inter", "Segoe UI", sans-serif';
  const badgeW = ctx.measureText(badgeText).width + 16;
  const badgeX = x + w - 14 - badgeW;
  ctx.beginPath();
  ctx.roundRect(badgeX, y + 11, badgeW, 22, 11);
  ctx.fillStyle = badgeBg;
  ctx.fill();
  ctx.strokeStyle = isWinner ? tok.celebration.gold : tok.scoreboard.cardBorder;
  ctx.lineWidth = 0.8;
  ctx.stroke();

  ctx.fillStyle = badgeColor;
  ctx.textAlign = 'center';
  ctx.fillText(badgeText, badgeX + badgeW / 2, y + 22);

  // 2. Middle Row: Big Final Marbles Numeral (True comparable score!)
  ctx.font = '950 48px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = isWinner ? tok.celebration.statNumber : tok.scoreboard.numberColor;
  if (isWinner) {
    ctx.shadowColor = laneTok.color;
    ctx.shadowBlur = 8;
  }
  ctx.textAlign = 'left';
  ctx.fillText(ballCount.toLocaleString(), x + 18, y + 80);
  ctx.shadowBlur = 0;

  ctx.font = '800 11px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = tok.scoreboard.labelColor;
  ctx.fillText('FINAL MARBLES', x + 20, y + 112);

  // 3. Bottom Row: Gates Cleared
  const totalTiers = (lane.tiles && lane.tiles.length) || 6;
  const currentTier = Math.min(totalTiers, (lane.currentTier || 0) + (lane.reachedBottom ? 0 : 1));
  const isAllCleared = lane.reachedBottom || currentTier >= totalTiers;

  ctx.font = '800 11px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = isWinner ? tok.celebration.gold : tok.scoreboard.metaPillText;
  const gatesText = isAllCleared ? 'SMASHED ALL 6 GATES' : `BROKE ${currentTier} OF ${totalTiers} GATES`;
  ctx.fillText(gatesText, x + 20, y + 148);

  ctx.restore();
}

function drawWinnerBanner(renderer, engine) {
  drawCelebration(renderer, engine);
}

// Minimal watermark: Intentionally empty to eliminate redundant bottom edge clutter
function drawWatermark(renderer) {
  // Brand presence moved cleanly into header & victory card per Issue 8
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
