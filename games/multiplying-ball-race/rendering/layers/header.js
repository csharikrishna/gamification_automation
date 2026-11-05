// Multiplying Ball Race - Header & Scoreboard Rendering Layer
// Minimal, clean, premium arcade broadcast header.
// Unified progress system, clearly defined marble population, and zero visual clutter.

function checkRaceLeader(lane, other) {
  if (lane.reachedBottom && !other.reachedBottom) return true;
  if (other.reachedBottom && !lane.reachedBottom) return false;
  if (lane.currentTier > other.currentTier) return true;
  if (lane.currentTier < other.currentTier) return false;

  const t1 = lane.tiles[lane.currentTier];
  const t2 = other.tiles[other.currentTier];
  if (t1 && t2) {
    const dmg1 = t1.maxHP - t1.currentHP;
    const dmg2 = t2.maxHP - t2.currentHP;
    if (Math.abs(dmg1 - dmg2) > 3) return dmg1 > dmg2;
  }
  const c1 = lane.balls ? lane.balls.length : 0;
  const c2 = other.balls ? other.balls.length : 0;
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

// Consolidated 6-Segment Race Progress Bar & Duel Status Tracker
function drawUnifiedProgress(renderer, engine, centerX, centerY) {
  const ctx = renderer.ctx;
  const tok = renderer.getThemeTokens();
  const left = engine.lanes.left;
  const right = engine.lanes.right;

  ctx.save();
  const panelW = 200;
  const panelH = 116;
  const panelX = centerX - panelW / 2;
  const panelY = centerY - panelH / 2;

  // Background
  ctx.beginPath();
  ctx.roundRect(panelX, panelY, panelW, panelH, 12);
  ctx.fillStyle = renderer.theme === 'dark' ? 'rgba(9, 14, 24, 0.82)' : 'rgba(241, 245, 249, 0.90)';
  ctx.fill();
  ctx.strokeStyle = tok.scoreboard.cardBorder;
  ctx.lineWidth = 1.0;
  ctx.stroke();

  // 1. Top: Active Gate Label
  const leadingTier = Math.max(left.currentTier || 0, right.currentTier || 0);
  const currentGate = Math.min(6, leadingTier + 1);

  ctx.font = '850 13px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = tok.header.titleColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`GATE ${currentGate} OF 6`, centerX, panelY + 18);

  // 2. Middle: Consolidated 6-Segment Gate Progression Track
  const totalGates = 6;
  const segW = 24;
  const segH = 7;
  const segGap = 5;
  const totalTrackW = totalGates * segW + (totalGates - 1) * segGap;
  const startTrackX = centerX - totalTrackW / 2;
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
      ctx.fillStyle = renderer.theme === 'dark' ? 'rgba(255, 255, 255, 0.10)' : 'rgba(0, 0, 0, 0.10)';
    }
    ctx.fill();

    if (isActive) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }

  // 3. Status Duel Indicator Tag
  const leftCount = left.balls ? left.balls.length : 0;
  const rightCount = right.balls ? right.balls.length : 0;

  let duelText = 'TIED';
  let duelColor = tok.scoreboard.statusActive;

  if (engine.winner) {
    const isDraw = !!engine.winner.isDraw || engine.winner.side === 'draw';
    if (isDraw) {
      duelText = 'OFFICIAL DRAW';
    } else {
      const winSide = engine.winner.side === 'left' ? 'PURPLE' : 'GREEN';
      duelText = `${winSide} WINS!`;
      duelColor = engine.winner.side === 'left' ? tok.lanes.left.color : tok.celebration.gold;
    }
  } else if (rightCount > leftCount) {
    const lead = rightCount - leftCount;
    duelText = `GREEN +${lead}`;
    duelColor = tok.lanes.right.color;
  } else if (leftCount > rightCount) {
    const lead = leftCount - rightCount;
    duelText = `PURPLE +${lead}`;
    duelColor = tok.lanes.left.color;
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
  ctx.fillStyle = renderer.theme === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.08)';
  ctx.fill();

  const leftBarW = Math.max(3, Math.min(meterW - 3, meterW * leftRatio));
  ctx.beginPath();
  ctx.roundRect(meterX, meterY, leftBarW, meterH, 2);
  ctx.fillStyle = tok.lanes.left.color;
  ctx.fill();

  ctx.beginPath();
  ctx.roundRect(meterX + leftBarW, meterY, meterW - leftBarW, meterH, 2);
  ctx.fillStyle = tok.lanes.right.color;
  ctx.fill();

  ctx.restore();
}

