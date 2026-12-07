// Marble Lab Physics, Asymmetric Mechanics & Bit-Exact Replay Verification
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const { GameAdapter } = require('../core/contracts/game-adapter');
const { MarbleLabAdapter } = require('../games/marble-lab/game-adapter');
const { MODE_DEFINITIONS } = require('../games/marble-lab/engine/mechanics');

const ROOT = path.resolve(__dirname, '..');

function runMatch(config, seed, maxSeconds = 22) {
  const adapter = new MarbleLabAdapter(config, seed);
  const dt = 1 / 60;
  const maxFrames = Math.ceil(maxSeconds * 60);
  for (let f = 0; f < maxFrames && !adapter.isFinished(); f++) {
    adapter.step(dt);
  }
  return adapter;
}

function validateEventsContract(events, label) {
  assert.ok(Array.isArray(events) && events.length >= 2, `${label}: expected at least 2 events`);
  const seenIds = new Set();
  for (const e of events) {
    assert.strictEqual(typeof e.id, 'string', `${label}: event.id must be string`);
    assert.ok(!seenIds.has(e.id), `${label}: duplicate event id ${e.id}`);
    seenIds.add(e.id);
    assert.strictEqual(typeof e.type, 'string', `${label}: event.type must be string`);
    assert.strictEqual(typeof e.time, 'number', `${label}: event.time must be number`);
    assert.strictEqual(typeof e.frame, 'number', `${label}: event.frame must be number`);
    assert.ok(e.x >= 0 && e.x <= 1080, `${label}: event.x out of bounds: ${e.x}`);
    assert.ok(e.y >= 0 && e.y <= 1920, `${label}: event.y out of bounds: ${e.y}`);
    assert.ok(e.intensity >= 0 && e.intensity <= 1, `${label}: event.intensity out of [0,1]: ${e.intensity}`);
    assert.ok(['left', 'right', 'center'].includes(e.lane), `${label}: invalid lane ${e.lane}`);
    assert.ok(e.data && typeof e.data === 'object', `${label}: event.data must be object`);
  }
  assert.strictEqual(events[0].type, 'intro', `${label}: first event must be intro`);
  assert.strictEqual(events[events.length - 1].type, 'finish', `${label}: last event must be finish`);
}

console.log('='.repeat(70));
console.log('🧪 MARBLE LAB PHYSICS & DETERMINISTIC REPLAY TESTS');
console.log('='.repeat(70));

// 1. GameAdapter Contract & observe() Shape
console.log('\n▶ Test 1: MarbleLabAdapter implements GameAdapter contract & observe() shape');
{
  const adapter = new MarbleLabAdapter({ mode: 'multiplication_vs_speed', rules: { targetDurationSeconds: 5 } }, 42);
  assert.ok(adapter instanceof GameAdapter, 'must extend GameAdapter');
  for (const method of GameAdapter.CONTRACT_METHODS) {
    assert.strictEqual(typeof adapter[method], 'function', `missing contract method ${method}()`);
  }
  adapter.step(1 / 60);
  const obs = adapter.observe();
  const requiredKeys = ['simTime', 'frameIndex', 'mode', 'arena', 'teams', 'balls', 'obstacles', 'gates', 'hazards', 'leader', 'isFinished', 'result'];
  for (const k of requiredKeys) {
    assert.ok(k in obs, `observe() missing required key "${k}"`);
  }
  // Render check (works with MarbleLabRenderer or minimal fallback)
  let fillRectCalled = 0;
  const noopGrad = () => ({ addColorStop() {} });
  const mockCtx = new Proxy({
    save() {},
    restore() {},
    translate() {},
    scale() {},
    rotate() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    arc() {},
    rect() {},
    clip() {},
    fill() {},
    stroke() {},
    fillRect() { fillRectCalled++; },
    strokeRect() {},
    clearRect() {},
    fillText() {},
    strokeText() {},
    measureText(t) { return { width: String(t || '').length * 10 }; },
    setLineDash() {},
    createLinearGradient: noopGrad,
    createRadialGradient: noopGrad
  }, {
    get(target, prop) {
      if (prop in target) return target[prop];
      return () => {};
    }
  });
  adapter.render(mockCtx);
  assert.ok(fillRectCalled > 0, 'render(ctx) should draw to canvas');
  adapter.destroy();
  console.log('  ✔ Contract methods, observe() schema, and fallback render() verified');
}

// 2. All 8 Asymmetric Modes Run Cleanly & Emit Valid Events
console.log('\n▶ Test 2: All 8 asymmetric modes simulate cleanly without NaNs');
const allModes = Object.keys(MODE_DEFINITIONS);
assert.strictEqual(allModes.length, 8, 'expected 8 modes');
for (const mode of allModes) {
  const adapter = runMatch({ mode, rules: { targetDurationSeconds: 10, maxEntities: 160 } }, 777, 12);
  assert.strictEqual(adapter.isFinished(), true, `${mode}: should finish within 12s`);
  const obs = adapter.observe();
  assert.ok(obs.balls.length <= 160, `${mode}: exceeded maxEntities cap`);
  for (const b of obs.balls) {
    assert.ok(Number.isFinite(b.x) && Number.isFinite(b.y), `${mode}: NaN ball position`);
    assert.ok(Number.isFinite(b.vx) && Number.isFinite(b.vy), `${mode}: NaN ball velocity`);
  }
  validateEventsContract(adapter.getEvents(), mode);
  const audioEvents = adapter.getAudioEvents();
  assert.ok(audioEvents.length > 0, `${mode}: getAudioEvents() should be non-empty`);
  for (const ae of audioEvents) {
    assert.ok(GameAdapter.AUDIO_EVENT_TYPES.has(ae.type), `${mode}: non-audio event type ${ae.type}`);
  }
  adapter.destroy();
  console.log(`  ✔ ${mode.padEnd(24)} events=${adapter.getEvents().length} winner=${obs.result.winnerId}`);
}

