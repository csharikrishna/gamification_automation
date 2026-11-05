// Multiplying Ball Race - Header & Scoreboard Rendering Layer
// Minimal, clean, premium arcade broadcast header.
// Unified progress system, clearly defined marble population, and zero visual clutter.

function checkRaceLeader(lane, other) {
  if (lane.reachedBottom && !other.reachedBottom) return true;
  if (other.reachedBottom && !lane.reachedBottom) return false;
  if (lane.currentTier > other.currentTier) return true;
  if (lane.currentTier < other.currentTier) return false;

  const c1 = lane.balls ? lane.balls.length : 0;
  const c2 = other.balls ? other.balls.length : 0;
  // If one lane has a clear population lead (>10%), they lead the race
  if (Math.abs(c1 - c2) > Math.max(4, Math.max(c1, c2) * 0.10)) {
    return c1 > c2;
  }

  // Otherwise compare relative gate fatigue ratio on the current tier
  const t1 = lane.tiles[lane.currentTier];
  const t2 = other.tiles[other.currentTier];
  if (t1 && t2 && t1.maxHP && t2.maxHP) {
    const ratio1 = (t1.maxHP - t1.currentHP) / t1.maxHP;
    const ratio2 = (t2.maxHP - t2.currentHP) / t2.maxHP;
    if (Math.abs(ratio1 - ratio2) > 0.05) return ratio1 > ratio2;
  }

  if (c1 !== c2) return c1 > c2;
  return false;
}

function drawHeader(renderer, engine) {
  const ctx = renderer.ctx;
  const w = renderer.width;
  const tok = renderer.getThemeTokens();
  const left = engine.lanes.left;
  const right = engine.lanes.right;

  // 1. Compact Header Chassis Backing (Height 180px)
  const headerH = 180;
  const headerGrad = ctx.createLinearGradient(0, 0, 0, headerH);
  headerGrad.addColorStop(0, tok.header.gradStops[0]);
  headerGrad.addColorStop(0.75, tok.header.gradStops[1]);
  headerGrad.addColorStop(1, tok.header.gradStops[2]);
  ctx.fillStyle = headerGrad;
  ctx.fillRect(0, 0, w, headerH);

  ctx.strokeStyle = tok.header.border;
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.moveTo(30, headerH);
  ctx.lineTo(w - 30, headerH);
  ctx.stroke();

  // 2. Compact Title Bar (Height 34px, Y = 10 to 44) - Minimal broadcast title
  const rawTitle = engine.config.title || 'PURPLE VS GREEN';
  const cleanTitle = rawTitle.replace(/[⚡🔥🏆😱👑🌿]/g, '').trim();

  ctx.save();
  const barW = w - 60;
  const barH = 34;
  const barX = 30;
  const barY = 10;

  ctx.beginPath();
  ctx.roundRect(barX, barY, barW, barH, 9);
  ctx.fillStyle = tok.header.barBg;
  ctx.fill();
  ctx.strokeStyle = tok.header.barBorder;
  ctx.lineWidth = 1.0;
  ctx.stroke();

  ctx.font = '900 16px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = tok.header.titleColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(cleanTitle, w / 2, barY + barH / 2);
  ctx.restore();

  // 3. Scorecards
  const isLeftLeader = checkRaceLeader(left, right);
  const isRightLeader = checkRaceLeader(right, left);
  const isMatchDraw = engine.winner && (!!engine.winner.isDraw || engine.winner.side === 'draw');
  const isLeftWinner = !isMatchDraw && engine.winner && engine.winner.side === 'left';
  const isRightWinner = !isMatchDraw && engine.winner && engine.winner.side === 'right';

  const cardCenterY = 114;
  drawScoreCard(renderer, left, 285, cardCenterY, isLeftLeader, isLeftWinner, engine);
  drawScoreCard(renderer, right, 795, cardCenterY, isRightLeader, isRightWinner, engine);

  // 4. Consolidated Unified Race Progress Component (Centered between scorecards)
  drawUnifiedProgress(renderer, engine, w / 2, cardCenterY);
}

function isDefaultThemeColor(color) {
  if (!color) return true;
  const c = color.toLowerCase();
  return c === '#cb72ff' || c === '#c084fc' || c === '#79ef43' || c === '#4ade80' || c === '#7e22ce' || c === '#15803d' || c === '#7c3aed' || c === '#059669';
}

