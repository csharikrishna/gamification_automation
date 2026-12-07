// PREMIUM EDITION: copy of games/multiplying-ball-race/production/balancer.js (v1.0.0, locked), changed only to
// drive the premium physics. Keep the logic in step with v1; the differences are marked "premium".

// Race balancer — turns an idea into a race config that plays out the way the producer asked:
// a chosen winner and race shape, at the target length — through real, unscripted physics.
//
// Gate HP is the only lever. HP is derived from the marbles expected at each gate; the balancer then
// simulates candidate balances and seeds headlessly and keeps the best race that (a) is decided, not a
// timeout, (b) is won by the requested side, and (c) best matches the requested shape:
//   photo_finish    the loser is deep into its last gate when the winner crosses
//   comeback        the eventual winner is behind at around 60–75% of the race
//   back_and_forth  several lead changes
// Nothing is scripted frame by frame: every bounce and break is simulated, so the race is real and
// reproducible from its config.
//
// Length: about 3–4.25 s per gate (8 gates → 24–34 s race). Override with RACE_SECONDS="24-34".

const { PremiumRaceAdapter: MultiRaceAdapter } = require('../game-adapter');   // premium
const { populations } = require('../../multiplying-ball-race/production/concept');

const SHAPES = ['photo_finish', 'comeback', 'back_and_forth'];
const RATIOS = [0.35, 0.5, 0.6, 0.7, 0.85, 1.0, 1.2, 1.4, 1.7, 2.0, 2.4, 2.8, 3.4, 4.0];
const STAGE1_SEEDS = 2;
const SECONDS_PER_GATE_AT_FACTOR_4 = 1.94;       // premium: measured 14% faster per gate than v1 (v1: 2.25)
const TAIL_SECONDS = 3.8;                        // finish → end: slow-mo landing, WINNER, result line, end card

function hpShape(n) {
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? 0.6 : 1 - 0.15 * (i / Math.max(1, n - 1))));
}

function defaultTarget(n) {
  const env = String(process.env.RACE_SECONDS || '').match(/^\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*$/);
  if (env) return [parseFloat(env[1]), parseFloat(env[2])];
  return [3 * n, 4.25 * n];
}

// tilt > 0 makes early gates tougher and late gates easier (a slow start and a fast finish);
// used to find natural comebacks. The total effort across the gates stays about the same.
function hpTiers(startBalls, gates, factor, tilt = 0) {
  const pops = populations(startBalls, gates);
  const shape = hpShape(gates.length);
  const n = gates.length;
  return gates.map((g, i) => Math.max(4, Math.round(factor * pops[i] * shape[i] * (1 + tilt * (0.5 - i / Math.max(1, n - 1))))));
}

// presentation/look are passed straight through to the config
function buildConfig(concept, { leftFactor, rightFactor, seed, durationSeconds = 45, look = {}, presentation = {}, id, tilt = null }) {
  const lane = (l, side) => {
    const colors = look[side] || {};
    return Object.assign({
      name: l.name,
      ruleLabel: l.gates.map(g => g.label).join(' '),
      subtitle: `starts with ${l.startBalls} ball${l.startBalls === 1 ? '' : 's'}`,
      startBalls: l.startBalls,
      hpTiers: hpTiers(l.startBalls, l.gates, side === 'left' ? leftFactor : rightFactor, tilt && tilt.side === side ? tilt.amount : 0),
      stages: l.gates.map(g => ({ type: g.type, value: g.value, label: g.label }))
    }, colors.color ? { color: colors.color, accentColor: colors.accentColor || colors.color } : {});
  };
  const left = lane(concept.left, 'left');
  const right = lane(concept.right, 'right');
  return {
    id: id || `race_${seed}`,
    gameType: 'multi_race_premium',        // premium
    title: concept.title,
    subtitle: `${concept.left.name} VS ${concept.right.name}`,
    durationSeconds,
    fps: 60,
    seed,
    theme: look.theme || 'dark_arcade',
    maxSimulatedBalls: 200,
    hpTiers: left.hpTiers,                 // top-level length sets the engine's gate count
    resolution: { width: 1080, height: 1920 },
    presentation: Object.assign({ header: 'clean', intro: look.intro || 'vs', laneNames: true }, presentation),
    drama: { slowMotion: true },
    lanes: { left, right }
  };
}

