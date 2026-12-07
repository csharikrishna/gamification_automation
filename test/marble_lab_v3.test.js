'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ConceptGenerator } = require('../core/content/concept-generator');
const { MarbleLabAdapter } = require('../games/marble-lab/game-adapter');
const { computeSafeWorldLayout, MarbleLabRenderer } = require('../games/marble-lab/rendering/renderer');
const { HUDRenderer } = require('../core/visual/hud-renderer');
const { CameraDirector } = require('../core/visual/camera-director');
const { evaluateQuality } = require('../games/marble-lab/production/quality');
const { hashJSON } = require('../games/marble-lab/production/render-evidence');
const { validateEvidence } = require('../scripts/package-marble-lab-review');

test('manifest and studio load premium materials before renderer', () => {
  const m = require('../games/marble-lab/manifest');
  assert.ok(m.browserScripts.indexOf('rendering/materials.js') >= 0);
  assert.ok(m.browserScripts.indexOf('rendering/materials.js') < m.browserScripts.indexOf('rendering/renderer.js'));
  const html = fs.readFileSync(path.resolve(__dirname, '../index.html'), 'utf8');
  assert.ok(html.includes('games/marble-lab/rendering/materials.js'));
  assert.ok(html.indexOf('games/marble-lab/rendering/materials.js') < html.indexOf('games/marble-lab/rendering/renderer.js'));
});

test('applied camera varies and preserves reserved arena bounds', () => {
  const state = { arena: { leftX: 60, rightX: 1020, topY: 280, bottomY: 1740 } };
  const normal = computeSafeWorldLayout(state, 1080, 1920, { zoom: 1 });
  const changed = computeSafeWorldLayout(state, 1080, 1920, { zoom: 1.08, panX: 1000, panY: -1000 });
  assert.ok(changed.scale > normal.scale);
  assert.ok(changed.pan > 0);
  assert.ok(changed.x >= 1080 * 0.045 - 1e-7);
  assert.ok(changed.y >= 1920 * 0.23 - 1e-7);
  assert.ok(changed.x + 984 * changed.scale <= 1080 * 0.855 + 1e-7);
  assert.ok(changed.y + 1484 * changed.scale <= 1920 * 0.82 + 1e-7);
});

test('score-only races do not trigger false close-finish emphasis', () => {
  const director = new CameraDirector();
  assert.equal(director._computeCloseness([{ id: 'a', score: 100 }, { id: 'b', score: 1 }],
    { simTime: 10, durationSeconds: 12 }).isCloseFinish, false);
});

test('gravity experiment has matched start state and no asymmetric gates', () => {
  const concept = ConceptGenerator.generate({ mode: 'gravity_vs_chaos', seed: 4006, durationProfile: 'QUICK' });
  const game = new MarbleLabAdapter({ conceptSpec: concept, seed: concept.seed });
  const state = game.observe();
  assert.deepEqual(state.teams.map(t => t.initialCount), [12, 12]);
  assert.ok(state.gates.every(g => g.kind === 'finish'));
  const left = state.balls.filter(b => b.teamId === 'left');
  const right = state.balls.filter(b => b.teamId === 'right');
  for (let i = 0; i < left.length; i++) {
    assert.ok(Math.abs(right[i].x - left[i].x - 480) < 1e-7);
    for (const k of ['y', 'vx', 'vy', 'radius', 'mass', 'material']) assert.equal(left[i][k], right[i][k]);
  }
  assert.equal(state.obstacles.filter(o => o.lane === 'left').length,
    state.obstacles.filter(o => o.lane === 'right').length);
});

