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
    const cleanEnd = !(engine.config && engine.config.presentation && engine.config.presentation.header === 'legacy');
    ctx.fillStyle = cleanEnd
      ? (isDark ? 'rgba(2, 4, 10, 0.45)' : 'rgba(241, 245, 249, 0.55)')
      : (isDark ? 'rgba(0, 0, 0, 0.16)' : 'rgba(15, 23, 42, 0.07)');
    ctx.fill();
  }

  // Clean presentation: one word over the winning lane, in the empty space above the finish
  const cleanEnd = !(engine.config && engine.config.presentation && engine.config.presentation.header === 'legacy');
  if (cleanEnd && winLane) {
    const a = Math.max(0, Math.min(1, engine.winnerBannerAlpha));
    const s = 0.86 + 0.14 * (1 - Math.pow(1 - a, 3));
    const cx = winLane.minX + winLane.width / 2;
    const cy = engine.topY + 250;
    const color = isDefaultThemeColor(winLane.color) ? winTok.color : winLane.color;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(s, s);
    ctx.font = '900 76px "Inter", "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
    if ('letterSpacing' in ctx) ctx.letterSpacing = '6px';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 12;
    ctx.strokeStyle = isDark ? 'rgba(5, 8, 16, 0.9)' : 'rgba(255, 255, 255, 0.95)';
    ctx.strokeText('WINNER', 0, 0);
    ctx.fillStyle = color;
    ctx.fillText('WINNER', 0, 0);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    ctx.restore();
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
  // Clean presentation: the result lives in the header and the winning reservoir glows —
  // no scrim or results card covering the race. ('legacy' keeps the broadcast card.)
  const headerStyle = (engine.config && engine.config.presentation && engine.config.presentation.header) || 'clean';
  if (headerStyle !== 'legacy') return;

  const alpha = Math.max(0, Math.min(1.0, engine.winnerBannerAlpha));
  if (alpha <= 0.01) return;

  ctx.save();
  ctx.globalAlpha = alpha;
  const tok = renderer.getThemeTokens();

  const leftLane = engine.lanes?.left || {};
  const rightLane = engine.lanes?.right || {};
  const isDraw = !!winner.isDraw || winner.side === 'draw';
  const isLeftWin = !isDraw && winner.side === 'left';
  const isRightWin = !isDraw && winner.side === 'right';

  const leftBalls = leftLane.balls ? leftLane.balls.length : (typeof winner.winningScore === 'number' && isLeftWin ? winner.winningScore : (typeof winner.losingScore === 'number' && isRightWin ? winner.losingScore : (winner.winningScore ?? 0)));
  const rightBalls = rightLane.balls ? rightLane.balls.length : (typeof winner.winningScore === 'number' && isRightWin ? winner.winningScore : (typeof winner.losingScore === 'number' && isLeftWin ? winner.losingScore : (winner.losingScore ?? winner.winningScore ?? 0)));
  const leftStartBalls = leftLane.initialBalls ?? (leftLane.startBalls ?? (engine.config?.lanes?.left?.startBalls ?? 1));
  const rightStartBalls = rightLane.initialBalls ?? (rightLane.startBalls ?? (engine.config?.lanes?.right?.startBalls ?? 1));

  const leftName = leftLane.name || 'PURPLE';
  const rightName = rightLane.name || 'GREEN';
  const isLeftCustom = !isDefaultThemeColor(leftLane.color);
  const isRightCustom = !isDefaultThemeColor(rightLane.color);
  const leftColor = isLeftCustom ? leftLane.color : tok.lanes.left.color;
  const rightColor = isRightCustom ? rightLane.color : tok.lanes.right.color;
  const winnerTeamName = isDraw ? 'DRAW' : (winner.name || (isLeftWin ? leftName : rightName));

  // 1. Restrained Soft Backdrop Dimming (Arena remains clearly visible without milky fog)
  const isDark = renderer.isDark ?? true;
  ctx.fillStyle = isDark ? 'rgba(4, 7, 16, 0.42)' : (tok.celebration.scrim || 'rgba(15, 23, 42, 0.25)');
  ctx.fillRect(0, 0, w, h);

  // 2. Focused Victory Results Panel (740x232)
  const boxW = 740;
  const boxH = 232;
  const boxX = (w - boxW) / 2;
  const boxY = 710;

  // Smooth pop-in scale
  const scale = 0.96 + 0.04 * Math.min(1.0, alpha * 1.5);
  ctx.save();
  ctx.translate(w / 2, boxY + boxH / 2);
  ctx.scale(scale, scale);
  ctx.translate(-w / 2, -(boxY + boxH / 2));

  // Ambient Drop Shadow with rich elevation
  ctx.save();
  ctx.shadowColor = isDark ? 'rgba(0, 0, 0, 0.55)' : 'rgba(15, 23, 42, 0.18)';
  ctx.shadowBlur = isDark ? 22 : 28;
  ctx.shadowOffsetY = isDark ? 10 : 12;
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, 16);
  ctx.fillStyle = isDark ? (tok.celebration.cardBg || 'rgba(11, 16, 28, 0.97)') : '#ffffff';
  ctx.fill();
  ctx.restore();

  // Single Refined Card Border
  const borderColor = isDraw
    ? tok.scoreboard.statusActive
    : tok.celebration.gold;
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, 16);
  ctx.fillStyle = isDark ? (tok.celebration.cardBg || 'rgba(11, 16, 28, 0.97)') : '#ffffff';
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
  // HIERARCHY LEVEL 2: FINAL SCORES SECOND (boxY + 60 to boxY + 168)
  // Clean side-by-side comparison on single panel surface with winner highlight
  // -------------------------------------------------------------
  const leftColX = boxX + boxW * 0.28;
  const rightColX = boxX + boxW * 0.72;

  // Winner Column Highlight Backing
  if (!isDraw) {
    const winColX = isLeftWin ? leftColX : rightColX;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(winColX - (boxW * 0.20), boxY + 60, boxW * 0.40, 106, 10);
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
  ctx.font = '950 44px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = isLeftWin ? tok.celebration.statNumber : (isDark ? 'rgba(255, 255, 255, 0.70)' : '#475569');
  ctx.fillText(leftBalls.toLocaleString(), leftColX, boxY + 112);

  // Metric label: FINAL MARBLES
  ctx.font = '800 11px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = tok.scoreboard.labelColor;
  ctx.fillText('FINAL MARBLES', leftColX, boxY + 140);

  // Starting baseline: STARTED: X
  ctx.font = '700 10px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.45)' : 'rgba(100, 116, 139, 0.80)';
  ctx.fillText(`STARTED: ${leftStartBalls}`, leftColX, boxY + 155);
  ctx.restore();

  // Vertical Divider between teams
  ctx.beginPath();
  ctx.moveTo(w / 2, boxY + 66);
  ctx.lineTo(w / 2, boxY + 164);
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
  ctx.font = '950 44px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = isRightWin ? tok.celebration.statNumber : (isDark ? 'rgba(255, 255, 255, 0.70)' : '#475569');
  ctx.fillText(rightBalls.toLocaleString(), rightColX, boxY + 112);

  // Metric label: FINAL MARBLES
  ctx.font = '800 11px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = tok.scoreboard.labelColor;
  ctx.fillText('FINAL MARBLES', rightColX, boxY + 140);

  // Starting baseline: STARTED: X
  ctx.font = '700 10px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.45)' : 'rgba(100, 116, 139, 0.80)';
  ctx.fillText(`STARTED: ${rightStartBalls}`, rightColX, boxY + 155);
  ctx.restore();

  // -------------------------------------------------------------
  // HIERARCHY LEVEL 3: DECIDING ACHIEVEMENT THIRD (boxY + 178 to boxY + 210)
  // Clean pill clearly explaining the decisive condition from actual simulation metadata
  // -------------------------------------------------------------
  const totalGates = engine.numStages || (leftLane.tiles ? leftLane.tiles.length : 6);
  let decidingReason = '';
  if (isDraw) {
    if (winner.isTimeout) {
      const dur = Math.round(winner.finishTime || engine.simTime || 20);
      decidingReason = `MATCH TIED · TIMEOUT REACHED (${dur}s)`;
    } else {
      decidingReason = 'SIMULTANEOUS FINISH IN RESERVOIR (DRAW)';
    }
  } else if (winner.isTimeout) {
    const winLane = isLeftWin ? leftLane : rightLane;
    const loseLane = isLeftWin ? rightLane : leftLane;
    const winTier = winLane.currentTier !== undefined ? winLane.currentTier : (winner.winnerTier ?? 0);
    const loseTier = (typeof winner.loserStuckTier === 'number') ? winner.loserStuckTier : (loseLane.currentTier ?? 0);

    if (winTier > loseTier) {
      decidingReason = `ADVANCED FURTHER · REACHED GATE ${winTier + 1} vs GATE ${loseTier + 1}`;
    } else {
      const scoreDiff = Math.abs((winner.winningScore ?? leftBalls) - (winner.losingScore ?? rightBalls));
      if (scoreDiff > 0) {
        decidingReason = `TIME LIMIT REACHED · WON BY POPULATION (+${scoreDiff})`;
      } else {
        decidingReason = 'TIME LIMIT REACHED · WON BY BARRIER DAMAGE PROGRESS';
      }
    }
  } else if (typeof winner.finishTime === 'number') {
    decidingReason = `SMASHED ALL ${totalGates} GATES FIRST IN ${winner.finishTime.toFixed(1)}s`;
  } else {
    decidingReason = 'MOST MARBLES IN FINISH RESERVOIR';
  }

  const pillW = Math.min(boxW - 48, 540);
  const pillH = 30;
  const pillX = (w - pillW) / 2;
  const pillY = boxY + 182;

  ctx.beginPath();
  ctx.roundRect(pillX, pillY, pillW, pillH, 8);
  ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(15, 23, 42, 0.04)';
  ctx.fill();
  ctx.strokeStyle = tok.scoreboard.cardBorder;
  ctx.lineWidth = 0.9;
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