function drawScoreCard(renderer, lane, centerX, centerY, isLeader = false, isWinner = false, engine = null) {
  const ctx = renderer.ctx;
  const tok = renderer.getThemeTokens();
  const laneTok = tok.lanes[lane.side] || tok.lanes.left;
  ctx.save();

  const cardW = 270;
  const cardH = 116;
  const cardX = centerX - cardW / 2;
  const cardY = centerY - cardH / 2;

  // Background
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 14);
  ctx.fillStyle = isWinner ? tok.scoreboard.cardBgWinner : tok.scoreboard.cardBg;
  ctx.fill();

  // Top accent bar in team color (establishes identity immediately)
  ctx.beginPath();
  ctx.roundRect(cardX + 2, cardY + 2, cardW - 4, 3.5, [12, 12, 0, 0]);
  ctx.fillStyle = isWinner ? tok.celebration.gold : laneTok.color;
  ctx.fill();

  ctx.strokeStyle = isWinner ? tok.celebration.gold : (isLeader ? laneTok.color : tok.scoreboard.cardBorder);
  ctx.lineWidth = (isWinner || isLeader) ? 2.0 : 1.0;
  if (isWinner) {
    ctx.shadowColor = tok.celebration.gold;
    ctx.shadowBlur = 10;
  }
  ctx.stroke();
  ctx.shadowBlur = 0;

  // 1. Top row: Team Name (left) + Leader/Winner Tag (right)
  const teamName = lane.side === 'left' ? 'PURPLE' : 'GREEN';
  const teamIcon = lane.side === 'left' ? '🟣' : '🟢';

  ctx.font = '850 14px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = laneTok.color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${teamIcon} ${teamName}`, cardX + 16, cardY + 22);

  // Status Badge
  let badgeText = '';
  let badgeColor = tok.scoreboard.metaPillText;
  let badgeBg = renderer.theme === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.05)';

  if (engine && engine.winner) {
    if (isWinner) {
      badgeText = '🏆 1st';
      badgeColor = tok.celebration.gold;
      badgeBg = renderer.theme === 'dark' ? 'rgba(255, 215, 0, 0.15)' : 'rgba(217, 119, 6, 0.12)';
    } else {
      badgeText = '2nd';
    }
  } else if (isLeader) {
    badgeText = 'LEADER';
    badgeColor = laneTok.color;
    badgeBg = renderer.theme === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)';
  }

  if (badgeText) {
    ctx.font = '800 11px "Inter", "Segoe UI", sans-serif';
    const bW = ctx.measureText(badgeText).width + 16;
    const bX = cardX + cardW - 14 - bW;
    ctx.beginPath();
    ctx.roundRect(bX, cardY + 11, bW, 22, 11);
    ctx.fillStyle = badgeBg;
    ctx.fill();
    ctx.strokeStyle = isWinner ? tok.celebration.gold : (isLeader ? laneTok.color : tok.scoreboard.cardBorder);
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
    ctx.shadowColor = laneTok.color;
    ctx.shadowBlur = 8;
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(actualMarbles.toLocaleString(), centerX, cardY + 62);
  ctx.shadowBlur = 0;

  // Defined metric label (no duplicate gate text!)
  ctx.font = '850 12px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = renderer.theme === 'dark' ? '#cbd5e1' : '#475569';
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