// Consolidated 6-Segment Race Progress Bar & Duel Status Tracker
function drawUnifiedProgress(renderer, engine, centerX, centerY) {
  const ctx = renderer.ctx;
  const tok = renderer.getThemeTokens();
  const left = engine.lanes.left;
  const right = engine.lanes.right;
  const isDark = renderer.isDark ?? true;

  ctx.save();
  const panelW = 200;
  const panelH = 116;
  const panelX = centerX - panelW / 2;
  const panelY = centerY - panelH / 2;

  // Background with subtle elevation
  if (!isDark) {
    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.05)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 2;
    ctx.beginPath();
    ctx.roundRect(panelX, panelY, panelW, panelH, 12);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();
  } else {
    ctx.beginPath();
    ctx.roundRect(panelX, panelY, panelW, panelH, 12);
    ctx.fillStyle = 'rgba(9, 14, 24, 0.82)';
    ctx.fill();
  }
  ctx.strokeStyle = tok.scoreboard.cardBorder;
  ctx.lineWidth = 1.0;
  ctx.stroke();

  // 1. Top: Active Gate Label
  const leadingTier = Math.max(left.currentTier || 0, right.currentTier || 0);
  const totalGates = engine.numStages || 6;
  const currentGate = Math.min(totalGates, leadingTier + 1);

  ctx.font = '850 13px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = tok.header.titleColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`GATE ${currentGate} OF ${totalGates}`, centerX, panelY + 18);

  // 2. Middle: Consolidated Gate Progression Track (Dynamically supports 6, 8, etc.)
  const segGap = 4;
  const availW = panelW - 32;
  const segW = Math.max(14, Math.floor((availW - (totalGates - 1) * segGap) / totalGates));
  const totalTrackW = totalGates * segW + (totalGates - 1) * segGap;
  const startTrackX = centerX - totalTrackW / 2;
  const segH = 7;
  const segY = panelY + 38;

  for (let g = 0; g < totalGates; g++) {
    const sx = startTrackX + g * (segW + segGap);
    const leftCleared = (left.currentTier || 0) > g || left.reachedBottom;
    const rightCleared = (right.currentTier || 0) > g || right.reachedBottom;
    const isActive = (g === leadingTier);

    ctx.beginPath();
    ctx.roundRect(sx, segY, segW, segH, 3);

    if (leftCleared && rightCleared) {
      // Both cleared
      ctx.fillStyle = tok.celebration.gold;
    } else if (rightCleared) {
      ctx.fillStyle = tok.lanes.right.color;
    } else if (leftCleared) {
      ctx.fillStyle = tok.lanes.left.color;
    } else {
      ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.10)' : 'rgba(15, 23, 42, 0.08)';
    }
    ctx.fill();

    if (isActive) {
      ctx.strokeStyle = isDark ? '#ffffff' : '#0f172a';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }

  // 3. Status Duel Indicator Tag
  const leftCount = left.balls ? left.balls.length : 0;
  const rightCount = right.balls ? right.balls.length : 0;
  const leftName = left.name || 'PURPLE';
  const rightName = right.name || 'GREEN';
  const leftTok = tok.lanes.left;
  const rightTok = tok.lanes.right;
  const isLeftCustom = !isDefaultThemeColor(left.color);
  const isRightCustom = !isDefaultThemeColor(right.color);
  const leftColor = isLeftCustom ? left.color : leftTok.color;
  const rightColor = isRightCustom ? right.color : rightTok.color;

  let duelText = 'TIED';
  let duelColor = tok.scoreboard.statusActive;

  if (engine.winner) {
    const isDraw = !!engine.winner.isDraw || engine.winner.side === 'draw';
    if (isDraw) {
      duelText = 'OFFICIAL DRAW';
    } else {
      const winSide = engine.winner.name || (engine.winner.side === 'left' ? leftName : rightName);
      duelText = `${winSide} WINS!`;
      duelColor = engine.winner.side === 'left' ? leftColor : tok.celebration.gold;
    }
  } else if (rightCount > leftCount) {
    const lead = rightCount - leftCount;
    duelText = `${rightName} +${lead}`;
    duelColor = rightColor;
  } else if (leftCount > rightCount) {
    const lead = leftCount - rightCount;
    duelText = `${leftName} +${lead}`;
    duelColor = leftColor;
  }

  ctx.font = '850 13px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = duelColor;
  ctx.fillText(duelText, centerX, panelY + 68);

  // 4. Subtle Duel Balance Indicator Bar
  const meterW = 160;
  const meterH = 4;
  const meterX = centerX - meterW / 2;
  const meterY = panelY + 92;

  const totalBalls = Math.max(1, leftCount + rightCount);
  const leftRatio = leftCount / totalBalls;

  ctx.beginPath();
  ctx.roundRect(meterX, meterY, meterW, meterH, 2);
  ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.08)';
  ctx.fill();

  const leftBarW = Math.max(3, Math.min(meterW - 3, meterW * leftRatio));
  ctx.beginPath();
  ctx.roundRect(meterX, meterY, leftBarW, meterH, 2);
  ctx.fillStyle = leftColor;
  ctx.fill();

  ctx.beginPath();
  ctx.roundRect(meterX + leftBarW, meterY, meterW - leftBarW, meterH, 2);
  ctx.fillStyle = rightColor;
  ctx.fill();

  ctx.restore();
}

