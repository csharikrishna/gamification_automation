'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { MarbleLabAdapter } = require('../games/marble-lab/game-adapter');
const { ConceptGenerator } = require('../core/content/concept-generator');
const { evaluateQuality } = require('../games/marble-lab/production/quality');
const { HUDRenderer } = require('../core/visual/hud-renderer');
const { TimelineExporter } = require('../core/production/timeline-exporter');
const { BallPool } = require('../games/marble-lab/engine/mechanics');

test('nested generated concept controls actual competitors and rules', () => {
  const concept = ConceptGenerator.generate({ mode: 'multiplication_vs_speed', seed: 1001, durationProfile: 'QUICK' });
  const game = new MarbleLabAdapter({ mode: concept.mode, seed: concept.seed, conceptSpec: concept, rules: { maxEntities: 180 } });
  const state = game.observe();
  assert.equal(game.engine.maxEntities, 180);
  assert.equal(state.durationSeconds, concept.rules.targetDurationSeconds);
  assert.deepEqual(state.teams.map(t => [t.id, t.label, t.color, t.initialCount]),
    concept.competitors.map(t => [t.id, t.label, t.color, t.initialCount]));
  assert.equal(state.concept.openingHook.headline, concept.openingHook.headline);
  assert.equal(state.competitors[0].score, state.teams[0].metric);
});

test('pool reuse clears previous gate identity', () => {
  const pool = new BallPool(1);
  const first = pool.acquire({});
  first._lastGateId = 'old';
  pool.release(first);
  assert.equal(pool.acquire({})._lastGateId, null);
});

test('survival starts inside its visible safe zone', () => {
  const game = new MarbleLabAdapter({ mode: 'last_marble_standing', seed: 3003 });
  const state = game.observe();
  const z = state.arena.safeZone;
  for (const ball of state.balls) {
    assert.ok(Math.hypot(ball.x - z.x, ball.y - z.y) + ball.radius <= z.radius);
  }
});

test('presentation state exposes authoritative finish, winner and score', () => {
  const game = new MarbleLabAdapter({ mode: 'multiplication_vs_speed', seed: 42, durationSeconds: 0.25 });
  while (!game.isFinished()) game.step(1 / 60);
  const state = game.observe();
  assert.equal(state.finished, true);
  assert.equal(state.winner, game.getResult().winnerId);
  assert.equal(state.competitors.find(c => c.id === state.winner).score, game.getResult().winningScore);
});

test('HUD prints matchup and actual result without generic hook cover', () => {
  const game = new MarbleLabAdapter({ mode: 'multiplication_vs_speed', seed: 42, durationSeconds: 0.25 });
  const hud = new HUDRenderer();
  const texts = [];
  const ctx = new Proxy({
    fillText(value) { texts.push(String(value)); },
    measureText(value) { return { width: String(value).length * 18 }; }
  }, { get(target, prop) { return target[prop] || (() => {}); } });
  hud.render(ctx, game.observe());
  assert.ok(texts.includes('MULTIPLY vs SPEED'));
  assert.ok(texts.includes('POINTS'));
  assert.ok(texts.some(t => t.startsWith('START:')));
  while (!game.isFinished()) game.step(1 / 60);
  texts.length = 0;
  hud.render(ctx, game.observe());
  assert.ok(texts.includes(game.getResult().winner + ' — WINNER'));
  assert.ok(texts.includes('FINAL RESULT'));
});

test('editorial time remapping supports fixed-rate replay with unchanged outcome', () => {
  const timeline = { totalSimSeconds: 2, segments: [
    { simStart: 0, simEnd: 1, playbackRate: 1.5 },
    { simStart: 1, simEnd: 2, playbackRate: 0.7 }
  ] };
  const cfg = { mode: 'multiplication_vs_speed', seed: 42, durationSeconds: 2 };
  const direct = new MarbleLabAdapter(cfg);
  const edited = new MarbleLabAdapter(cfg);
  while (!direct.isFinished()) direct.step(1 / 60);
  let ticks = 0;
  const frames = Math.ceil(TimelineExporter.getOutputDuration(timeline) * 60) + 2;
  for (let f = 0; f < frames; f++) {
    const target = Math.ceil(TimelineExporter.videoTimeToSimTime(timeline, (f + 1) / 60) * 60 - 1e-8);
    while (ticks < target && !edited.isFinished()) { edited.step(1 / 60); ticks++; }
  }
  assert.deepEqual(edited.getEvents(), direct.getEvents());
  assert.deepEqual(edited.getResult(), direct.getResult());
});

