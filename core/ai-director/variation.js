// Variation: decides everything about a video that should NOT come from the idea itself —
// who wins, the shape of the race, theme, team colours and opening card — using the history so
// consecutive videos don't look or play the same, and rivalries don't always go the same way.
//
// All choices take an rng() in [0,1) so a video can be reproduced from its seed.

const fs = require('fs');
const path = require('path');
const { normName } = require('./idea-history');

const PALETTE_FILE = process.env.PALETTE_FILE || path.resolve(__dirname, '../../config/palettes.json');

function loadPalettes(file = PALETTE_FILE) { return JSON.parse(fs.readFileSync(file, 'utf8')); }

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function weightedPick(rng, items) {          // items: [[value, weight], …]
  const total = items.reduce((s, [, w]) => s + w, 0);
  let r = rng() * total;
  for (const [v, w] of items) { if ((r -= w) < 0) return v; }
  return items[items.length - 1][0];
}

// ---- Winner ----------------------------------------------------------------------------------
// Rematches lean toward whoever has won fewer of their previous meetings (Laplace-smoothed), so a
// rivalry swings both ways across videos. New pairs: a slight underdog lean, corrected if recent
// videos have drifted too far either way. Returns { side, pLeft, reason }.
function pickWinner({ left, right, pairWins = {}, recent = [], rng }) {
  const lw = pairWins[normName(left.name)] || 0;
  const rw = pairWins[normName(right.name)] || 0;
  let pLeft, reason;
  if (lw + rw > 0) {
    pLeft = (rw + 1) / (lw + rw + 2);
    reason = `rematch (record ${lw}-${rw})`;
  } else if (left.startBalls !== right.startBalls) {
    const decided = recent.filter(r => r.winner && typeof r.underdogWon === 'boolean').slice(-20);
    const rate = decided.length >= 6 ? decided.filter(r => r.underdogWon).length / decided.length : 0.55;
    const pUnderdog = rate > 0.65 ? 0.42 : rate < 0.4 ? 0.68 : 0.56;
    pLeft = left.startBalls < right.startBalls ? pUnderdog : 1 - pUnderdog;
    reason = `new pair, underdog lean ${pUnderdog}`;
  } else {
    pLeft = 0.5;
    reason = 'new pair, even';
  }
  return { side: rng() < pLeft ? 'left' : 'right', pLeft: +pLeft.toFixed(3), reason };
}

// ---- Race shape ------------------------------------------------------------------------------
const SHAPES = ['photo_finish', 'comeback', 'back_and_forth'];
function pickShape({ recent = [], rng }) {
  const last = recent.slice(-2).map(r => r.shape);
  return weightedPick(rng, SHAPES.map(s => [s, last.includes(s) ? (last[last.length - 1] === s ? 0.15 : 0.6) : 1]));
}

// ---- Look ------------------------------------------------------------------------------------
// Hue (0–360) of a palette colour's dark shade; null for greys
function colorHue(name, palettes) {
  const hex = palettes.colors[name].dark.color;
  const r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d < 0.08) return null;
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}
const hueGap = (a, b) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); };

// Two team colours that read as clearly different teams (and stay apart from a tinted background)
function pairOk(a, b, palettes, bgHue = null, minGap = palettes.minHueGap || 75) {
  if (a === b) return false;
  if ((palettes.avoidPairs || []).some(([x, y]) => (x === a && y === b) || (x === b && y === a))) return false;
  const ha = colorHue(a, palettes), hb = colorHue(b, palettes);
  if (ha !== null && hb !== null && hueGap(ha, hb) < minGap) return false;
  if (bgHue !== null && [ha, hb].some(h => h !== null && hueGap(h, bgHue) < 35)) return false;
  return true;
}
const hueFamilyOk = (a, b, avoidPairs) => a !== b && !avoidPairs.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