function drawScoreCard(renderer, lane, centerX, centerY, isLeader = false, isWinner = false, engine = null) {
  const ctx = renderer.ctx;
  const tok = renderer.getThemeTokens();
  const baseTok = tok.lanes[lane.side] || tok.lanes.left;
  const isCustom = !isDefaultThemeColor(lane.color);
  const laneColor = isCustom ? lane.color : baseTok.color;
  const isDark = renderer.isDark ?? true;
  ctx.save();

  const cardW = 270;
  const cardH = 116;
  const cardX = centerX - cardW / 2;
  const cardY = centerY - cardH / 2;

  // Background with subtle elevation in light mode
  if (!isDark) {
    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.06)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 3;
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, 14);
    ctx.fillStyle = isWinner ? tok.scoreboard.cardBgWinner : tok.scoreboard.cardBg;
    ctx.fill();
    ctx.restore();
  } else {
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, 14);
    ctx.fillStyle = isWinner ? tok.scoreboard.cardBgWinner : tok.scoreboard.cardBg;
    ctx.fill();
  }

  // Top accent bar in team color (establishes identity immediately)
  ctx.beginPath();
  ctx.roundRect(cardX + 2, cardY + 2, cardW - 4, 3.5, [12, 12, 0, 0]);
  ctx.fillStyle = isWinner ? tok.celebration.gold : laneColor;
  ctx.fill();

  ctx.strokeStyle = isWinner ? tok.celebration.gold : (isLeader ? laneColor : tok.scoreboard.cardBorder);
  ctx.lineWidth = (isWinner || isLeader) ? 2.0 : 1.0;
  if (isWinner) {
    ctx.shadowColor = tok.celebration.gold;
    ctx.shadowBlur = 10;
  }
  ctx.stroke();
  ctx.shadowBlur = 0;

  // 1. Top row: Team Name (left) + Leader/Winner Tag (right)
  const teamName = lane.name || (lane.side === 'left' ? 'PURPLE' : 'GREEN');

  ctx.font = '850 14px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = laneColor;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  // Crisp circular team color dot
  ctx.beginPath();
  ctx.arc(cardX + 22, cardY + 22, 5.5, 0, Math.PI * 2);
  ctx.fillStyle = laneColor;
  ctx.fill();

  ctx.fillStyle = laneColor;
  ctx.fillText(teamName, cardX + 34, cardY + 22);

  // Status Badge
  let badgeText = '';
  let badgeColor = tok.scoreboard.metaPillText;
  let badgeBg = isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(15, 23, 42, 0.05)';

  if (engine && engine.winner) {
    if (isWinner) {
      badgeText = '🏆 1st';
      badgeColor = tok.celebration.gold;
      badgeBg = isDark ? 'rgba(255, 215, 0, 0.15)' : 'rgba(217, 119, 6, 0.12)';
    } else {
      badgeText = '2nd';
    }
  } else if (isLeader) {
    badgeText = 'LEADER';
    badgeColor = laneColor;
    badgeBg = isDark ? 'rgba(255, 255, 255, 0.08)' : `${laneColor}18`;
  }

  if (badgeText) {
    ctx.font = '800 11px "Inter", "Segoe UI", sans-serif';
    const bW = ctx.measureText(badgeText).width + 16;
    const bX = cardX + cardW - 14 - bW;
    ctx.beginPath();
    ctx.roundRect(bX, cardY + 11, bW, 22, 11);
    ctx.fillStyle = badgeBg;
    ctx.fill();
    ctx.strokeStyle = isWinner ? tok.celebration.gold : (isLeader ? laneColor : tok.scoreboard.cardBorder);
    ctx.lineWidth = 0.8;
    ctx.stroke();

    ctx.fillStyle = badgeColor;
    ctx.textAlign = 'center';
    ctx.fillText(badgeText, bX + bW / 2, cardY + 22);
  }

  // 2. Middle: Large, Crisp Physical Marble Population (Consistent metric!)
  const actualMarbles = lane.balls ? lane.balls.length : 0;
  ctx.font = '950 44px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = tok.scoreboard.numberColor;
  if (isWinner) {
    ctx.shadowColor = laneColor;
    ctx.shadowBlur = 8;
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(actualMarbles.toLocaleString(), centerX, cardY + 62);
  ctx.shadowBlur = 0;

  // Defined metric label (no duplicate gate text!)
  ctx.font = '850 12px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = isDark ? '#cbd5e1' : '#64748b';
  ctx.fillText('MARBLES', centerX, cardY + 93);

  ctx.restore();
}

if (typeof window !== 'undefined') {
  window.drawHeader = drawHeader;
  window.drawScoreCard = drawScoreCard;
  window.drawUnifiedProgress = drawUnifiedProgress;
  window.checkRaceLeader = checkRaceLeader;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { drawHeader, drawScoreCard, drawUnifiedProgress, checkRaceLeader };
}
