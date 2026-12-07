// Multiplying Ball Race - Story Layer (clean presentation)
// The opening hook card and the team names that sit at the top of each lane.
//
// Opening card (first ~1.25 s of video, while the first marbles are already falling):
//   presentation.intro = 'vs'        both names huge with VS between them and each team's starting marbles
//                      = 'question'  the video's question, huge, with the two names under it
//                      = 'none'      straight into the race
// Frame 0 is what a viewer sees before deciding to keep watching, and the default Reels cover, so
// the rivalry is readable in a fraction of a second.

const STORY_FONT = '"Inter", "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

function storyIsClean(engine) {
  return !(engine.config && engine.config.presentation && engine.config.presentation.header === 'legacy');
}

function storyLaneColor(renderer, lane) {
  const tok = renderer.getThemeTokens();
  const themeLane = tok.lanes && tok.lanes[lane.side];
  const c = (lane.color || '').toLowerCase();
  const isDefault = !c || ['#cb72ff', '#c084fc', '#79ef43', '#4ade80', '#7e22ce', '#15803d', '#7c3aed', '#059669'].includes(c);
  return (themeLane && isDefault) ? themeLane.color : (lane.color || '#ffffff');
}

function storyFit(ctx, text, weight, maxSize, minSize, maxWidth) {
  let size = maxSize;
  ctx.font = `${weight} ${size}px ${STORY_FONT}`;
  while (size > minSize && ctx.measureText(text).width > maxWidth) {
    size -= 2;
    ctx.font = `${weight} ${size}px ${STORY_FONT}`;
  }
  return size;
}

// Splits a title into at most 3 lines that fit maxWidth at the given size.
function storyWrap(ctx, text, maxWidth) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = word; } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

// Screen space: each team's name pinned just under the header, horizontally following its lane
// through camera moves, so viewers always know which side is theirs (world-space labels slide
// under the header when the camera pushes in).
function drawLaneNames(renderer, engine) {
  if (!storyIsClean(engine)) return;
  const p = engine.config.presentation || {};
  if (p.laneNames === false) return;
  const ctx = renderer.ctx;
  const isDark = renderer.isDark ?? true;
  const ws = renderer.worldScale || 1, wtx = renderer.worldTx || 0;
  const cam = (renderer.director && renderer.director.camera) || { zoom: 1, panX: 0 };
  const cx = renderer.width / 2;
  const y = (renderer.headerHeight || 250) + 36;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const side of ['left', 'right']) {
    const lane = engine.lanes[side];
    const name = String(lane.name || '').toUpperCase();
    if (!name) continue;
    storyFit(ctx, name, 900, 40, 20, (lane.width - 60) * ws);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '1px';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 8;
    ctx.strokeStyle = isDark ? 'rgba(5, 8, 16, 0.85)' : 'rgba(255, 255, 255, 0.92)';
    const worldX = (lane.minX + lane.maxX) / 2;
    const x = wtx + ws * (cx + (worldX - cx) * cam.zoom + cam.panX);
    ctx.strokeText(name, x, y);
    ctx.fillStyle = storyLaneColor(renderer, lane);
    ctx.fillText(name, x, y);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  }
  ctx.restore();
}