test('fortress consists of substantial physical blocks and conserves credited damage', () => {
  const concept = ConceptGenerator.generate({ mode: 'giant_vs_swarm', seed: 2018, durationProfile: 'QUICK' });
  const game = new MarbleLabAdapter({ conceptSpec: concept, seed: concept.seed });
  assert.equal(game.observe().obstacles.filter(o => o.kind === 'barrier' && o.height === 48).length, 12);
  while (!game.isFinished()) game.step(1 / 60);
  const state = game.observe();
  const damage = state.obstacles.filter(o => o.kind === 'barrier').reduce((sum, o) => sum + o.maxHp - o.hp, 0);
  assert.ok(Math.abs(damage - state.teams.reduce((sum, t) => sum + t.metric, 0)) <= 0.2);
});

function canvasMock(texts = []) {
  const gradient = { addColorStop() {} };
  return new Proxy({
    fillText(value) { texts.push(String(value)); },
    measureText(value) { return { width: String(value).length * 18 }; },
    createLinearGradient() { return gradient; }, createRadialGradient() { return gradient; }
  }, { get(target, prop) { return prop in target ? target[prop] : (() => {}); } });
}

test('opening hook variants appear in the HUD while actual scores remain visible', () => {
  const concept = ConceptGenerator.generate({ mode: 'multiplication_vs_speed', seed: 1003,
    durationProfile: 'QUICK', hookStyle: 'simple_competition' });
  const game = new MarbleLabAdapter({ conceptSpec: concept, seed: concept.seed });
  const texts = [];
  new HUDRenderer().render(canvasMock(texts), game.observe(), { videoTime: 0 });
  assert.ok(texts.includes(concept.openingHook.headline));
  assert.ok(texts.includes('LAPS'));
});

test('renderer invokes material draws rather than fallback', () => {
  const game = new MarbleLabAdapter({ mode: 'multiplication_vs_speed', seed: 42 });
  const renderer = new MarbleLabRenderer({ requirePremium: true });
  renderer.render(canvasMock(), game.observe(), { videoTime: 0 });
  const proof = renderer.getStats().production;
  assert.equal(proof.frames, 1);
  assert.ok(proof.materialDraws > 0);
  assert.equal(proof.fallbackDraws, 0);
});

test('V3 rejects the previously approved short one-sided fortress sample', () => {
  const concept = { mode: 'giant_vs_swarm', rules: { arenaRevision: 3, winCondition: 'barrier_damage' }, competitors: [{}, {}] };
  const timeline = { durationProfile: 'QUICK', totalSimSeconds: 8.82, segments: [{ simStart: 0, simEnd: 8.82, playbackRate: 1 }] };
  const report = evaluateQuality({ concept, timeline, outputDuration: 8.82,
    events: [{ type: 'barrier_break', time: 1 }, { type: 'barrier_break', time: 4 },
      { type: 'barrier_break', time: 7 }, { type: 'finish', time: 8.1 }],
    result: { isFinished: true, winningScore: 312.5, losingScore: 47.5 } });
  assert.ok(report.issues.some(i => i.code === 'TOO_SHORT'));
  assert.ok(report.issues.some(i => i.code === 'ONE_SIDED'));
});

test('review package fails closed on missing, placeholder or mismatched evidence', () => {
  assert.throws(() => validateEvidence({}), /schema/);
  assert.throws(() => validateEvidence({ schemaVersion: 3, mode: 'giant_vs_swarm', seed: 42 }), /configuration/);
  assert.equal(hashJSON([{ type: 'intro' }]).length, 64);
});


test('generated survival uses equal populations and physical low-gravity paddles', () => {
  const concept = ConceptGenerator.generate({ mode: 'last_marble_standing', seed: 3009, durationProfile: 'QUICK' });
  const game = new MarbleLabAdapter({ conceptSpec: concept, seed: concept.seed });
  const state = game.observe();
  assert.equal(state.teams[0].initialCount, state.teams[1].initialCount);
  assert.equal(game.engine.baseGravity, 130);
  assert.equal(state.obstacles.filter(o => o.id.startsWith('survival_paddle_')).length, 2);
  assert.ok(state.gates.every(g => g.kind !== 'narrowing'));
});
