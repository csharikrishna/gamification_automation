// Marble Lab Physics, Asymmetric Mechanics & Bit-Exact Replay Verification
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const { GameAdapter } = require('../core/contracts/game-adapter');
const { MarbleLabAdapter } = require('../games/marble-lab/game-adapter');
const { MarbleLabSimulation } = require('../games/marble-lab/engine/simulation');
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

// 6. Mass-Dependent Momentum, Inertia, Spin & Material Properties
console.log('\n▶ Test 6: Mass-dependent momentum transfer, angular spin, and material properties');
{
  const sim = new MarbleLabSimulation({
    mode: 'giant_vs_swarm',
    seed: 1234,
    gravity: 0,
    rules: { targetDurationSeconds: 5 }
  });
  sim.obstacles.length = 0;
  sim.gates.length = 0;
  sim.pool.reset();
  const heavy = sim.pool.acquire({
    teamId: 'left', lane: 'center', x: 400, y: 900, vx: 300, vy: 0,
    radius: 40, mass: 18.0, material: 'metal', color: '#f97316', speedMultiplier: 1.0, abilities: ['giant']
  });
  const light = sim.pool.acquire({
    teamId: 'right', lane: 'center', x: 520, y: 912, vx: -100, vy: 0,
    radius: 12, mass: 0.45, material: 'glass', color: '#79ef43', speedMultiplier: 1.0, abilities: []
  });
  const initHeavyVx = heavy.vx;
  const initLightVx = light.vx;
  for (let f = 0; f < 25; f++) sim.step(1 / 60);

  const deltaHeavy = Math.abs(heavy.vx - initHeavyVx);
  const deltaLight = Math.abs(light.vx - initLightVx);
  assert.ok(deltaLight > deltaHeavy * 10, `expected light ball deltaV (${deltaLight.toFixed(1)}) >> heavy ball deltaV (${deltaHeavy.toFixed(1)})`);
  assert.ok(Math.abs(heavy.spin) > 0 || Math.abs(light.spin) > 0, 'oblique collision must induce angular spin');
  const obs = sim.observe();
  for (const b of obs.balls) {
    assert.ok(Number.isFinite(b.angle) && Number.isFinite(b.spin), 'observe() balls must expose finite angle and spin');
    assert.ok(['glass', 'ceramic', 'metal', 'stone'].includes(b.material), `invalid ball material ${b.material}`);
  }
  console.log(`  ✔ Mass ratio 40:1 verified (deltaLight=${deltaLight.toFixed(1)}, deltaHeavy=${deltaHeavy.toFixed(1)}, spin=${light.spin.toFixed(2)})`);
}

// 7. Zero High-Speed Tunneling Through Thin Barriers
console.log('\n▶ Test 7: Adaptive substeps prevent high-speed tunneling through thin barriers');
{
  const sim = new MarbleLabSimulation({
    mode: 'giant_vs_swarm',
    seed: 555,
    gravity: 0,
    rules: { targetDurationSeconds: 5 }
  });
  sim.gates.length = 0;
  sim.obstacles = [{
    id: 'thin_barrier',
    kind: 'barrier',
    x: 540,
    y: 1000,
    width: 800,
    height: 18,
    hp: 9999,
    maxHp: 9999,
    broken: false,
    restitution: 0.85,
    lane: 'center'
  }];
  sim.pool.reset();
  const bullet = sim.pool.acquire({
    teamId: 'right', lane: 'center', x: 540, y: 920, vx: 0, vy: 2200,
    radius: 10, mass: 0.5, material: 'glass', color: '#79ef43', speedMultiplier: 2.0, abilities: []
  });
  for (let f = 0; f < 10; f++) sim.step(1 / 60);
  assert.ok(bullet.y < 1000, `fast ball tunneled past thin barrier (y=${bullet.y})`);
  assert.ok(bullet.vy < 0, `fast ball should have bounced upward off barrier (vy=${bullet.vy})`);
  console.log(`  ✔ High-speed ball bounced cleanly off 18px barrier (y=${bullet.y.toFixed(1)}, vy=${bullet.vy.toFixed(1)})`);
}