// Screen space: the opening card.
function drawIntroCard(renderer, engine) {
  if (!storyIsClean(engine)) return;
  const p = engine.config.presentation || {};
  const style = p.intro || 'none';
  if (style === 'none') return;
  const t = engine.videoTime ?? engine.simTime;
  const HOLD = 0.8, FADE = 0.45;
  if (t > HOLD + FADE) return;
  const alpha = t < HOLD ? 1 : Math.max(0, 1 - (t - HOLD) / FADE);
  const ease = (x) => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
  const scale = t < HOLD ? 1.05 - 0.05 * ease(t / 0.3) : 1 + 0.06 * ease((t - HOLD) / FADE);

  const ctx = renderer.ctx;
  const w = renderer.width, h = renderer.height;
  const isDark = renderer.isDark ?? true;
  const top = renderer.headerHeight || 250;
  const textMain = isDark ? '#f5f7fa' : '#0f172a';
  const textMuted = isDark ? 'rgba(255, 255, 255, 0.62)' : 'rgba(51, 65, 85, 0.85)';
  const left = engine.lanes.left, right = engine.lanes.right;
  const cy = top + (h - top) * 0.42;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = isDark ? 'rgba(5, 8, 16, 0.78)' : 'rgba(246, 248, 251, 0.86)';
  ctx.fillRect(0, top, w, h - top);
  ctx.translate(w / 2, cy);
  ctx.scale(scale, scale);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';

  const plural = (n) => `${Number(n).toLocaleString()} MARBLE${Number(n) === 1 ? '' : 'S'}`;
  // Rematch record so far (left–right), from the permanent history
  const series = p.series && (p.series.left + p.series.right) > 0 ? p.series : null;
  const seriesText = series ? `REMATCH · SERIES ${series.left}–${series.right}` : '';
  const seriesColor = isDark ? '#ffcf4d' : '#b45309';
  if (style === 'question' && engine.config.title) {
    const title = String(engine.config.title).toUpperCase();
    let size = 104;
    let lines;
    for (;;) {
      ctx.font = `900 ${size}px ${STORY_FONT}`;
      lines = storyWrap(ctx, title, w - 110);
      if (lines.length <= 3 || size <= 60) break;
      size -= 6;
    }
    const lh = size * 1.08;
    const y0 = -((lines.length - 1) * lh) / 2 - 40;
    ctx.fillStyle = textMain;
    lines.forEach((ln, i) => ctx.fillText(ln, 0, y0 + i * lh));
    // The two sides, in their colours
    const yNames = y0 + (lines.length - 1) * lh + size * 0.6 + 70;
    const ln = String(left.name || '').toUpperCase(), rn = String(right.name || '').toUpperCase();
    storyFit(ctx, `${ln}   VS   ${rn}`, 850, 44, 24, w - 120);
    const vsW = ctx.measureText('   VS   ').width, lw = ctx.measureText(ln).width, rw = ctx.measureText(rn).width;
    const x0 = -(lw + vsW + rw) / 2;
    ctx.textAlign = 'left';
    ctx.fillStyle = storyLaneColor(renderer, left); ctx.fillText(ln, x0, yNames);
    ctx.fillStyle = textMuted; ctx.fillText('   VS   ', x0 + lw, yNames);
    ctx.fillStyle = storyLaneColor(renderer, right); ctx.fillText(rn, x0 + lw + vsW, yNames);
    if (series) {
      ctx.textAlign = 'center';
      ctx.font = `850 30px ${STORY_FONT}`;
      ctx.fillStyle = seriesColor;
      ctx.fillText(seriesText, 0, yNames + 64);
    }
  } else {
    // 'vs': NAME / VS / NAME, each with its starting marbles
    const rows = [[left, -190], [right, 190]];
    for (const [lane, y] of rows) {
      const name = String(lane.name || '').toUpperCase();
      storyFit(ctx, name, 900, 132, 54, w - 100);
      ctx.lineWidth = 10;
      ctx.strokeStyle = isDark ? 'rgba(5, 8, 16, 0.9)' : 'rgba(255, 255, 255, 0.95)';
      ctx.strokeText(name, 0, y);
      ctx.fillStyle = storyLaneColor(renderer, lane);
      ctx.fillText(name, 0, y);
      ctx.font = `750 32px ${STORY_FONT}`;
      if ('letterSpacing' in ctx) ctx.letterSpacing = '3px';
      ctx.fillStyle = textMuted;
      ctx.fillText(`STARTS WITH ${plural(lane.initialBalls ?? 1)}`, 0, y + 92);
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    }
    ctx.font = `900 76px ${STORY_FONT}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = '10px';
    ctx.fillStyle = textMain;
    ctx.fillText('VS', 6, -10);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    if (series) {
      ctx.font = `850 30px ${STORY_FONT}`;
      if ('letterSpacing' in ctx) ctx.letterSpacing = '3px';
      ctx.fillStyle = seriesColor;
      ctx.fillText(seriesText, 0, 62);
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    }
  }
  ctx.restore();
}

// Screen space: the end card. Appears ~1.5 s after the winner lands (after WINNER), held to the end.
// presentation.endCard = { question, callToAction, handle } from config/branding.json; handle optional.
// Centred in the empty middle of the screen: clear of the result, the piles, and the bottom/right
// areas that Shorts and Reels cover with their own buttons.
function drawEndCard(renderer, engine) {
  if (!storyIsClean(engine)) return;
  const card = engine.config.presentation && engine.config.presentation.endCard;
  if (!card || engine.winnerVideoTime == null) return;
  const t = (engine.videoTime ?? engine.simTime) - engine.winnerVideoTime - 1.5;
  if (t < 0) return;
  const a = Math.min(1, t / 0.35);
  const ease = 1 - Math.pow(1 - a, 3);
  const ctx = renderer.ctx;
  const w = renderer.width;
  const isDark = renderer.isDark ?? true;
  const lines = [
    card.question ? { text: card.question, size: 46, weight: 900, color: isDark ? '#f5f7fa' : '#0f172a', spacing: '1px' } : null,
    card.callToAction ? { text: card.callToAction, size: 32, weight: 850, color: isDark ? '#ffcf4d' : '#b45309', spacing: '2px' } : null,
    card.handle ? { text: card.handle, size: 30, weight: 800, color: isDark ? 'rgba(255, 255, 255, 0.72)' : 'rgba(51, 65, 85, 0.9)', spacing: '1px' } : null
  ].filter(Boolean);
  if (!lines.length) return;
  const gap = 18;
  const contentH = lines.reduce((s, l) => s + l.size, 0) + gap * (lines.length - 1);
  const cardW = 900, cardH = contentH + 76;
  const cx = w / 2, cy = 1030 + (1 - ease) * 40;

  ctx.save();
  ctx.globalAlpha = ease;
  if (!isDark) { ctx.shadowColor = 'rgba(15, 23, 42, 0.18)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 6; }
  ctx.beginPath();
  ctx.roundRect(cx - cardW / 2, cy - cardH / 2, cardW, cardH, 28);
  ctx.fillStyle = isDark ? 'rgba(8, 11, 20, 0.92)' : 'rgba(255, 255, 255, 0.96)';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(15, 23, 42, 0.12)';
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let y = cy - contentH / 2;
  for (const l of lines) {
    storyFit(ctx, l.text, l.weight, l.size, 20, cardW - 80);
    if ('letterSpacing' in ctx) ctx.letterSpacing = l.spacing;
    ctx.fillStyle = l.color;
    ctx.fillText(l.text, cx, y + l.size / 2);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    y += l.size + gap;
  }
  ctx.restore();
}

if (typeof window !== 'undefined') {
  window.drawLaneNames = drawLaneNames;
  window.drawIntroCard = drawIntroCard;
  window.drawEndCard = drawEndCard;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { drawLaneNames, drawIntroCard, drawEndCard };
}