// 3. Bit-Exact Deterministic Replay (Two Runs + reset())
console.log('\n▶ Test 3: Bit-exact deterministic replay across runs and reset()');
for (const mode of ['multiplication_vs_speed', 'gravity_vs_chaos', 'last_marble_standing']) {
  const cfg = { mode, rules: { targetDurationSeconds: 8, maxEntities: 180 } };
  const run1 = runMatch(cfg, 9001, 10);
  const run2 = runMatch(cfg, 9001, 10);

  assert.deepStrictEqual(run1.getResult(), run2.getResult(), `${mode}: results differ between identical seeds`);
  assert.deepStrictEqual(run1.getEvents(), run2.getEvents(), `${mode}: events differ between identical seeds`);
  assert.deepStrictEqual(run1.observe().balls, run2.observe().balls, `${mode}: final ball states differ`);

  // Verify reset() reproduces identical state
  const eventsBeforeReset = JSON.stringify(run1.getEvents());
  const resultBeforeReset = JSON.stringify(run1.getResult());
  run1.reset();
  for (let f = 0; f < 600 && !run1.isFinished(); f++) run1.step(1 / 60);
  assert.strictEqual(JSON.stringify(run1.getResult()), resultBeforeReset, `${mode}: reset() result mismatch`);
  assert.strictEqual(JSON.stringify(run1.getEvents()), eventsBeforeReset, `${mode}: reset() events mismatch`);

  run1.destroy();
  run2.destroy();
  console.log(`  ✔ ${mode} bit-exact replay verified`);
}

// 4. Mode-Specific Asymmetric Mechanics Verification
console.log('\n▶ Test 4: Mode-specific asymmetric mechanics');
{
  // Gravity vs Chaos emits gravity_shift
  const grav = runMatch({ mode: 'gravity_vs_chaos', rules: { targetDurationSeconds: 8 } }, 4004, 10);
  assert.ok(grav.getEvents().some(e => e.type === 'gravity_shift'), 'gravity_vs_chaos must emit gravity_shift');
  grav.destroy();

  // Comeback Machine emits comeback_trigger
  const cb = runMatch({ mode: 'comeback_machine', rules: { targetDurationSeconds: 10, comebackThreshold: 4 } }, 6006, 12);
  assert.ok(cb.getEvents().some(e => e.type === 'comeback_trigger'), 'comeback_machine must emit comeback_trigger');
  cb.destroy();

  // Last Marble Standing shrinks safe zone & emits elimination
  const lms = runMatch({ mode: 'last_marble_standing', rules: { targetDurationSeconds: 12 } }, 5005, 14);
  const lmsObs = lms.observe();
  assert.ok(lmsObs.arena.safeZone.radius < 620, 'last_marble_standing safeZone must shrink');
  assert.ok(lms.getEvents().some(e => e.type === 'elimination'), 'last_marble_standing must emit elimination');
  lms.destroy();

  // Impossible Gate narrows gate width
  const ig = runMatch({ mode: 'impossible_gate', rules: { targetDurationSeconds: 8 } }, 8008, 10);
  const igObs = ig.observe();
  const narrowGates = igObs.gates.filter(g => g.kind === 'narrowing');
  assert.ok(narrowGates.some(g => g.passCount > 0), 'impossible_gate should record passes');
  ig.destroy();

  console.log('  ✔ gravity_shift, comeback_trigger, safeZone shrinking, and narrowing gates verified');
}

// 5. All 6 Config JSON Files Load & Run
console.log('\n▶ Test 5: All 6 configs/marble_lab_*.json files load and execute');
const configFiles = [
  'configs/marble_lab_mult_vs_speed.json',
  'configs/marble_lab_giant_vs_swarm.json',
  'configs/marble_lab_split_vs_shield.json',
  'configs/marble_lab_gravity_vs_chaos.json',
  'configs/marble_lab_last_standing.json',
  'configs/marble_lab_comeback.json'
];
for (const rel of configFiles) {
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
  const adapter = runMatch(cfg, cfg.seed, cfg.rules.targetDurationSeconds + 2);
  assert.strictEqual(adapter.isFinished(), true, `${rel}: should finish`);
  validateEventsContract(adapter.getEvents(), rel);
  adapter.destroy();
  console.log(`  ✔ ${rel}`);
}

console.log('\n' + '='.repeat(70));
console.log('🎉 ALL MARBLE LAB PHYSICS TESTS PASSED (100%)');
console.log('='.repeat(70));
