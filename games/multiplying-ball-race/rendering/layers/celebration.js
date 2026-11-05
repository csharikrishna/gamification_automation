// Multiplying Ball Race - Celebration & Finish Line Layer
// Minimal, clean, premium arcade victory results presentation.
// Prioritizes winner, final comparable scores, and actual deciding condition. Zero clutter.

function drawFinishLineAndProgress(renderer, engine) {
  const ctx = renderer.ctx;
  const bottomY = engine.bottomY;
  const tok = renderer.getThemeTokens();

  // Collector trays and tournament pedestal base at bottom (fills vertical composition)
  for (const side of ['left', 'right']) {
    const lane = engine.lanes[side];
    ctx.save();

    // Solid tournament pedestal base below reservoir (Y=1720 to 1836)
    ctx.beginPath();
    ctx.roundRect(lane.minX + 12, bottomY, lane.width - 24, 116, 12);
    ctx.fillStyle = renderer.theme === 'dark' ? 'rgba(8, 12, 22, 0.94)' : 'rgba(235, 240, 246, 0.95)';
    ctx.fill();
    ctx.strokeStyle = renderer.theme === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.06)';
    ctx.lineWidth = 1.0;
    ctx.stroke();

    // Primary ball catching tray (Y=1665 to 1725)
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

  // 1. Soft Backdrop Dimming
  ctx.fillStyle = renderer.theme === 'dark' ? 'rgba(4, 7, 16, 0.65)' : 'rgba(235, 240, 248, 0.60)';
  ctx.fillRect(0, 0, w, h);

  // 2. Simplified Centered Victory Results Panel (760x280)
  // Single clean surface, restrained borders, zero nested boxes
  const boxW = 760;
  const boxH = 280;
  const boxX = (w - boxW) / 2;
  const boxY = 700;

  // Smooth pop-in scale
  const scale = 0.96 + 0.04 * Math.min(1.0, alpha * 1.5);
  ctx.save();
  ctx.translate(w / 2, boxY + boxH / 2);
  ctx.scale(scale, scale);
  ctx.translate(-w / 2, -(boxY + boxH / 2));

  // Ambient Drop Shadow
  ctx.save();
  ctx.shadowColor = renderer.theme === 'dark' ? 'rgba(0, 0, 0, 0.60)' : 'rgba(15, 23, 42, 0.15)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 12;
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, 18);
  ctx.fillStyle = renderer.theme === 'dark' ? 'rgba(11, 16, 28, 0.97)' : 'rgba(255, 255, 255, 0.98)';
  ctx.fill();
  ctx.restore();

  // Single Refined Card Border
  const borderColor = isDraw
    ? tok.scoreboard.statusActive
    : (isLeftWin ? tok.lanes.left.color : tok.celebration.gold);
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, 18);
  ctx.fillStyle = renderer.theme === 'dark' ? 'rgba(11, 16, 28, 0.97)' : 'rgba(255, 255, 255, 0.98)';
  ctx.fill();
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // -------------------------------------------------------------
  // HIERARCHY LEVEL 1: WINNER FIRST (boxY + 36)
  // -------------------------------------------------------------
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  let titleText;
  let titleColor;
  if (isDraw) {
    titleText = 'MATCH TIED · OFFICIAL DRAW';
    titleColor = tok.scoreboard.statusActive;
  } else {
    titleText = `${winnerTeamName} TEAM WINS`;
    titleColor = isLeftWin ? tok.lanes.left.color : tok.celebration.gold;
  }

  ctx.font = '900 28px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = titleColor;
  ctx.fillText(titleText, w / 2, boxY + 36);
  ctx.restore();

  // Subtle separator line below winner
  ctx.beginPath();
  ctx.moveTo(boxX + 28, boxY + 62);
  ctx.lineTo(boxX + boxW - 28, boxY + 62);
  ctx.strokeStyle = tok.celebration.divider;
  ctx.lineWidth = 1.0;
  ctx.stroke();

  // -------------------------------------------------------------
  // HIERARCHY LEVEL 2: FINAL SCORES SECOND (boxY + 70 to boxY + 175)
  // Clean side-by-side comparison on single panel surface
  // -------------------------------------------------------------
  const leftColX = boxX + boxW * 0.28;
  const rightColX = boxX + boxW * 0.72;

  // Left Column (Purple)
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Team header & placement pill
  ctx.font = '800 13px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = tok.lanes.left.color;
  ctx.fillText('🟣 PURPLE', leftColX - 35, boxY + 84);

  const leftBadge = isDraw ? 'DRAW' : (isLeftWin ? '🏆 1st' : '2nd');
  const leftBadgeColor = isLeftWin ? tok.celebration.gold : tok.scoreboard.metaPillText;
  ctx.font = '800 11px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = leftBadgeColor;
  ctx.fillText(leftBadge, leftColX + 45, boxY + 84);

  // Big Score Numeral
  ctx.font = '950 48px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = isLeftWin ? tok.celebration.statNumber : tok.scoreboard.numberColor;
  ctx.fillText(leftBalls.toLocaleString(), leftColX, boxY + 124);

  // Metric label
  ctx.font = '800 11px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = tok.scoreboard.labelColor;
  ctx.fillText('FINAL MARBLES', leftColX, boxY + 156);
  ctx.restore();

  // Vertical Divider between teams
  ctx.beginPath();
  ctx.moveTo(w / 2, boxY + 74);
  ctx.lineTo(w / 2, boxY + 168);
  ctx.strokeStyle = tok.celebration.divider;
  ctx.lineWidth = 1.0;
  ctx.stroke();

  // Right Column (Green)
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Team header & placement pill
  ctx.font = '800 13px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = tok.lanes.right.color;
  ctx.fillText('🟢 GREEN', rightColX - 35, boxY + 84);

  const rightBadge = isDraw ? 'DRAW' : (isRightWin ? '🏆 1st' : '2nd');
  const rightBadgeColor = isRightWin ? tok.celebration.gold : tok.scoreboard.metaPillText;
  ctx.font = '800 11px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = rightBadgeColor;
  ctx.fillText(rightBadge, rightColX + 45, boxY + 84);

  // Big Score Numeral
  ctx.font = '950 48px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = isRightWin ? tok.celebration.statNumber : tok.scoreboard.numberColor;
  ctx.fillText(rightBalls.toLocaleString(), rightColX, boxY + 124);

  // Metric label
  ctx.font = '800 11px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = tok.scoreboard.labelColor;
  ctx.fillText('FINAL MARBLES', rightColX, boxY + 156);
  ctx.restore();

  // -------------------------------------------------------------
  // HIERARCHY LEVEL 3: DECIDING ACHIEVEMENT THIRD (boxY + 184 to boxY + 220)
  // Clean pill clearly explaining the decisive condition
  // -------------------------------------------------------------
  let decidingReason = '';
  if (isDraw) {
    decidingReason = 'SIMULTANEOUS FINISH IN RESERVOIR';
  } else if (typeof winner.finishTime === 'number' && !winner.isTimeout) {
    decidingReason = `SMASHED ALL 6 GATES FIRST IN ${winner.finishTime.toFixed(1)}s`;
  } else {
    decidingReason = 'MOST MARBLES AT FINISH';
  }

  const pillW = 460;
  const pillH = 30;
  const pillX = (w - pillW) / 2;
  const pillY = boxY + 184;

  ctx.beginPath();
  ctx.roundRect(pillX, pillY, pillW, pillH, 8);
  ctx.fillStyle = renderer.theme === 'dark' ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.04)';
  ctx.fill();
  ctx.strokeStyle = tok.scoreboard.cardBorder;
  ctx.lineWidth = 0.8;
  ctx.stroke();

  ctx.save();
  ctx.font = '800 12px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = tok.celebration.headline;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(decidingReason, w / 2, pillY + pillH / 2);
  ctx.restore();

  // -------------------------------------------------------------
  // FOOTER (boxY + 236 to boxY + 270)
  // -------------------------------------------------------------
  const footerY = boxY + 236;
  ctx.beginPath();
  ctx.moveTo(boxX + 28, footerY);
  ctx.lineTo(boxX + boxW - 28, footerY);
  ctx.strokeStyle = tok.celebration.divider;
  ctx.lineWidth = 1.0;
  ctx.stroke();

  ctx.save();
  ctx.font = '800 11px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = tok.celebration.statLabel;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('BURSTPOINT ARCADE', boxX + 28, footerY + 20);

  ctx.textAlign = 'right';
  ctx.fillText('REPLAY ↻', boxX + boxW - 28, footerY + 20);
  ctx.restore();

  ctx.restore(); // end scale
  ctx.restore(); // end alpha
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