function leaderAt(timeline, t) {
  let who = null;
  for (const [time, side] of timeline) { if (time > t) break; who = side; }
  return who;
}

function simulate(config) {
  const game = new MultiRaceAdapter(JSON.parse(JSON.stringify(config)), config.seed);
  const eng = game.engine;
  const fps = config.fps || 60;
  const maxFrames = Math.ceil(config.durationSeconds * fps);
  for (let f = 0; f < maxFrames && !eng.winner; f++) game.step(1 / fps);
  const w = eng.winner;
  const loser = w && !w.isDraw ? (w.side === 'left' ? eng.lanes.right : eng.lanes.left) : null;
  const loserTile = loser && loser.tiles[loser.currentTier];
  const finishTime = w ? w.finishTime : null;
  return {
    decided: !!w && !w.isTimeout && !w.isDraw,
    winner: w ? w.side : null,
    finishTime,
    gates: eng.numStages,
    leadChanges: eng.leadChanges,
    lastChange: eng.lastLeadChange ? eng.lastLeadChange.time : 0,
    leaderAt60: finishTime ? leaderAt(eng.leaderTimeline, finishTime * 0.6) : null,
    leaderAt75: finishTime ? leaderAt(eng.leaderTimeline, finishTime * 0.75) : null,
    loserTier: loser ? loser.currentTier : null,
    loserGateDamage: loserTile && loserTile.maxHP ? 1 - loserTile.currentHP / loserTile.maxHP : 0,
    leftMarbles: eng.lanes.left.balls.length,
    rightMarbles: eng.lanes.right.balls.length
  };
}

function shapeFit(r, shape) {
  const n = r.gates || 8;
  const closeness = ((r.loserTier || 0) + r.loserGateDamage) / n;
  const behindLate = (r.leaderAt60 && r.leaderAt60 !== r.winner) || (r.leaderAt75 && r.leaderAt75 !== r.winner);
  if (shape === 'photo_finish') return Math.pow(Math.max(0, closeness), 3);
  if (shape === 'comeback') return behindLate ? 0.6 + 0.4 * closeness : 0.15 * closeness;
  if (shape === 'back_and_forth') return Math.min(r.leadChanges, 4) / 4;
  return closeness;
}

// Higher is better. A race won by the wrong side always ranks below one won by the right side.
function scoreRace(r, { targetSide, shape, targetFinish }) {
  if (!r.decided) return -1;
  const [lo, hi] = targetFinish;
  const timeScore = r.finishTime < lo ? Math.max(0, 1 - (lo - r.finishTime) / (lo * 0.5)) : r.finishTime > hi ? Math.max(0, 1 - (r.finishTime - hi) / 8) : 1;
  const closeness = ((r.loserTier || 0) + r.loserGateDamage) / (r.gates || 8);
  const tension = Math.min(r.leadChanges, 3) / 3;
  const base = timeScore * 30 + closeness * 15 + tension * 10 + shapeFit(r, shape) * 35;
  return (!targetSide || r.winner === targetSide) ? 100 + base : base;
}