test('quality report flags too-short and missing payoff independently of codec validity', () => {
  const timeline = { durationProfile: 'QUICK', totalSimSeconds: 5, segments: [{ simStart: 0, simEnd: 5, playbackRate: 1 }] };
  const report = evaluateQuality({
    concept: { competitors: [{}, {}] }, timeline, outputDuration: 5,
    events: [{ type: 'intro', time: 0 }, { type: 'finish', time: 4.9 }],
    result: { isFinished: true, winningScore: 100, losingScore: 1 }
  });
  assert.equal(report.passed, false);
  for (const code of ['TOO_SHORT', 'LATE_FIRST_PAYOFF', 'UNREADABLE_RESULT', 'ONE_SIDED']) {
    assert.ok(report.issues.some(issue => issue.code === code));
  }
});

test('well-paced synthetic event sequence passes editorial preflight', () => {
  const timeline = { durationProfile: 'QUICK', totalSimSeconds: 12, segments: [{ simStart: 0, simEnd: 12, playbackRate: 1 }] };
  const report = evaluateQuality({
    concept: { competitors: [{}, {}] }, timeline, outputDuration: 12,
    events: [1, 3, 5, 7, 9, 11].map(time => ({ type: 'gate', time })).concat({ type: 'finish', time: 11.3 }),
    result: { isFinished: true, winningScore: 20, losingScore: 18 }
  });
  assert.equal(report.passed, true);
});

const { qualifyCandidates, validateOptions } = require('../games/marble-lab/production/candidate-selector');

test('generated timed lap scoring agrees with completed lap count', () => {
  const concept = ConceptGenerator.generate({ mode: 'multiplication_vs_speed', seed: 1001, durationProfile: 'QUICK' });
  const game = new MarbleLabAdapter({ conceptSpec: concept, seed: concept.seed, mode: concept.mode });
  while (!game.isFinished()) game.step(1 / 60);
  const state = game.observe();
  assert.equal(state.winCondition, 'most_laps');
  for (const team of state.teams) assert.equal(team.metric, team.finishedCount);
  assert.equal(game.getResult().winningScore, Math.max(...state.teams.map(team => team.finishedCount)));
});

test('generated giant scoring conserves barrier damage', () => {
  const concept = ConceptGenerator.generate({ mode: 'giant_vs_swarm', seed: 2002, durationProfile: 'QUICK' });
  const game = new MarbleLabAdapter({ conceptSpec: concept, seed: concept.seed, mode: concept.mode });
  while (!game.isFinished()) game.step(1 / 60);
  const state = game.observe();
  const removed = state.obstacles.filter(o => o.kind === 'barrier').reduce((sum, o) => sum + o.maxHp - o.hp, 0);
  const credited = state.teams.reduce((sum, t) => sum + t.metric, 0);
  assert.ok(Math.abs(removed - credited) <= 0.2);
});

function planFixture(seed, passed, draw = false) {
  return {
    conceptSpec: { seed }, outputDuration: 14,
    result: { isFinished: true, winnerId: draw ? null : 'left', winner: draw ? null : 'Left', isDraw: draw },
    qualityReport: {
      profile: 'QUICK', passed,
      metrics: { outputDuration: 14, firstPayoffSeconds: passed ? 1 : 0.1, longestGapSeconds: 1, marginRatio: 0.1 },
      issues: passed ? [] : [{ code: 'TOO_SHORT', severity: 'warning' }]
    }
  };
}

test('candidate selection never recommends a rejected candidate or a draw', async () => {
  const report = await qualifyCandidates({ seed: 10, count: 4, profile: 'QUICK' }, async opts => {
    assert.equal(opts.dryRun, true);
    assert.equal(opts.strictQuality, false);
    if (opts.seed === 13) throw new Error('fixture failure');
    return planFixture(opts.seed, opts.seed !== 10, opts.seed === 11);
  });
  assert.equal(report.recommendedSeed, 12);
  assert.equal(report.passedCount, 1);
  assert.ok(report.candidates.some(c => c.issues.some(i => i.code === 'PLANNING_FAILED')));
});

test('candidate selection returns no recommendation when everything fails', async () => {
  const report = await qualifyCandidates({ seed: 5, count: 2 }, async opts => planFixture(opts.seed, false));
  assert.equal(report.recommendedSeed, null);
  assert.equal(report.passedCount, 0);
});

test('candidate selection has bounded deterministic seed range', () => {
  assert.throws(() => validateOptions({ count: 101 }), /Candidate count/);
  assert.throws(() => validateOptions({ seed: 0xffffffff, count: 2 }), /overflow/);
});