// Background scheme: one of the named themes, or (most of the time) a generated tint of any hue.
// Avoids the last two themes, hues within 40° of the last three, and three same-brightness in a row.
function pickTheme({ themes, recent, rng }) {
  const lastThemes = recent.slice(-3).map(r => r.theme).filter(Boolean);
  const lastTwoDark = lastThemes.slice(-2).map(t => t.startsWith('dark'));
  const sameRun = lastTwoDark.length === 2 && lastTwoDark[0] === lastTwoDark[1] ? lastTwoDark[0] : null;
  const dark = sameRun !== null ? !sameRun : rng() < 0.55;
  if (rng() < 0.35) {
    const named = themes.filter(t => t.startsWith(dark ? 'dark' : 'light') && t !== lastThemes[lastThemes.length - 1]);
    if (named.length) return weightedPick(rng, named.map(t => [t, lastThemes.slice(-2).includes(t) ? 0.05 : 1]));
  }
  const recentHues = lastThemes.map(t => (/_h(\d+)$/.exec(t) || [])[1]).filter(Boolean).map(Number);
  let hue = 0;
  for (let i = 0; i < 12; i++) {
    hue = Math.floor(rng() * 360);
    if (recentHues.every(h => hueGap(h, hue) >= 40)) break;
  }
  return `${dark ? 'dark' : 'light'}_h${hue}`;
}

function resolveColorName(hint, palettes) {
  if (!hint) return null;
  const h = String(hint).toLowerCase().trim();
  if (palettes.colors[h]) return h;
  if (palettes.aliases && palettes.aliases[h]) return palettes.aliases[h];
  const word = Object.keys(palettes.colors).find(c => h.includes(c));
  return word || null;
}

function pickLook({ themes, leftHint, rightHint, recent = [], rng, palettes = loadPalettes() }) {
  const last = recent.slice(-3);
  let theme = pickTheme({ themes, recent, rng });
  let bgHue = (() => { const m = /_h(\d+)$/.exec(theme); return m ? +m[1] : null; })();

  // Colours: honour the idea's hints (fans' colours) when they work together; otherwise a fresh
  // contrasting pair. Hinted pairs need only a looser gap, and a tinted background moves its hue
  // away from them rather than a team losing its colours.
  const names = Object.keys(palettes.colors);
  let L = resolveColorName(leftHint, palettes);
  let R = resolveColorName(rightHint, palettes);
  const hintGap = palettes.minHueGapHints || 47;
  if (L && R && bgHue !== null && pairOk(L, R, palettes, null, hintGap) && !pairOk(L, R, palettes, bgHue, hintGap)) {
    const hs = [colorHue(L, palettes), colorHue(R, palettes)].filter(h => h !== null);
    for (let k = 0; k < 12 && hs.some(h => hueGap(h, bgHue) < 35); k++) bgHue = (bgHue + 30) % 360;
    theme = theme.replace(/_h\d+$/, `_h${bgHue}`);
  }
  const recentPairs = last.map(r => (r.palette || []).slice().sort().join('+'));
  const fresh = (a, b) => !recentPairs.includes([a, b].sort().join('+'));
  if (!(L && R && pairOk(L, R, palettes, bgHue, hintGap))) {
    if (L && R && !pairOk(L, R, palettes, null, hintGap)) R = null;    // hints clash with each other: keep the left one
    const pairs = [];
    for (const a of names) for (const b of names) {
      if (!pairOk(a, b, palettes, bgHue)) continue;
      if (L && a !== L && pairOk(L, b, palettes, bgHue)) continue;   // keep a usable single hint
      if (!L && R && b !== R) continue;
      pairs.push([[a, b], fresh(a, b) ? 1 : 0.1]);
    }
    const strictL = pairs.filter(([[a]]) => !L || a === L);
    const pool = strictL.length ? strictL : pairs;
    if (!pool.length) for (const a of names) for (const b of names) if (pairOk(a, b, palettes, null)) pool.push([[a, b], 1]);
    [L, R] = weightedPick(rng, pool);
  }
  const shade = theme.startsWith('dark') ? 'dark' : 'light';
  const lane = (name) => {
    const c = palettes.colors[name][shade];
    return { name, color: c.color, accentColor: c.accent };
  };

  // Opening card: mostly VS, sometimes the question; never the same three times running
  const lastIntros = last.map(r => r.intro);
  const intro = weightedPick(rng, [['vs', lastIntros.slice(-2).every(i => i === 'vs') ? 0.2 : 0.65], ['question', lastIntros.slice(-2).every(i => i === 'question') ? 0.1 : 0.35]]);

  return { theme, palette: [L, R], left: lane(L), right: lane(R), intro };
}

module.exports = { pickWinner, pickShape, pickLook, pickTheme, pairOk, colorHue, loadPalettes, resolveColorName, mulberry32, weightedPick, SHAPES };