function balance(concept, { seed = 1, targetSide = null, shape = 'photo_finish', targetFinish, look, presentation, log = () => {} } = {}) {
  const n = concept.left.gates.length;
  const target = targetFinish || defaultTarget(n);
  const mid = (target[0] + target[1]) / 2;
  const searchDuration = target[1] + 10;
  const ctx = { targetSide, shape, targetFinish: target };
  const trials = [];
  const run = (leftFactor, rightFactor, s, tilt = null) => {
    const cfg = buildConfig(concept, { leftFactor, rightFactor, seed: s, durationSeconds: searchDuration, tilt });
    const r = simulate(cfg);
    const t = { leftFactor, rightFactor, seed: s, tilt, result: r, score: scoreRace(r, ctx) };
    trials.push(t);
    return t;
  };
  const hits = () => trials.filter(t => t.score >= 100);

  // Stage 1: find the balance between the lanes, at roughly the right pace
  const base = +(4 * (mid / n) / SECONDS_PER_GATE_AT_FACTOR_4).toFixed(2);
  for (const ratio of RATIOS) for (let k = 0; k < STAGE1_SEEDS; k++) run(base, +(base * ratio).toFixed(2), seed + k * 37);

  // Stage 1b: if the requested side never won, push the balance further its way.
  // ratio = right HP / left HP, so larger ratios help the left lane.
  if (targetSide && !hits().length) {
    const extra = targetSide === 'left' ? [5, 6.5, 8.5, 11] : [0.27, 0.2, 0.15, 0.11];
    for (const ratio of extra) for (let k = 0; k < STAGE1_SEEDS; k++) run(base, +(base * ratio).toFixed(2), seed + k * 37);
  }

  trials.sort((a, b) => b.score - a.score);
  const top = trials.slice(0, 3).filter(t => t.score >= 0);

  // Comebacks: the winner starts slow and finishes fast. Tilt its gate strengths and let physics decide.
  if (shape === 'comeback' && targetSide) {
    for (const t of top) for (const amount of [0.6, 1.0, 1.4]) run(t.leftFactor, t.rightFactor, t.seed, { side: targetSide, amount });
    trials.sort((a, b) => b.score - a.score);
    top.splice(0, top.length, ...trials.slice(0, 3).filter(t => t.score >= 0));
  }

  // Stage 2: around the best balances, fix pacing and try other seeds and small nudges
  for (const t of top) {
    let { leftFactor, rightFactor } = t;
    const ft = t.result.finishTime;
    if (ft && (ft < target[0] || ft > target[1])) {
      const k = Math.max(0.5, Math.min(2, mid / ft));
      leftFactor = +(leftFactor * k).toFixed(2); rightFactor = +(rightFactor * k).toFixed(2);
      run(leftFactor, rightFactor, seed, t.tilt);
    }
    for (const s of [seed + 101, seed + 202, seed + 303]) run(leftFactor, rightFactor, s, t.tilt);
    for (const nudge of [0.9, 1.1]) run(leftFactor, +(rightFactor * nudge).toFixed(2), t.seed, t.tilt);
  }

  trials.sort((a, b) => b.score - a.score);

  // Stage 3: if the planned drama didn't land (e.g. no lead changes in a "back and forth"), physics is
  // chaotic enough that other seeds of the best balances often deliver it. Bounded extra search.
  if (trials[0] && trials[0].score >= 0 && shapeFit(trials[0].result, shape) < 0.5) {
    const bases = trials.filter(t => t.score >= 100 || !targetSide).slice(0, 3);
    for (const t of bases) for (let k = 1; k <= 4; k++) run(t.leftFactor, t.rightFactor, t.seed + k * 977, t.tilt);
    trials.sort((a, b) => b.score - a.score);
  }

  let best = trials[0];
  if (!best || best.score < 0) return { ok: false, trials: trials.length };

  // Some ideas can't produce the requested drama (two teams whose growth never lets the lead swap
  // can't go back and forth). Rather than ship a flat race, take the strongest drama the idea does
  // produce, for the requested winner, and report the shape actually delivered.
  let achievedShape = shape;
  if (shapeFit(best.result, shape) < 0.5) {
    let bestAlt = null;
    for (const t of trials) {
      if (t.score < 0 || (targetSide && t.result.winner !== targetSide)) continue;
      for (const s of SHAPES) {
        const sc = scoreRace(t.result, Object.assign({}, ctx, { shape: s }));
        if (!bestAlt || sc > bestAlt.sc) bestAlt = { t, s, sc };
      }
    }
    if (bestAlt && shapeFit(bestAlt.t.result, bestAlt.s) > shapeFit(best.result, shape)) { best = bestAlt.t; achievedShape = bestAlt.s; }
  }
  const r = best.result;
  const fit = shapeFit(r, achievedShape);
  log(`balance: ${trials.length} sims → ${r.winner} wins @${r.finishTime.toFixed(1)}s, ${r.leadChanges} lead changes, ${achievedShape}${achievedShape !== shape ? ` (asked ${shape})` : ''} fit ${fit.toFixed(2)}${targetSide && r.winner !== targetSide ? ` (wanted ${targetSide})` : ''}`);

  const durationSeconds = Math.min(target[1] + 14, Math.ceil((r.finishTime + TAIL_SECONDS) * 2) / 2);
  const config = buildConfig(concept, { leftFactor: best.leftFactor, rightFactor: best.rightFactor, seed: best.seed, durationSeconds, look, presentation, tilt: best.tilt });
  return { ok: true, config, best, trials: trials.length, hitTarget: !targetSide || r.winner === targetSide, shape: achievedShape, shapeFit: fit };
}

module.exports = { balance, buildConfig, simulate, scoreRace, shapeFit, hpTiers, hpShape, defaultTarget, SHAPES };
