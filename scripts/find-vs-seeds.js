// Searches seeds for the Mob Multiplier Rush VS race and ranks them by drama.
// The race is fully simulated, so the outcome differs per seed; this picks the ones worth publishing.
//
//   node scripts/find-vs-seeds.js [configPath] [count=40] [startSeed=1]
//
// Score favours: the underdog (left) winning, a small final margin, a late overtake and lead changes.

const path = require('path');
const { MobMultiplierRushGame } = require('../games/mob-multiplier-rush/game-adapter');

const configPath = process.argv[2] || 'configs/mob_rush_vs_showdown.json';
const count = parseInt(process.argv[3] || '40', 10);
const startSeed = parseInt(process.argv[4] || '1', 10);
const base = require(path.resolve(configPath));

function simulate(seed) {
  const g = new MobMultiplierRushGame(JSON.parse(JSON.stringify(base)), seed);
  const fps = base.fps || 60;
  const frames = Math.ceil((base.durationSeconds || 16) * fps);
  for (let i = 0; i < frames && !(g.finished && g.simTime > g.finishTime + 0.1); i++) g.update(1 / fps);
  const w = g.winner || {};
  const overtake = g.leadHistory.filter(h => h.leader === 'left').pop();
  const L = g.vsLanes[0].balls.length, R = g.vsLanes[1].balls.length;
  const marginPct = Math.abs(L - R) / Math.max(1, Math.max(L, R));
  const overtakeFrac = overtake && g.finishTime ? overtake.time / g.finishTime : 0;
  const score = (w.side === 'left' ? 50 : 0) + (1 - Math.min(1, marginPct * 4)) * 30 + overtakeFrac * 15 + Math.min(g.leadChanges, 3) * 2;
  return { seed, winner: w.side, L, R, marginPct: +(marginPct * 100).toFixed(1), overtakeAt: overtake ? +overtake.time.toFixed(2) : null, finish: g.finishTime ? +g.finishTime.toFixed(2) : null, leadChanges: g.leadChanges, capped: g.vsLanes.some(l => l.capped), score: +score.toFixed(1) };
}

const rows = [];
for (let s = startSeed; s < startSeed + count; s++) rows.push(simulate(s));
rows.sort((a, b) => b.score - a.score);
console.table(rows.slice(0, 12));
const leftWins = rows.filter(r => r.winner === 'left').length;
console.log(`left wins ${leftWins}/${rows.length} · median L ${median(rows.map(r => r.L))} · median R ${median(rows.map(r => r.R))}`);
function median(a) { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; }
