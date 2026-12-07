// Mobile-first composition and truthful, single-layer competition HUD.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MarbleLabMobileExperience = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const TITLES = { multiplication_vs_speed: 'CLONES vs SPEED', giant_vs_swarm: 'GIANT vs SWARM',
    gravity_vs_chaos: 'NORMAL vs CHAOS GRAVITY', comeback_machine: 'UNDERDOG vs FAVORITE',
    last_marble_standing: 'SURVIVAL ARENA', split_vs_shield: 'SPLIT vs SHIELD',
    impossible_gate: 'SHRINKING GATES', one_life_challenge: 'ONE LIFE ONLY' };
  const NAMES = { multiplication_vs_speed: ['CLONES','SPEED'], giant_vs_swarm: ['GIANT','SWARM'],
    gravity_vs_chaos: ['NORMAL','CHAOS'], comeback_machine: ['UNDERDOG','FAVORITE'],
    split_vs_shield: ['SPLIT','SHIELD'] };
  const finite = (v, d) => Number.isFinite(v) ? v : d;

  function viewport(w, h) {
    return { x: w * 0.035, y: h * 0.185, width: w * 0.835, height: h * 0.655 };
  }
  function boundsOfBalls(balls) {
    if (!balls.length) return null;
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (const b of balls) {
      left = Math.min(left, b.x - b.radius); right = Math.max(right, b.x + b.radius);
      top = Math.min(top, b.y - b.radius); bottom = Math.max(bottom, b.y + b.radius);
    }
    return { left, right, top, bottom };
  }
  function layout(state, w, h, directive = {}) {
    const a = state.arena;
    const v = viewport(w, h);
    const left = a.leftX - 14, right = a.rightX + 14;
    const top = a.topY - 14, bottom = a.bottomY + 14;
    const aw = right - left, ah = bottom - top;
    const fit = Math.min(v.width / aw, v.height / ah);
    const base = fit * 0.96;
    const balls = (state.balls || []).filter(b => !b.eliminated && b.active !== false);
    let scale = Math.min(fit, base * clamp(finite(directive.zoom, 1), 0.98, 1.18));
    let focus = false;
    const bounds = boundsOfBalls(balls);
    // Only the sparse survival climax can crop the arena. Every surviving
    // ball (and a local margin) remains visible. Other modes retain both lanes.
    if (state.winCondition === 'last_standing' && bounds && balls.length <= 8 && state.simTime > 3) {
      const margin = 112;
      const focusFit = Math.min(v.width / (bounds.right - bounds.left + margin * 2),
        v.height / (bounds.bottom - bounds.top + margin * 2));
      const strength = clamp((9 - balls.length) / 8, 0, 1);
      scale = Math.max(scale, Math.min(focusFit, fit * (1 + 0.65 * strength)));
      focus = scale > fit + 0.001;
    }
    let x = v.x + (v.width - aw * scale) / 2;
    let y = v.y + (v.height - ah * scale) / 2;
    const centeredX = x, centeredY = y;
    if (focus && bounds) {
      const cx = (bounds.left + bounds.right) / 2, cy = (bounds.top + bounds.bottom) / 2;
      x = v.x + v.width / 2 - (cx - left) * scale;
      y = v.y + v.height / 2 - (cy - top) * scale;
    } else {
      x = clamp(x + finite(directive.panX, 0) * scale, v.x, v.x + v.width - aw * scale);
      y = clamp(y + finite(directive.panY, 0) * scale, v.y, v.y + v.height - ah * scale);
    }
    return { x, y, left, top, scale, relativeZoom: scale / base, focus,
      pan: Math.hypot(x - centeredX, y - centeredY), viewport: v };
  }

  function smoothFocus(current, target, state, dt) {
    if (!current || !target.focus || !current.focus) return target;
    const a = 1 - Math.exp(-Math.max(0, dt) * 10);
    const scale = current.scale + (target.scale - current.scale) * a;
    const x = current.x + (target.x - current.x) * a;
    const y = current.y + (target.y - current.y) * a;
    const b = boundsOfBalls(state.balls || []);
    if (!b) return target;
    const v = target.viewport;
    // Never interpolate into a crop that clips an actual marble.
    if (x + (b.left - target.left) * scale < v.x ||
        x + (b.right - target.left) * scale > v.x + v.width ||
        y + (b.top - target.top) * scale < v.y ||
        y + (b.bottom - target.top) * scale > v.y + v.height) return target;
    return { ...target, x, y, scale, relativeZoom: target.relativeZoom * scale / target.scale };
  }

  function shortScore(n) {
    return Number.isFinite(n) ? (Number.isInteger(n) ? String(n) : n.toFixed(1)) : '–';
  }
  function scoreUnit(state) {
    return ({ most_laps: 'LAPS', barrier_damage: 'DAMAGE', last_standing: 'ALIVE',
      first_to_finish: 'FINISHED' })[state.winCondition] || 'POINTS';
  }
  function teamScore(state, team) {
    return state.winCondition === 'last_standing' ? team.activeCount :
      state.winCondition === 'first_to_finish' ? team.finishedCount : team.metric;
  }
  function rulesText(state) {
    if (state.winCondition === 'last_standing') return 'MOST SURVIVORS WIN';
    if (state.winCondition === 'barrier_damage') return 'MOST DAMAGE WINS';
    if (state.winCondition === 'most_laps') return 'MOST LAPS WINS';
    if (state.winCondition === 'first_to_finish') return 'FIRST TO ' + state.finishTarget + ' WINS';
    return 'MOST POINTS WINS';
  }
  // One event-driven caption at most. Repetitive contacts and generic gate
  // names never become headline text. No narrative forecast can reveal a winner.
  function currentMoment(state) {
    if (state.isFinished) return null;
    const events = state.events || [];
    const now = state.simTime;
    let best = null;
    for (let i = events.length - 1; i >= 0; i--) {
      const e = events[i];
      const age = now - e.time;
      if (age > 1.15) break;
      if (age < 0) continue;
      const table = {
        comeback_trigger: ['PRESSES UNLOCKED!', 10], barrier_break: ['BLOCK SMASHED!', 8],
        tile_break: ['TILE SHATTERED!', 7], tile_boost: ['BOOST!', 3],
        multiplication: ['+' + (e.data?.delta || 1) + ' CLONE', 4],
        gravity_shift: [e.data?.gy < 0 ? 'GRAVITY FLIPS!' : 'GRAVITY SHIFTS', 6],
        elimination: ['OUT!', 2], lead: ['LEAD CHANGE!', 5]
      };
      const entry = table[e.type];
      if (!entry || (e.type === 'lead' && !(e.data?.leadChanges > 0))) continue;
      const priority = entry[1] - age * 2;
      if (!best || priority > best.priority) best = { text: entry[0], priority, eventId: e.id,
        color: state.teams?.find(t => t.id === e.teamId)?.color || '#e5e7eb' };
    }
    return best;
  }
  function text(ctx, value, x, y, width, size, color, align = 'center') {
    const valueString = String(value);
    ctx.textAlign = align; ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    let font = size;
    do { ctx.font = '900 ' + font + 'px Arial, sans-serif';
      if (ctx.measureText(valueString).width <= width || font <= 22) break;
      font -= 2;
    } while (font > 22);
    ctx.fillText(valueString, x, y, width);
  }
  function drawHUD(ctx, state, w, h, videoTime, theme) {
    if (!state.teams?.length) return;
    const v = viewport(w, h);
    const center = v.x + v.width / 2;
    const light = theme === 'light_clean';
    const primary = light ? '#102034' : '#f1f5ff';
    const muted = light ? '#465970' : '#bdcbdc';
    const card = light ? '#e6edf4' : '#142237';
    const done = state.isFinished === true;
    const winner = done ? state.teams.find(t => t.id === state.result?.winnerId) : null;
    const opening = !done && videoTime < 1.35;
    const names = NAMES[state.mode];
    const name = (t, i) => names?.[i] || t.label;
    const headline = done ? (winner ? name(winner, state.teams.indexOf(winner)) + ' WINS' : 'DRAW')
      : opening ? state.concept?.openingHook?.headline || TITLES[state.mode] || 'WHO WINS?'
        : TITLES[state.mode] || 'WHO WINS?';
    ctx.save();
    text(ctx, headline, center, h * 0.055, v.width, opening ? 76 : 61, winner?.color || primary);
    const gap = 14, cardWidth = (v.width - gap * (state.teams.length - 1)) / state.teams.length;
    const y = h * 0.083, cardH = h * 0.060;
    state.teams.forEach((team, i) => {
      const x = v.x + i * (cardWidth + gap);
      ctx.fillStyle = card; ctx.fillRect(x, y, cardWidth, cardH);
      ctx.fillStyle = team.color; ctx.fillRect(x, y, 7, cardH);
      text(ctx, name(team, i), x + 20, y + 25, cardWidth - 34, 31, primary, 'left');
      const population = state.winCondition === 'most_laps' && ['multiplication_vs_speed','comeback_machine'].includes(state.mode);
      const shown = opening ? team.initialCount : teamScore(state, team);
      text(ctx, shortScore(shown), x + 20, y + cardH * 0.68, cardWidth * 0.54, 63, primary, 'left');
      const unit = opening ? 'START BALLS' : scoreUnit(state);
      text(ctx, unit, x + cardWidth - 13, y + cardH * 0.68, cardWidth * 0.42, 26, muted, 'right');
      if (!opening && population) text(ctx, team.activeCount + ' BALLS', x + cardWidth - 13, y + 25,
        cardWidth * 0.44, 24, team.color, 'right');
    });
    const remaining = Math.max(0, state.durationSeconds - state.simTime);
    const rule = done ? 'FINAL RESULT' : (opening && state.mode === 'comeback_machine' ? 'MOST LAPS · 35% GAP UNLOCKS CLONES' : rulesText(state)) + '  ·  ' + Math.ceil(remaining) + 's';
    text(ctx, rule, center, h * 0.158, v.width, 33, muted);
    if (!opening && !done) {
      const moment = currentMoment(state);
      if (moment) text(ctx, moment.text, center, h * 0.178, v.width, 27, moment.color);
    }
    ctx.restore();
  }
  return { viewport, boundsOfBalls, layout, smoothFocus, currentMoment, drawHUD, teamScore, scoreUnit };
});
