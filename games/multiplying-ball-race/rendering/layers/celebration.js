// Multiplying Ball Race - Celebration & Finish Line Layer
// Minimal, clean, premium arcade victory results presentation.
// Prioritizes winner, final comparable scores, and actual deciding condition. Zero clutter.

function drawFinishLineAndProgress(renderer, engine) {
  const ctx = renderer.ctx;
  const bottomY = engine.bottomY;
  const tok = renderer.getThemeTokens();
  const isDark = renderer.isDark ?? true;

  // Collector basins at bottom (grounded vertical composition, full capacity)
  for (const side of ['left', 'right']) {
    const lane = engine.lanes[side];
    ctx.save();

    // Primary ball catching basin (Y=1665 to 1775)
    ctx.beginPath();
    ctx.roundRect(lane.minX + 8, bottomY - 55, lane.width - 16, 110, 14);
    ctx.fillStyle = tok.reservoir.trayBg;
    ctx.fill();
    ctx.strokeStyle = tok.reservoir.trayBorder;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Subtle reservoir floor support rim
    ctx.beginPath();
    ctx.roundRect(lane.minX + 16, bottomY + 35, lane.width - 32, 16, 8);
    ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.03)' : 'rgba(0, 0, 0, 0.03)';
    ctx.fill();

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
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(lane.minX + 8, engine.bottomY - 55, lane.width - 16, 110, 14);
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

  // Restrained soft dimming over losing lane with matching rounded chassis
  const isDark = renderer.isDark ?? true;
  if (loseLane) {
    const visualTopY = 196;
    const visualBottomY = 1785;
    const visualTrackH = visualBottomY - visualTopY;
    ctx.beginPath();
    ctx.roundRect(loseLane.minX, visualTopY, loseLane.width, visualTrackH, 18);
    ctx.fillStyle = isDark ? 'rgba(0, 0, 0, 0.16)' : 'rgba(15, 23, 42, 0.07)';
    ctx.fill();
  }

  // Soft ambient spotlight over winning reservoir
  if (winLane) {
    const reservoirCenterX = winLane.minX + winLane.width / 2;
    const reservoirFloorY = engine.bottomY - 25;

    const winAura = ctx.createRadialGradient(
      reservoirCenterX,
      reservoirFloorY,
      15,
      reservoirCenterX,
      reservoirFloorY,
      180
    );
    winAura.addColorStop(0, winTok.glowColor);
    winAura.addColorStop(0.5, winTok.subtleBg || 'rgba(0,0,0,0)');
    winAura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = winAura;
    ctx.fillRect(winLane.minX - 10, engine.bottomY - 90, winLane.width + 20, 130);

    // Subtle reservoir tray emphasis (matches reservoir tray dimensions: height 110, radius 14)
    ctx.strokeStyle = tok.celebration.gold;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.roundRect(winLane.minX + 8, engine.bottomY - 55, winLane.width - 16, 110, 14);
    ctx.stroke();
  }

  ctx.restore();
}