// 8. Non-Overlapping Initial Spawns Across All 8 Modes
console.log('\n▶ Test 8: Initial spawns are non-overlapping across all 8 modes');
for (const mode of allModes) {
  const sim = new MarbleLabSimulation({ mode, seed: 31415 });
  const balls = sim.observe().balls;
  for (let i = 0; i < balls.length; i++) {
    for (let j = i + 1; j < balls.length; j++) {
      const a = balls[i];
      const b = balls[j];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const minDist = (a.radius + b.radius) * 0.92;
      assert.ok(d >= minDist, `${mode}: initial balls ${a.id} and ${b.id} overlap (d=${d.toFixed(2)} < ${minDist.toFixed(2)})`);
    }
  }
}
console.log('  ✔ All 8 modes spawn without overlapping balls');

// 9. Impossible Gate Physical Crossing Verification
console.log('\n▶ Test 9: Narrowing gate blocks oversized balls and counts physical crossings');
{
  const sim = new MarbleLabSimulation({
    mode: 'impossible_gate',
    seed: 999,
    gravity: 0,
    rules: { targetDurationSeconds: 6 }
  });
  sim.obstacles.length = 0;
  sim.gates = [{
    id: 'test_narrow',
    kind: 'narrowing',
    x: 540,
    y: 900,
    width: 30,
    minWidth: 20,
    shrinkPerPass: 5,
    height: 22,
    passCount: 0,
    lane: 'center',
    label: 'NARROW'
  }];
  sim.pool.reset();
  // Oversized ball (diameter 40 > width 30) should bounce off gate walls
  const big = sim.pool.acquire({
    teamId: 'right', lane: 'center', x: 540, y: 840, vx: 0, vy: 500,
    radius: 20, mass: 2.0, material: 'stone', color: '#fb923c', speedMultiplier: 1.0, abilities: []
  });
  // Small ball (diameter 20 < width 30) aligned with center should pass through
  const small = sim.pool.acquire({
    teamId: 'left', lane: 'center', x: 540, y: 840, vx: 0, vy: 500,
    radius: 10, mass: 1.0, material: 'glass', color: '#38bdf8', speedMultiplier: 1.0, abilities: []
  });
  // Separate them horizontally? Wait: keep big at x=540 in a second step or test sequentially
  small.x = 540;
  big.active = false;
  for (let f = 0; f < 20; f++) sim.step(1 / 60);
  assert.strictEqual(sim.gates[0].passCount, 1, 'small ball should physically cross narrowing gate');
  assert.ok(small.y > 900, 'small ball should be below gate.y');

  // Now test oversized ball against the narrowed gate (width=25 < diameter=40)
  big.active = true;
  big.x = 540;
  big.y = 840;
  big.vy = 500;
  for (let f = 0; f < 20; f++) sim.step(1 / 60);
  assert.strictEqual(sim.gates[0].passCount, 1, 'oversized ball must NOT increment passCount');
  assert.ok(big.y < 900, `oversized ball must bounce above gate.y (y=${big.y})`);
  console.log('  ✔ Narrowing gate blocks oversized ball and verifies physical crossing');
}

// 10. Entity Caps, Stress Test & Enriched Event Payloads
console.log('\n▶ Test 10: Controlled entity caps, one-life grace, and enriched event payloads');
{
  const mult = runMatch({ mode: 'multiplication_vs_speed', rules: { targetDurationSeconds: 12, maxEntities: 80 } }, 2026, 14);
  const obs = mult.observe();
  assert.ok(obs.balls.length <= 80, `exceeded maxEntities cap: ${obs.balls.length}`);
  const teamCap = Math.floor(80 / 2);
  for (const t of obs.teams) {
    assert.ok(t.activeCount <= teamCap, `team ${t.id} exceeded per-team cap: ${t.activeCount} > ${teamCap}`);
  }
  const bounces = mult.getEvents().filter(e => e.type === 'bounce');
  assert.ok(bounces.some(e => typeof e.data.impactSpeed === 'number' && typeof e.data.mass === 'number' && typeof e.data.material === 'string'),
    'bounce events should include impactSpeed, mass, and material');
  mult.destroy();

  // One-life challenge should not eliminate all balls in the first 1.0s
  const ol = new MarbleLabAdapter({ mode: 'one_life_challenge', rules: { targetDurationSeconds: 12 } }, 7007);
  for (let f = 0; f < 60; f++) ol.step(1 / 60);
  assert.ok(!ol.isFinished(), 'one_life_challenge should not finish within the first 1.0s');
  ol.destroy();
  console.log('  ✔ Entity caps, bounce event payloads, and one-life spawn grace verified');
}

console.log('\n' + '='.repeat(70));
console.log('🎉 ALL MARBLE LAB PHYSICS TESTS PASSED (100%)');
console.log('='.repeat(70));
