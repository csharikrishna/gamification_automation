// Multiplying Ball Race - Header & Scoreboard Rendering Layer
// Cohesive three-state broadcast presentation:
// State A: Opening Match Introduction (first 1.5-2 seconds)
// State B: Live Competition Header & Scoreboard
// State C: Coordinated Final Result Presentation

function isDefaultThemeColor(color) {
  if (!color) return true;
  const c = color.toLowerCase();
  return c === '#cb72ff' || c === '#c084fc' || c === '#79ef43' || c === '#4ade80' || c === '#7e22ce' || c === '#15803d' || c === '#7c3aed' || c === '#059669';
}

function hexToRgba(hex, alpha = 1.0) {
  if (!hex || typeof hex !== 'string') return `rgba(255, 255, 255, ${alpha})`;
  if (hex.startsWith('rgba') || hex.startsWith('rgb')) return hex;
  const c = hex.replace('#', '').trim();
  const r = parseInt(c.slice(0, 2), 16) || 0;
  const g = parseInt(c.slice(2, 4), 16) || 0;
  const b = parseInt(c.slice(4, 6), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// Determines live race leader strictly based on simulation progress
// Population is NOT conflated with race leadership
function checkRaceLeader(lane, other) {
  if (lane.reachedBottom && !other.reachedBottom) return true;
  if (other.reachedBottom && !lane.reachedBottom) return false;
  if (lane.currentTier > other.currentTier) return true;
  if (lane.currentTier < other.currentTier) return false;

  // On the same tier: compare gate damage progress
  const t1 = lane.tiles ? lane.tiles[lane.currentTier] : null;
  const t2 = other.tiles ? other.tiles[other.currentTier] : null;
  if (t1 && t2 && t1.maxHP && t2.maxHP) {
    const dmg1 = (t1.maxHP - t1.currentHP) / t1.maxHP;
    const dmg2 = (t2.maxHP - t2.currentHP) / t2.maxHP;
    if (dmg1 - dmg2 > 0.15) return true;
    if (dmg2 - dmg1 > 0.15) return false;
  }

  // If gate progress is roughly equal, do NOT falsely declare a leader just for population
  return false;
}

// Master Header Dispatcher - manages smooth connected transitions
function drawHeader(renderer, engine) {
  const ctx = renderer.ctx;
  const w = renderer.width;
  const tok = renderer.getThemeTokens();
  const t = engine.simTime;

  // 1. Base Header Background (clean: 250px phone-readable header; legacy: 180px)
  const isLegacyHeader = !!(engine.config && engine.config.presentation && engine.config.presentation.header === 'legacy');
  const headerH = isLegacyHeader ? 180 : (renderer.headerHeight || 250);
  ctx.save();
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
  ctx.restore();

  // 2. Clean header (default): question, live counts, rule/result line and gate tracker.
  //    The legacy intro card + scorecards remain available with config.presentation.header = 'legacy'.
  const headerStyle = (engine.config && engine.config.presentation && engine.config.presentation.header) || 'clean';
  if (headerStyle !== 'legacy') {
    drawCleanHeader(renderer, engine);
    return;
  }

  // Legacy State Progression Timing (Connected Presentation States)
  // State A (Opening Match Intro): t < 1.4s (full), 1.4s to 1.8s (dissolve out)
  // State B (Live Scoreboard): 1.4s to 1.8s (dissolve in), t >= 1.8s (full)
  const introFadeStart = 1.4;
  const introEnd = 1.8;

  if (t < introEnd) {
    const introAlpha = t < introFadeStart ? 1.0 : Math.max(0, 1.0 - (t - introFadeStart) / (introEnd - introFadeStart));
    drawOpeningMatchIntro(renderer, engine, introAlpha);
  }

  if (t >= introFadeStart) {
    const liveAlpha = t >= introEnd ? 1.0 : Math.min(1.0, (t - introFadeStart) / (introEnd - introFadeStart));
    drawLiveHeader(renderer, engine, liveAlpha);
  }
}

// =========================================================================
// CLEAN HEADER — minimal broadcast header (default)
// Everything shown is live race state: the question, each team's real marble count,
// how many gates each team has broken (the current gate fills as its HP drops),
// and the rule that decides the race — which turns into the result at the end.
// =========================================================================
const CLEAN_FONT = '"Inter", "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

function cleanLaneColor(renderer, lane) {
  const tok = renderer.getThemeTokens();
  const themeLane = tok.lanes && tok.lanes[lane.side];
  return (themeLane && isDefaultThemeColor(lane.color)) ? themeLane.color : (lane.color || (themeLane && themeLane.color) || '#ffffff');
}

function fitFont(ctx, text, weight, maxSize, minSize, maxWidth) {
  let size = maxSize;
  ctx.font = `${weight} ${size}px ${CLEAN_FONT}`;
  while (size > minSize && ctx.measureText(text).width > maxWidth) {
    size -= 1;
    ctx.font = `${weight} ${size}px ${CLEAN_FONT}`;
  }
  return size;
}

function drawCleanHeader(renderer, engine) {
  const ctx = renderer.ctx;
  const w = renderer.width;
  const tok = renderer.getThemeTokens();
  const isDark = renderer.isDark ?? true;
  const left = engine.lanes.left;
  const right = engine.lanes.right;
  const totalGates = engine.numStages || (left.tiles ? left.tiles.length : 6);
  const textMain = isDark ? '#f3f5f8' : '#11141a';
  const textMuted = isDark ? 'rgba(255, 255, 255, 0.55)' : '#6b7280';

  const winner = engine.winner;
  const isDraw = !!(winner && (winner.isDraw || winner.side === 'draw'));
  const leftLeads = winner ? (!isDraw && winner.side === 'left') : checkRaceLeader(left, right);
  const rightLeads = winner ? (!isDraw && winner.side === 'right') : checkRaceLeader(right, left);

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // 1. The question
  const title = (engine.config.title || '').replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '').replace(/\s+/g, ' ').trim();
  if (title) {
    fitFont(ctx, title, 850, 48, 28, w - 70);
    ctx.fillStyle = textMain;
    ctx.fillText(title, w / 2, 48);
  }

  // 2. Rule line → result line once the race is decided
  let ruleText = `FIRST THROUGH ALL ${totalGates} GATES WINS`;
  let ruleColor = textMuted;
  if (winner) {
    const winLane = winner.side === 'left' ? left : right;
    if (isDraw) ruleText = 'DEAD HEAT';
    else if (winner.isTimeout) {
      // Mirror the engine's timeout tiebreak order: gates broken → damage on current gate → marbles
      const loseLane = winLane === left ? right : left;
      const wt = winLane.currentTier || 0, lt = loseLane.currentTier || 0;
      const wTile = winLane.tiles && winLane.tiles[wt], lTile = loseLane.tiles && loseLane.tiles[lt];
      const wDmg = wTile && wTile.maxHP ? wTile.maxHP - wTile.currentHP : 0;
      const lDmg = lTile && lTile.maxHP ? lTile.maxHP - lTile.currentHP : 0;
      const reason = wt !== lt ? 'FURTHEST THROUGH THE GATES' : (wDmg !== lDmg ? `MORE DAMAGE ON GATE ${wt + 1}` : 'MORE MARBLES');
      ruleText = `${winLane.name} WINS · ${reason}`;
    }
    else ruleText = `${winLane.name} WINS · THROUGH ALL ${totalGates} GATES FIRST`;
    ruleColor = isDraw ? textMain : cleanLaneColor(renderer, winLane);
  }
  // Climax: someone is on the last gate — the rule line becomes the call
  const lastGate = !winner && !!engine.climax;
  if (lastGate) {
    ruleText = 'LAST GATE!';
    ruleColor = isDark ? '#ffb020' : '#d97706';
  }
  // Lead change: for ~1.6 s the rule line names the new leader
  const tNow = engine.videoTime ?? engine.simTime;
  const lc = engine.lastLeadChange;
  const leadAge = lc ? tNow - lc.time : Infinity;
  const leadLine = !winner && !lastGate && leadAge < 1.6 && engine.lanes[lc.side];
  if (leadLine) {
    const ll = engine.lanes[lc.side];
    ruleText = `${String(ll.name || '').toUpperCase()} TAKES THE LEAD`;
    ruleColor = cleanLaneColor(renderer, ll);
  }
  const ruleSize = winner ? 32 : (lastGate ? 36 : (leadLine ? 30 : 24));
  fitFont(ctx, ruleText, winner || lastGate || leadLine ? 900 : 700, ruleSize, 14, w - 90);
  if ('letterSpacing' in ctx) ctx.letterSpacing = winner ? '1px' : (lastGate ? '4px' : '2px');
  ctx.fillStyle = ruleColor;
  if (lastGate || leadLine) {
    const beat = lastGate
      ? 1 + 0.06 * Math.max(0, Math.sin(tNow * 9))
      : 1 + 0.18 * Math.max(0, 1 - leadAge / 0.25);       // quick pop when the lead flips
    ctx.save();
    ctx.translate(w / 2, 96);
    ctx.scale(beat, beat);
    ctx.fillText(ruleText, 0, 0);
    ctx.restore();
  } else {
    ctx.fillText(ruleText, w / 2, 96);
  }
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';

  // 3. Live marble counts (trailing team dimmed so the leader reads at a glance)
  for (const [lane, leads, other] of [[left, leftLeads, rightLeads], [right, rightLeads, leftLeads]]) {
    const cx = (renderer.worldTx || 0) + ((lane.minX + lane.maxX) / 2) * (renderer.worldScale || 1);
    const color = cleanLaneColor(renderer, lane);
    const count = lane.balls ? lane.balls.length : 0;
    const dim = other && !leads;
    ctx.globalAlpha = dim ? (isDark ? 0.5 : 0.62) : 1;
    ctx.fillStyle = color;
    const pop = Math.min(1.25, Math.max(1, lane.scoreScale || 1));
    ctx.save();
    ctx.translate(cx, 164);
    ctx.scale(pop, pop);
    const countText = count.toLocaleString();
    fitFont(ctx, countText, 900, 86, 44, 260);
    ctx.fillText(countText, 0, 0);
    // A marble next to the number: the count is marbles
    const mr = 15;
    const mx = -ctx.measureText(countText).width / 2 - mr - 12;
    const mg = ctx.createRadialGradient(mx - mr * 0.35, 2 - mr * 0.4, 1, mx, 2, mr);
    mg.addColorStop(0, '#ffffff');
    mg.addColorStop(0.35, color);
    mg.addColorStop(1, hexToRgba(color, 0.75));
    ctx.beginPath();
    ctx.arc(mx, 2, mr, 0, Math.PI * 2);
    ctx.fillStyle = mg;
    ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;

    const startBalls = lane.initialBalls ?? 1;
    // Team names sit above each lane (story layer) unless switched off; then the caption carries them
    const namesInLanes = !(engine.config.presentation && engine.config.presentation.laneNames === false);
    const caption = namesInLanes
      ? `STARTS WITH ${startBalls.toLocaleString()}`
      : `${(lane.name || '').toUpperCase()} · STARTS WITH ${startBalls.toLocaleString()}`;
    fitFont(ctx, caption, 750, 22, 12, 360);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '1.5px';
    ctx.fillStyle = textMuted;
    ctx.fillText(caption, cx, 224);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  }

  // 4. Gate tracker: one row of pips per team. Broken gates are solid; the current gate fills with damage.
  const pip = 24, gap = 8;
  const rowW = totalGates * pip + (totalGates - 1) * gap;
  const x0 = w / 2 - rowW / 2;
  ctx.fillStyle = textMuted;
  ctx.font = `750 16px ${CLEAN_FONT}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = '2px';
  ctx.fillText('GATES', w / 2, 134);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  [[left, 164], [right, 198]].forEach(([lane, y]) => {
    const color = cleanLaneColor(renderer, lane);
    for (let i = 0; i < totalGates; i++) {
      const px = x0 + i * (pip + gap);
      const tile = lane.tiles && lane.tiles[i];
      const broken = i < (lane.currentTier || 0) || (tile && !tile.intact);
      ctx.beginPath();
      ctx.roundRect(px, y - pip / 2, pip, pip, 6);
      ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.08)';
      ctx.fill();
      if (broken) {
        ctx.fillStyle = color;
        ctx.fill();
      } else if (i === (lane.currentTier || 0) && tile && tile.maxHP) {
        const dmg = Math.max(0, Math.min(1, (tile.maxHP - tile.currentHP) / tile.maxHP));
        if (dmg > 0) {
          ctx.save();
          ctx.clip();
          ctx.fillStyle = color;
          ctx.globalAlpha = 0.85;
          ctx.fillRect(px, y + pip / 2 - pip * dmg, pip, pip * dmg);
          ctx.restore();
        }
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
  });

  ctx.restore();
}

// =========================================================================
// STATE A: Opening Match Introduction (first 1.5 - 2.0 seconds)
// Premium broadcast matchup card introducing teams, counts, and objective
// =========================================================================
function drawOpeningMatchIntro(renderer, engine, alpha) {
  if (alpha <= 0.001) return;

  const ctx = renderer.ctx;
  const w = renderer.width;
  const tok = renderer.getThemeTokens();
  const isDark = renderer.isDark ?? true;
  const mTok = tok.matchupCard || {};
  const t = engine.simTime;

  const left = engine.lanes.left;
  const right = engine.lanes.right;
  const leftName = left.name || 'PURPLE';
  const rightName = right.name || 'GREEN';
  const leftTok = tok.lanes.left;
  const rightTok = tok.lanes.right;
  const leftColor = isDefaultThemeColor(left.color) ? leftTok.color : left.color;
  const rightColor = isDefaultThemeColor(right.color) ? rightTok.color : right.color;
  const leftStart = left.initialBalls ?? (left.startBalls ?? (engine.config?.lanes?.left?.startBalls ?? (left.balls ? left.balls.length : 1)));
  const rightStart = right.initialBalls ?? (right.startBalls ?? (engine.config?.lanes?.right?.startBalls ?? (right.balls ? right.balls.length : 1)));
  const leftRule = left.ruleLabel || (left.stages && left.stages[0]?.label ? `${left.stages[0].label} PER GATE` : '');
  const rightRule = right.ruleLabel || (right.stages && right.stages[0]?.label ? `${right.stages[0].label} PER GATE` : '');
  const totalGates = engine.numStages || (left.tiles ? left.tiles.length : 6);

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1.0, alpha));

  // Short purposeful entrance scale (0.97 -> 1.0 over first 0.22s)
  const entranceScale = 0.97 + 0.03 * Math.min(1.0, t / 0.22);
  const cardW = w - 60; // 1020px
  const cardH = 158;
  const cardX = 30;
  const cardY = 11;

  ctx.translate(w / 2, cardY + cardH / 2);
  ctx.scale(entranceScale, entranceScale);
  ctx.translate(-w / 2, -(cardY + cardH / 2));

  // Matchup Card Background & Subtle Elevation
  if (!isDark) {
    ctx.save();
    ctx.shadowColor = mTok.shadow || 'rgba(15, 23, 42, 0.08)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 3;
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, 14);
    ctx.fillStyle = mTok.bg || '#ffffff';
    ctx.fill();
    ctx.restore();
  } else {
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, 14);
    ctx.fillStyle = mTok.bg || 'rgba(11, 16, 28, 0.96)';
    ctx.fill();
  }

  // Card Border
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 14);
  ctx.strokeStyle = mTok.border || (isDark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(15, 23, 42, 0.12)');
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Top Title Bar: "TEAM X vs TEAM Y" and "WHO WINS THIS RACE?"
  const titleY = cardY + 22;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';


  // Question badge in top right: "WHO WINS THIS RACE?"
  const questionText = 'WHO WINS THIS RACE?';
  ctx.font = '850 12px "Inter", "Segoe UI", sans-serif';
  const qW = ctx.measureText(questionText).width + 18;
  const qX = cardX + cardW - qW - 14;
  const qY = cardY + 11;

  ctx.beginPath();
  ctx.roundRect(qX, qY, qW, 22, 11);
  ctx.fillStyle = isDark ? 'rgba(255, 215, 0, 0.12)' : 'rgba(217, 119, 6, 0.10)';
  ctx.fill();
  ctx.strokeStyle = isDark ? 'rgba(255, 215, 0, 0.40)' : 'rgba(217, 119, 6, 0.35)';
  ctx.lineWidth = 0.9;
  ctx.stroke();

  ctx.fillStyle = isDark ? '#ffd700' : '#b45309';
  ctx.textAlign = 'center';
  ctx.fillText(questionText, qX + qW / 2, qY + 11);

  // Category Hook Tag in top left:
  const hookTag = (engine.config && engine.config.narrativeRole)
    ? engine.config.narrativeRole.replace(/_/g, ' ')
    : 'HEAD-TO-HEAD DUEL';
  ctx.font = '800 11px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.60)' : 'rgba(71, 85, 105, 0.85)';
  ctx.textAlign = 'left';
  ctx.fillText(`⚡ ${hookTag}`, cardX + 18, titleY);

  // Prominent Matchup Title: "TEAM X vs TEAM Y" centered between hook tag and question badge
  let titleFontSize = 20;
  ctx.font = `900 ${titleFontSize}px "Inter", "Segoe UI", sans-serif`;
  let leftW = ctx.measureText(leftName).width;
  const vsW = 36;
  let rightW = ctx.measureText(rightName).width;
  let fullTitleW = leftW + vsW + rightW + 36;

  // Dynamically scale down title font if team names are unusually long
  const maxTitleW = qX - (cardX + 18 + ctx.measureText(`⚡ ${hookTag}`).width + 24);
  while (fullTitleW > maxTitleW && titleFontSize > 13) {
    titleFontSize--;
    ctx.font = `900 ${titleFontSize}px "Inter", "Segoe UI", sans-serif`;
    leftW = ctx.measureText(leftName).width;
    rightW = ctx.measureText(rightName).width;
    fullTitleW = leftW + vsW + rightW + 36;
  }

  const startTitleX = (w - fullTitleW) / 2;

  // Dot Left
  ctx.beginPath();
  ctx.arc(startTitleX + 8, titleY, 5.5, 0, Math.PI * 2);
  ctx.fillStyle = leftColor;
  ctx.fill();

  ctx.fillStyle = leftColor;
  ctx.textAlign = 'left';
  ctx.fillText(leftName, startTitleX + 18, titleY);

  // VS text
  ctx.font = `900 ${Math.max(12, titleFontSize - 4)}px "Inter", "Segoe UI", sans-serif`;
  ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.60)' : 'rgba(15, 23, 42, 0.55)';
  ctx.textAlign = 'center';
  ctx.fillText('VS', startTitleX + 18 + leftW + vsW / 2, titleY);

  // Right team name
  ctx.font = `900 ${titleFontSize}px "Inter", "Segoe UI", sans-serif`;
  ctx.fillStyle = rightColor;
  ctx.textAlign = 'left';
  ctx.fillText(rightName, startTitleX + 18 + leftW + vsW, titleY);

  // Dot Right
  ctx.beginPath();
  ctx.arc(startTitleX + 18 + leftW + vsW + rightW + 10, titleY, 5.5, 0, Math.PI * 2);
  ctx.fillStyle = rightColor;
  ctx.fill();

  // Divider line
  ctx.beginPath();
  ctx.moveTo(cardX + 16, cardY + 41);
  ctx.lineTo(cardX + cardW - 16, cardY + 41);
  ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.07)';
  ctx.lineWidth = 1.0;
  ctx.stroke();

  // -------------------------------------------------------------
  // THREE HORIZONTAL PRESENTATION BLOCKS (Y = 48 to 146)
  // -------------------------------------------------------------
  const blockY = cardY + 49;
  const blockH = 96;

  // 1. Left Team Block (Width 304px, X = cardX + 16)
  const leftBoxX = cardX + 16;
  const leftBoxW = 304;
  drawIntroTeamBox(ctx, leftBoxX, blockY, leftBoxW, blockH, leftName, leftColor, leftStart, leftRule, isDark, mTok, left);

  // 2. Right Team Block (Width 304px, X = cardX + cardW - 320)
  const rightBoxX = cardX + cardW - 16 - 304;
  const rightBoxW = 304;
  drawIntroTeamBox(ctx, rightBoxX, blockY, rightBoxW, blockH, rightName, rightColor, rightStart, rightRule, isDark, mTok, right);

  // 3. Center Objective & Transition Box (Width 348px, X centered)
  const centerBoxX = cardX + (cardW - 348) / 2;
  const centerBoxW = 348;

  ctx.beginPath();
  ctx.roundRect(centerBoxX, blockY, centerBoxW, blockH, 10);
  ctx.fillStyle = mTok.objectiveBg || (isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(15, 23, 42, 0.04)');
  ctx.fill();
  ctx.strokeStyle = mTok.objectiveBorder || (isDark ? 'rgba(255, 255, 255, 0.10)' : 'rgba(15, 23, 42, 0.08)');
  ctx.lineWidth = 1.0;
  ctx.stroke();

  // Win Condition Label
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 11px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.60)' : 'rgba(71, 85, 105, 0.85)';
  ctx.fillText('🏁 RACE WIN CONDITION', centerBoxX + centerBoxW / 2, blockY + 18);

  // Win Condition Value: First to clear final gate / configured objective
  const rawWinCond = engine.config?.winCondition || engine.config?.objective;
  const winConditionText = rawWinCond ? String(rawWinCond).toUpperCase() : `FIRST TO CLEAR GATE ${totalGates}`;
  ctx.font = '900 15px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = isDark ? '#ffffff' : '#0f172a';
  ctx.fillText(winConditionText, centerBoxX + centerBoxW / 2, blockY + 38);

  // Dynamic Transition CTA Pill: "MAKE YOUR PREDICTION" -> "RACE STARTS NOW"
  const isStarting = (t >= 1.25);
  const pillW = 240;
  const pillH = 26;
  const pillX = centerBoxX + (centerBoxW - pillW) / 2;
  const pillY = blockY + 58;

  ctx.beginPath();
  ctx.roundRect(pillX, pillY, pillW, pillH, 13);
  if (isStarting) {
    const pulse = Math.sin(t * 18) * 0.2 + 0.8;
    ctx.fillStyle = isDark ? `rgba(255, 215, 0, ${0.20 * pulse})` : `rgba(217, 119, 6, ${0.16 * pulse})`;
    ctx.fill();
    ctx.strokeStyle = tok.celebration.gold;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.font = '900 12px "Inter", "Segoe UI", sans-serif';
    ctx.fillStyle = tok.celebration.gold;
    ctx.fillText('⚡ RACE STARTS NOW!', pillX + pillW / 2, pillY + pillH / 2);
  } else {
    ctx.fillStyle = mTok.pillBg || (isDark ? 'rgba(255, 215, 0, 0.12)' : 'rgba(217, 119, 6, 0.08)');
    ctx.fill();
    ctx.strokeStyle = mTok.pillBorder || (isDark ? 'rgba(255, 215, 0, 0.40)' : 'rgba(217, 119, 6, 0.30)');
    ctx.lineWidth = 0.8;
    ctx.stroke();

    ctx.font = '850 11px "Inter", "Segoe UI", sans-serif';
    ctx.fillStyle = mTok.pillText || (isDark ? '#ffd700' : '#b45309');
    ctx.fillText('🎯 MAKE YOUR PREDICTION', pillX + pillW / 2, pillY + pillH / 2);
  }

  // Dual Team Bottom Border Accent Line
  ctx.beginPath();
  ctx.roundRect(cardX + 2, cardY + cardH - 3.5, cardW / 2 - 2, 2.5, [0, 0, 0, 8]);
  ctx.fillStyle = leftColor;
  ctx.fill();

  ctx.beginPath();
  ctx.roundRect(cardX + cardW / 2, cardY + cardH - 3.5, cardW / 2 - 2, 2.5, [0, 0, 8, 0]);
  ctx.fillStyle = rightColor;
  ctx.fill();

  ctx.restore();
}

function drawIntroTeamBox(ctx, x, y, w, h, name, color, startBalls, ruleLabel, isDark, mTok, lane = null) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fillStyle = mTok.teamBoxBg || (isDark ? 'rgba(14, 19, 32, 0.90)' : '#f8fafc');
  ctx.fill();
  ctx.strokeStyle = hexToRgba(color, isDark ? 0.35 : 0.40);
  ctx.lineWidth = 1.0;
  ctx.stroke();

  // Top accent bar
  ctx.beginPath();
  ctx.roundRect(x + 1, y + 1, w - 2, 3, [8, 8, 0, 0]);
  ctx.fillStyle = color;
  ctx.fill();

  // Rule badge on right
  let rW = 0;
  if (ruleLabel) {
    ctx.font = '800 10px "Inter", "Segoe UI", sans-serif';
    rW = ctx.measureText(ruleLabel).width + 12;
    const rX = x + w - rW - 10;
    ctx.beginPath();
    ctx.roundRect(rX, y + 9, rW, 18, 9);
    ctx.fillStyle = hexToRgba(color, isDark ? 0.16 : 0.12);
    ctx.fill();
    ctx.strokeStyle = hexToRgba(color, 0.30);
    ctx.lineWidth = 0.8;
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ruleLabel, rX + rW / 2, y + 18);
  }

  // Team Identity Row (Y = y + 18)
  ctx.beginPath();
  ctx.arc(x + 16, y + 18, 5, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();

  // Dynamic font sizing for team name to prevent collision with rule badge
  let nameFontSize = 13;
  ctx.font = `900 ${nameFontSize}px "Inter", "Segoe UI", sans-serif`;
  const maxNameW = ruleLabel ? (w - rW - 44) : (w - 38);
  while (ctx.measureText(name).width > maxNameW && nameFontSize > 9) {
    nameFontSize--;
    ctx.font = `900 ${nameFontSize}px "Inter", "Segoe UI", sans-serif`;
  }
  ctx.fillStyle = color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, x + 26, y + 18);

  // Large Starting Marbles Numeral (Y = y + 48) - Measure BEFORE changing font!
  ctx.font = '950 28px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = isDark ? '#ffffff' : '#0f172a';
  ctx.textAlign = 'left';
  const numStr = startBalls.toLocaleString();
  const numW = ctx.measureText(numStr).width;
  ctx.fillText(numStr, x + 16, y + 50);

  // Label directly beside starting number with exact clearance
  ctx.font = '850 11px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.65)' : 'rgba(71, 85, 105, 0.90)';
  ctx.fillText('STARTING MARBLES', x + 16 + numW + 8, y + 50);

  // Meaningful growth mechanic / stage target rather than redundant "START OF RACE COUNT"
  const effectText = ruleLabel
    ? `GATE EFFECT: ${ruleLabel}`
    : (lane?.formulaName ? `RULE: ${lane.formulaName}` : `STAGE TARGET: ${lane?.tiles ? lane.tiles.length : 6} GATES`);
  ctx.font = '800 10px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.50)' : 'rgba(71, 85, 105, 0.85)';
  ctx.fillText(effectText, x + 16, y + 78);

  ctx.restore();
}

// =========================================================================
// STATE B: Live Competition Header (after introduction)
// Compact, clear scoreboard distinguishing population vs race progression
// =========================================================================
function drawLiveHeader(renderer, engine, alpha = 1.0) {
  if (alpha <= 0.001) return;

  const ctx = renderer.ctx;
  const w = renderer.width;
  const tok = renderer.getThemeTokens();
  const left = engine.lanes.left;
  const right = engine.lanes.right;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1.0, alpha));

  // 1. Compact Title Bar (Height 34px, Y = 10 to 44)
  const rawTitle = engine.config.title || 'PURPLE VS GREEN';
  const cleanTitle = rawTitle.replace(/[⚡🔥🏆😱👑🌿]/g, '').trim();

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

  ctx.font = '900 15px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = tok.header.titleColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(cleanTitle, w / 2, barY + barH / 2);

  // 2. Scorecards
  const isLeftLeader = checkRaceLeader(left, right);
  const isRightLeader = checkRaceLeader(right, left);
  const isMatchDraw = engine.winner && (!!engine.winner.isDraw || engine.winner.side === 'draw');
  const isLeftWinner = !isMatchDraw && engine.winner && engine.winner.side === 'left';
  const isRightWinner = !isMatchDraw && engine.winner && engine.winner.side === 'right';

  const cardCenterY = 114;
  drawScoreCard(renderer, left, 285, cardCenterY, isLeftLeader, isLeftWinner, engine);
  drawScoreCard(renderer, right, 795, cardCenterY, isRightLeader, isRightWinner, engine);

  // 3. Consolidated Unified Race Progress Component (Centered between scorecards)
  drawUnifiedProgress(renderer, engine, w / 2, cardCenterY);

  ctx.restore();
}

// Consolidated Gate Progress Bar & Race Progression Tracker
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

  // Background with subtle elevation in light mode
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
    ctx.fillStyle = 'rgba(9, 14, 24, 0.85)';
    ctx.fill();
  }
  ctx.strokeStyle = tok.scoreboard.cardBorder;
  ctx.lineWidth = 1.0;
  ctx.stroke();

  // 1. Top: Active Gate Progression Label
  const leadingTier = Math.max(left.currentTier || 0, right.currentTier || 0);
  const totalGates = engine.numStages || (left.tiles ? left.tiles.length : 6);
  const currentGate = Math.min(totalGates, leadingTier + 1);

  ctx.font = '850 12px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = tok.header.titleColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`GATE ${currentGate} OF ${totalGates}`, centerX, panelY + 18);

  // 2. Middle: Consolidated Gate Progression Track (Dynamic scaling for any stage count)
  const segGap = totalGates > 10 ? 2 : (totalGates > 7 ? 3 : 4);
  const availW = panelW - 32;
  const segW = Math.max(4, Math.floor((availW - (totalGates - 1) * segGap) / totalGates));
  const totalTrackW = totalGates * segW + (totalGates - 1) * segGap;
  const startTrackX = centerX - totalTrackW / 2;
  const segH = 7;
  const segY = panelY + 36;

  for (let g = 0; g < totalGates; g++) {
    const sx = startTrackX + g * (segW + segGap);
    const leftCleared = (left.currentTier || 0) > g || left.reachedBottom;
    const rightCleared = (right.currentTier || 0) > g || right.reachedBottom;
    const isActive = (g === leadingTier);

    ctx.beginPath();
    ctx.roundRect(sx, segY, segW, segH, 3);

    if (leftCleared && rightCleared) {
      ctx.fillStyle = tok.celebration.gold;
    } else if (rightCleared) {
      ctx.fillStyle = isDefaultThemeColor(right.color) ? tok.lanes.right.color : right.color;
    } else if (leftCleared) {
      ctx.fillStyle = isDefaultThemeColor(left.color) ? tok.lanes.left.color : left.color;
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

  // 3. Race Progression Status (Truthful to simulation gate progress)
  const leftCount = left.balls ? left.balls.length : 0;
  const rightCount = right.balls ? right.balls.length : 0;
  const leftName = left.name || 'PURPLE';
  const rightName = right.name || 'GREEN';
  const leftColor = isDefaultThemeColor(left.color) ? tok.lanes.left.color : left.color;
  const rightColor = isDefaultThemeColor(right.color) ? tok.lanes.right.color : right.color;

  let raceStatusText = 'TIED AT GATE 1';
  let raceStatusColor = tok.scoreboard.statusActive;

  if (engine.winner) {
    const isDraw = !!engine.winner.isDraw || engine.winner.side === 'draw';
    if (isDraw) {
      raceStatusText = 'OFFICIAL DRAW';
    } else {
      const winSide = engine.winner.name || (engine.winner.side === 'left' ? leftName : rightName);
      raceStatusText = `${winSide} WINS!`;
      raceStatusColor = engine.winner.side === 'left' ? leftColor : tok.celebration.gold;
    }
  } else if ((left.currentTier || 0) > (right.currentTier || 0)) {
    raceStatusText = `${leftName} AHEAD (G${(left.currentTier || 0) + 1})`;
    raceStatusColor = leftColor;
  } else if ((right.currentTier || 0) > (left.currentTier || 0)) {
    raceStatusText = `${rightName} AHEAD (G${(right.currentTier || 0) + 1})`;
    raceStatusColor = rightColor;
  } else {
    raceStatusText = `TIED AT GATE ${currentGate}`;
  }

  ctx.font = '850 12px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = raceStatusColor;
  ctx.fillText(raceStatusText, centerX, panelY + 66);

  // 4. Restrained Population Comparison Indicator Bar
  // Unambiguously labeled as population so viewers understand population != gate progress
  const meterW = 160;
  const meterH = 4;
  const meterX = centerX - meterW / 2;
  const meterY = panelY + 92;

  const totalBalls = leftCount + rightCount;
  const leftRatio = totalBalls > 0 ? (leftCount / totalBalls) : 0.5;

  ctx.beginPath();
  ctx.roundRect(meterX, meterY, meterW, meterH, 2);
  ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.08)';
  ctx.fill();

  const leftBarW = Math.round(meterW * leftRatio);
  if (leftBarW > 0) {
    ctx.beginPath();
    ctx.roundRect(meterX, meterY, leftBarW, meterH, 2);
    ctx.fillStyle = leftColor;
    ctx.fill();
  }

  if (meterW - leftBarW > 0) {
    ctx.beginPath();
    ctx.roundRect(meterX + leftBarW, meterY, meterW - leftBarW, meterH, 2);
    ctx.fillStyle = rightColor;
    ctx.fill();
  }

  // Micro label under population bar
  ctx.font = '800 9px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.45)' : 'rgba(71, 85, 105, 0.70)';
  ctx.fillText(`POPULATION: ${leftCount} vs ${rightCount}`, centerX, panelY + 104);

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

  // Status Badge (only when supported by simulation state)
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
    badgeBg = isDark ? 'rgba(255, 255, 255, 0.08)' : hexToRgba(laneColor, 0.15);
  }

  let badgeW = 0;
  if (badgeText) {
    ctx.font = '800 11px "Inter", "Segoe UI", sans-serif';
    const bW = ctx.measureText(badgeText).width + 16;
    const bX = cardX + cardW - 14 - bW;
    badgeW = bW;
    ctx.beginPath();
    ctx.roundRect(bX, cardY + 9, bW, 22, 11);
    ctx.fillStyle = badgeBg;
    ctx.fill();
    ctx.strokeStyle = isWinner ? tok.celebration.gold : (isLeader ? laneColor : tok.scoreboard.cardBorder);
    ctx.lineWidth = 0.8;
    ctx.stroke();

    ctx.fillStyle = badgeColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, bX + bW / 2, cardY + 20);
  }

  // Dynamic font sizing for team name to prevent collision with badge
  let teamFontSize = 14;
  ctx.font = `850 ${teamFontSize}px "Inter", "Segoe UI", sans-serif`;
  const maxTeamW = badgeW > 0 ? (cardW - 48 - badgeW) : (cardW - 44);
  while (ctx.measureText(teamName).width > maxTeamW && teamFontSize > 9) {
    teamFontSize--;
    ctx.font = `850 ${teamFontSize}px "Inter", "Segoe UI", sans-serif`;
  }

  ctx.fillStyle = laneColor;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  // Crisp circular team color dot
  ctx.beginPath();
  ctx.arc(cardX + 20, cardY + 20, 5.5, 0, Math.PI * 2);
  ctx.fillStyle = laneColor;
  ctx.fill();

  ctx.fillText(teamName, cardX + 32, cardY + 20);

  // 2. Middle: Large, Crisp Current Population Numeral
  const actualMarbles = lane.balls ? lane.balls.length : 0;
  const startBalls = lane.initialBalls ?? (lane.startBalls ?? (engine?.config?.lanes?.[lane.side]?.startBalls ?? 1));

  ctx.font = '950 40px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = tok.scoreboard.numberColor;
  if (isWinner) {
    ctx.shadowColor = laneColor;
    ctx.shadowBlur = 8;
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(actualMarbles.toLocaleString(), centerX, cardY + 58);
  ctx.shadowBlur = 0;

  // 3. Unambiguous Population Labels: Current + Starting Count (Mathematically Centered)
  const prefix = 'LIVE POPULATION';
  const suffix = ` · START: ${startBalls.toLocaleString()}`;
  ctx.font = '850 11px "Inter", "Segoe UI", sans-serif';
  const pW = ctx.measureText(prefix).width;
  ctx.font = '750 11px "Inter", "Segoe UI", sans-serif';
  const sW = ctx.measureText(suffix).width;
  const totalW = pW + sW;
  const startX = centerX - totalW / 2;

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = '850 11px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = isDark ? '#e2e8f0' : '#475569';
  ctx.fillText(prefix, startX, cardY + 92);

  ctx.font = '750 11px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.50)' : 'rgba(100, 116, 139, 0.80)';
  ctx.fillText(suffix, startX + pW, cardY + 92);

  ctx.restore();
}

if (typeof window !== 'undefined') {
  window.drawHeader = drawHeader;
  window.drawScoreCard = drawScoreCard;
  window.drawUnifiedProgress = drawUnifiedProgress;
  window.drawOpeningMatchIntro = drawOpeningMatchIntro;
  window.drawLiveHeader = drawLiveHeader;
  window.checkRaceLeader = checkRaceLeader;
  window.isDefaultThemeColor = isDefaultThemeColor;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    drawHeader,
    drawScoreCard,
    drawUnifiedProgress,
    drawOpeningMatchIntro,
    drawLiveHeader,
    checkRaceLeader,
    isDefaultThemeColor
  };
}