function isDefaultThemeColor(color) {
  if (!color) return true;
  const c = color.toLowerCase();
  return c === '#cb72ff' || c === '#c084fc' || c === '#79ef43' || c === '#4ade80' || c === '#7e22ce' || c === '#15803d' || c === '#7c3aed' || c === '#059669';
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
  const leftName = leftLane.name || 'PURPLE';
  const rightName = rightLane.name || 'GREEN';
  const isLeftCustom = !isDefaultThemeColor(leftLane.color);
  const isRightCustom = !isDefaultThemeColor(rightLane.color);
  const leftColor = isLeftCustom ? leftLane.color : tok.lanes.left.color;
  const rightColor = isRightCustom ? rightLane.color : tok.lanes.right.color;
  const winnerTeamName = isDraw ? 'DRAW' : (winner.name || (isLeftWin ? leftName : rightName));

  // 1. Restrained Soft Backdrop Dimming (Arena remains clearly visible without milky fog)
  const isDark = renderer.isDark ?? true;
  ctx.fillStyle = isDark ? 'rgba(4, 7, 16, 0.40)' : (tok.celebration.scrim || 'rgba(15, 23, 42, 0.25)');
  ctx.fillRect(0, 0, w, h);

  // 2. Focused Victory Results Panel (740x216)
  const boxW = 740;
  const boxH = 216;
  const boxX = (w - boxW) / 2;
  const boxY = 720;

  // Smooth pop-in scale
  const scale = 0.96 + 0.04 * Math.min(1.0, alpha * 1.5);
  ctx.save();
  ctx.translate(w / 2, boxY + boxH / 2);
  ctx.scale(scale, scale);
  ctx.translate(-w / 2, -(boxY + boxH / 2));

  // Ambient Drop Shadow with rich elevation
  ctx.save();
  ctx.shadowColor = isDark ? 'rgba(0, 0, 0, 0.50)' : 'rgba(15, 23, 42, 0.18)';
  ctx.shadowBlur = isDark ? 20 : 28;
  ctx.shadowOffsetY = isDark ? 10 : 12;
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, 16);
  ctx.fillStyle = isDark ? 'rgba(11, 16, 28, 0.97)' : '#ffffff';
  ctx.fill();
  ctx.restore();

  // Single Refined Card Border
  const borderColor = isDraw
    ? tok.scoreboard.statusActive
    : tok.celebration.gold;
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, 16);
  ctx.fillStyle = isDark ? 'rgba(11, 16, 28, 0.97)' : '#ffffff';
  ctx.fill();
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // -------------------------------------------------------------
  // HIERARCHY LEVEL 1: WINNER FIRST (boxY + 32)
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
    titleColor = isLeftWin ? leftColor : (isDark ? tok.celebration.gold : rightColor);
  }

  ctx.font = '900 28px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = titleColor;
  ctx.fillText(titleText, w / 2, boxY + 32);
  ctx.restore();

  // Subtle separator line below winner
  ctx.beginPath();
  ctx.moveTo(boxX + 28, boxY + 54);
  ctx.lineTo(boxX + boxW - 28, boxY + 54);
  ctx.strokeStyle = tok.celebration.divider;
  ctx.lineWidth = 1.0;
  ctx.stroke();

  // -------------------------------------------------------------
  // HIERARCHY LEVEL 2: FINAL SCORES SECOND (boxY + 60 to boxY + 155)
  // Clean side-by-side comparison on single panel surface with winner highlight
  // -------------------------------------------------------------
  const leftColX = boxX + boxW * 0.28;
  const rightColX = boxX + boxW * 0.72;

  // Winner Column Highlight Backing
  if (!isDraw) {
    const winColX = isLeftWin ? leftColX : rightColX;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(winColX - (boxW * 0.20), boxY + 60, boxW * 0.40, 96, 10);
    ctx.fillStyle = isDark ? 'rgba(255, 215, 0, 0.08)' : (tok.celebration.winnerHighlightBg || 'rgba(254, 243, 199, 0.45)');
    ctx.fill();
    ctx.restore();
  }

  // Left Column
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Team header & placement pill
  ctx.font = '800 13px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = leftColor;
  ctx.fillText(`● ${leftName}`, leftColX - 35, boxY + 76);

  const leftBadge = isDraw ? 'DRAW' : (isLeftWin ? '🏆 1st' : '2nd');
  const leftBadgeColor = isLeftWin ? tok.celebration.gold : tok.scoreboard.metaPillText;
  ctx.font = '800 11px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = leftBadgeColor;
  ctx.fillText(leftBadge, leftColX + 45, boxY + 76);

  // Big Score Numeral
  ctx.font = '950 46px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = isLeftWin ? tok.celebration.statNumber : (isDark ? 'rgba(255, 255, 255, 0.70)' : '#475569');
  ctx.fillText(leftBalls.toLocaleString(), leftColX, boxY + 112);

  // Metric label
  ctx.font = '800 11px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = tok.scoreboard.labelColor;
  ctx.fillText('FINAL MARBLES', leftColX, boxY + 142);
  ctx.restore();

  // Vertical Divider between teams
  ctx.beginPath();
  ctx.moveTo(w / 2, boxY + 66);
  ctx.lineTo(w / 2, boxY + 152);
  ctx.strokeStyle = tok.celebration.divider;
  ctx.lineWidth = 1.0;
  ctx.stroke();

  // Right Column
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Team header & placement pill
  ctx.font = '800 13px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = rightColor;
  ctx.fillText(`● ${rightName}`, rightColX - 35, boxY + 76);

  const rightBadge = isDraw ? 'DRAW' : (isRightWin ? '🏆 1st' : '2nd');
  const rightBadgeColor = isRightWin ? tok.celebration.gold : tok.scoreboard.metaPillText;
  ctx.font = '800 11px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = rightBadgeColor;
  ctx.fillText(rightBadge, rightColX + 45, boxY + 76);

  // Big Score Numeral
  ctx.font = '950 46px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = isRightWin ? tok.celebration.statNumber : (isDark ? 'rgba(255, 255, 255, 0.70)' : '#475569');
  ctx.fillText(rightBalls.toLocaleString(), rightColX, boxY + 112);

  // Metric label
  ctx.font = '800 11px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = tok.scoreboard.labelColor;
  ctx.fillText('FINAL MARBLES', rightColX, boxY + 142);
  ctx.restore();

  // -------------------------------------------------------------
  // HIERARCHY LEVEL 3: DECIDING ACHIEVEMENT THIRD (boxY + 166 to boxY + 196)
  // Clean pill clearly explaining the decisive condition
  // -------------------------------------------------------------
  const totalGates = engine.numStages || (leftLane.tiles ? leftLane.tiles.length : 6);
  let decidingReason = '';
  if (isDraw) {
    decidingReason = 'SIMULTANEOUS FINISH IN RESERVOIR';
  } else if (typeof winner.finishTime === 'number' && !winner.isTimeout) {
    decidingReason = `SMASHED ALL ${totalGates} GATES FIRST IN ${winner.finishTime.toFixed(1)}s`;
  } else {
    decidingReason = 'MOST MARBLES AT FINISH';
  }

  const pillW = 460;
  const pillH = 28;
  const pillX = (w - pillW) / 2;
  const pillY = boxY + 168;

  ctx.beginPath();
  ctx.roundRect(pillX, pillY, pillW, pillH, 7);
  ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.04)';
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
