const assert = require('assert');
const vm = require('vm');
const fs = require('fs');
const path = require('path');

const { CameraDirector } = require('../core/visual/camera-director.js');
const { FXEngine } = require('../core/visual/fx-engine.js');
const { HUDRenderer, HUD_THEMES } = require('../core/visual/hud-renderer.js');
const { MarbleLabRenderer } = require('../games/marble-lab/rendering/renderer.js');

function createMockCtx() {
  const calls = [];
  let saveDepth = 0;
  let maxSaveDepth = 0;

  const grad = { addColorStop() {} };

  const ctx = {
    calls,
    get saveDepth() { return saveDepth; },
    get maxSaveDepth() { return maxSaveDepth; },
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    globalAlpha: 1,
    font: '16px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save() {
      saveDepth++;
      if (saveDepth > maxSaveDepth) maxSaveDepth = saveDepth;
      calls.push({ fn: 'save' });
    },
    restore() {
      saveDepth--;
      calls.push({ fn: 'restore' });
    },
    translate(x, y) { calls.push({ fn: 'translate', x, y }); },
    scale(x, y) { calls.push({ fn: 'scale', x, y }); },
    beginPath() { calls.push({ fn: 'beginPath' }); },
    closePath() { calls.push({ fn: 'closePath' }); },
    moveTo(x, y) { calls.push({ fn: 'moveTo', x, y }); },
    lineTo(x, y) { calls.push({ fn: 'lineTo', x, y }); },
    quadraticCurveTo(cpx, cpy, x, y) { calls.push({ fn: 'quadraticCurveTo', cpx, cpy, x, y }); },
    arc(x, y, r, s, e) { calls.push({ fn: 'arc', x, y, r, s, e }); },
    fill() { calls.push({ fn: 'fill', fillStyle: this.fillStyle }); },
    stroke() { calls.push({ fn: 'stroke', strokeStyle: this.strokeStyle }); },
    fillRect(x, y, w, h) { calls.push({ fn: 'fillRect', x, y, w, h }); },
    fillText(text, x, y) { calls.push({ fn: 'fillText', text: String(text), x, y }); },
    strokeText(text, x, y) { calls.push({ fn: 'strokeText', text: String(text), x, y }); },
    createLinearGradient() { return grad; }
  };
  return ctx;
}

function createSampleConcept() {
  return {
    id: 'multiplication_vs_speed_01',
    version: '1.0.0',
    series: 'impossible_races',
    channelIdentity: 'The Marble Lab',
    mode: 'multiplication_vs_speed',
    premise: 'One multiplying marble vs 36 fast marbles.',
    curiosityQuestion: 'Can speed beat exponential growth?',
    openingHook: {
      style: 'simple_competition',
      headline: '1 BALL vs 36 BALLS',
      subline: 'One ball multiplies. The others never stop.',
      firstFrameAction: 'First multiplier gate drops at t=0.8s'
    },
    competitors: [
      { id: 'left', label: 'MULTIPLIER', color: '#c084fc', initialCount: 1, radius: 16, mass: 1, speedMultiplier: 1, abilities: ['multiply_on_hit'] },
      { id: 'right', label: 'SPEED', color: '#4ade80', initialCount: 36, radius: 12, mass: 1, speedMultiplier: 1.4, abilities: ['speed_boost'] }
    ],
    rules: {
      durationProfile: 'STANDARD',
      targetDurationSeconds: 24,
      winCondition: 'highest_count',
      maxEntities: 240,
      gravityMode: 'normal',
      gateMode: 'standard',
      comebackThreshold: 0.25
    },
    payoff: {
      revealStyle: 'count_reveal',
      replayPrompt: 'Did you spot the turning point at 14s?',
      loopTransition: 'seamless'
    },
    seed: 12345
  };
}

console.log('🧪 RUNNING VISUAL & CAMERA DIRECTOR TEST SUITE...\n');

// =========================================================================
// TEST 1: UMD Exports (Node module.exports + Browser window)
// =========================================================================
console.log('▶ TEST 1: UMD Exports Verification');
{
  assert.strictEqual(typeof CameraDirector, 'function');
  assert.strictEqual(typeof FXEngine, 'function');
  assert.strictEqual(typeof HUDRenderer, 'function');
  assert.strictEqual(typeof MarbleLabRenderer, 'function');

  const rootDir = path.resolve(__dirname, '..');
  const win = {};
  const sandbox = {
    window: win,
    globalThis: win,
    Math,
    Number,
    String,
    Array,
    Object,
    Set,
    Map
  };
  vm.createContext(sandbox);
  for (const rel of [
    'core/visual/camera-director.js',
    'core/visual/fx-engine.js',
    'core/visual/hud-renderer.js',
    'games/marble-lab/rendering/renderer.js'
  ]) {
    const code = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    vm.runInContext(code, sandbox);
  }
  assert.strictEqual(typeof win.CameraDirector, 'function', 'window.CameraDirector must be exported');
  assert.strictEqual(typeof win.FXEngine, 'function', 'window.FXEngine must be exported');
  assert.strictEqual(typeof win.HUDRenderer, 'function', 'window.HUDRenderer must be exported');
  assert.strictEqual(typeof win.MarbleLabRenderer, 'function', 'window.MarbleLabRenderer must be exported');
  console.log('  ✓ PASSED: UMD exports verified for Node and browser window.\n');
}

// =========================================================================
// TEST 2: CameraDirector Bounds, Close-Finish Emphasis & Zero Sim-PRNG Mutation
// =========================================================================
console.log('▶ TEST 2: CameraDirector Bounds, Close-Finish & Sim-PRNG Isolation');
{
  let simPrngCalls = 0;
  const simRng = () => {
    simPrngCalls++;
    return 0.5;
  };
  const cam = new CameraDirector({ width: 1080, height: 1920, maxPanX: 90, maxPanY: 140 });

  // Normal progression
  for (let frame = 0; frame < 60; frame++) {
    const t = frame / 60;
    const d = cam.update({
      simTime: t,
      durationSeconds: 24,
      rng: simRng,
      prng: simRng,
      balls: [{ x: 100, y: 1800 }, { x: 980, y: 300 }],
      competitors: [
        { id: 'left', count: 10, progress: 0.3 },
        { id: 'right', count: 20, progress: 0.4 }
      ],
      events: frame === 20 ? [{ id: 'evt_1', type: 'barrier_break', intensity: 0.9, time: t }] : []
    }, 1 / 60);

    assert(d.zoom >= 1.0 && d.zoom <= 1.25, `Zoom out of bounds: ${d.zoom}`);
    assert(d.shake >= 0.0 && d.shake <= 1.0, `Shake out of bounds: ${d.shake}`);
    assert(d.panX >= -90 && d.panX <= 90, `panX out of bounds: ${d.panX}`);
    assert(d.panY >= -140 && d.panY <= 140, `panY out of bounds: ${d.panY}`);
    assert.strictEqual(typeof d.reason, 'string');
  }

  // Close-finish emphasis
  let lastDir = null;
  for (let i = 0; i < 45; i++) {
    lastDir = cam.update({
      simTime: 20 + i / 60,
      durationSeconds: 24,
      rng: simRng,
      prng: simRng,
      balls: [{ x: 520, y: 1550 }, { x: 560, y: 1560 }],
      competitors: [
        { id: 'left', count: 48, progress: 0.88 },
        { id: 'right', count: 50, progress: 0.89 }
      ]
    }, 1 / 60);
  }
  assert.strictEqual(lastDir.reason, 'close_finish_emphasis', 'Expected close_finish_emphasis reason');
  assert(lastDir.zoom >= 1.15 && lastDir.zoom <= 1.25, `Expected close-finish zoom >= 1.15, got ${lastDir.zoom}`);
  assert.strictEqual(simPrngCalls, 0, 'CameraDirector must NEVER call or mutate sim PRNG!');

  const ctx = createMockCtx();
  cam.applyCamera(ctx, 1080, 1920);
  cam.restoreCamera(ctx);
  assert.strictEqual(ctx.saveDepth, 0, 'Camera apply/restore must balance ctx.save/restore');
  console.log('  ✓ PASSED: Camera bounds, close-finish zoom, and zero sim-PRNG mutation verified.\n');
}

// =========================================================================
// TEST 3: FXEngine Object Pool Hard Caps & Event Processing
// =========================================================================
console.log('▶ TEST 3: FXEngine Object Pool Caps & Semantic Event FX');
{
  const fx = new FXEngine({
    maxParticles: 60,
    maxFlashes: 8,
    maxPulses: 10,
    maxTrails: 20,
    maxCallouts: 6
  });

  // Flood with 200 bursts & callouts
  for (let i = 0; i < 200; i++) {
    fx.emit({ type: 'burst', x: 540, y: 960, color: '#c084fc', intensity: 1.0, text: '×2!' });
    fx.emit({ type: 'shield_pulse', x: 300, y: 700, color: '#38bdf8', intensity: 0.8, text: 'SHIELD!' });
    fx.emit({ type: 'trail', x: 400, y: 800, color: '#4ade80', intensity: 0.7 });
  }

  fx.processEvents([
    { id: 'e1', type: 'multiplication', time: 1.0, x: 300, y: 500, teamId: 'left', intensity: 0.9, data: { factor: 2 } },
    { id: 'e2', type: 'shield_block', time: 1.1, x: 700, y: 600, teamId: 'right', intensity: 0.8, data: {} },
    { id: 'e3', type: 'comeback_trigger', time: 1.2, x: 540, y: 900, teamId: 'left', intensity: 1.0, data: {} },
    { id: 'e4', type: 'elimination', time: 1.3, x: 600, y: 1100, teamId: 'right', intensity: 0.9, data: {} }
  ], 2.0);

  fx.update(1 / 60);
  const counts = fx.getActiveCounts();
  assert(counts.particles <= 60, `Particle pool cap exceeded: ${counts.particles} > 60`);
  assert(counts.flashes <= 8, `Flash pool cap exceeded: ${counts.flashes} > 8`);
  assert(counts.pulses <= 10, `Pulse pool cap exceeded: ${counts.pulses} > 10`);
  assert(counts.trails <= 20, `Trail pool cap exceeded: ${counts.trails} > 20`);
  assert(counts.callouts <= 6, `Callout pool cap exceeded: ${counts.callouts} > 6`);
  assert.strictEqual(fx.particlePool.length, 60, 'Particle pool array must remain fixed-size');

  const ctx = createMockCtx();
  fx.render(ctx, 'dark_arcade');
  assert.strictEqual(ctx.saveDepth, 0, 'FXEngine.render must balance ctx.save/restore');

  // Advance past all lifetimes and verify cleanup
  for (let i = 0; i < 120; i++) fx.update(1 / 60);
  const after = fx.getActiveCounts();
  assert.strictEqual(after.particles, 0, 'Expired particles should return to pool');
  assert.strictEqual(after.callouts, 0, 'Expired callouts should return to pool');
  console.log('  ✓ PASSED: FXEngine hard pool caps and lifecycle verified.\n');
}

// =========================================================================
// TEST 4: HUDRenderer (1080x1920, Opening Hook, Curiosity Badge, Winner Card, Themes)
// =========================================================================
console.log('▶ TEST 4: HUDRenderer Themes & Broadcast States');
{
  const hud = new HUDRenderer({ width: 1080, height: 1920, theme: 'dark_arcade' });
  const concept = createSampleConcept();

  // Opening hook frame (t = 0.8s)
  const ctxDark = createMockCtx();
  hud.render(ctxDark, {
    simTime: 0.8,
    durationSeconds: 24,
    concept,
    competitors: [
      { id: 'left', label: 'MULTIPLIER', color: '#c084fc', count: 2, hp: 80, maxHp: 100 },
      { id: 'right', label: 'SPEED', color: '#4ade80', count: 36, hp: 100, maxHp: 100 }
    ]
  }, { theme: 'dark_arcade', dt: 1 / 60 });

  assert.strictEqual(ctxDark.saveDepth, 0, 'HUDRenderer dark_arcade must balance save/restore');
  const textsDark = ctxDark.calls.filter((c) => c.fn === 'fillText').map((c) => c.text);
  assert(textsDark.some((t) => t.includes('1 BALL vs 36 BALLS')), 'Opening hook headline missing');
  assert(textsDark.some((t) => t.includes('Can speed beat exponential growth?')), 'Curiosity question badge missing');

  // Winner card frame (light_clean)
  const ctxLight = createMockCtx();
  hud.render(ctxLight, {
    simTime: 24.0,
    durationSeconds: 24,
    winner: 'left',
    finished: true,
    concept,
    competitors: [
      { id: 'left', label: 'MULTIPLIER', color: '#c084fc', count: 128 },
      { id: 'right', label: 'SPEED', color: '#4ade80', count: 36 }
    ]
  }, { theme: 'light_clean', dt: 1 / 60 });

  assert.strictEqual(ctxLight.saveDepth, 0, 'HUDRenderer light_clean must balance save/restore');
  const textsLight = ctxLight.calls.filter((c) => c.fn === 'fillText').map((c) => c.text);
  assert(textsLight.some((t) => t.includes('MULTIPLIER WINS!')), 'Winner banner missing');
  assert(textsLight.some((t) => t.includes('Did you spot the turning point')), 'Replay prompt missing');
  assert.strictEqual(HUD_THEMES.light_clean.isDark, false);
  console.log('  ✓ PASSED: HUDRenderer opening hook, curiosity badge, winner card, and themes verified.\n');
}

// =========================================================================
// TEST 5: MarbleLabRenderer End-to-End Composition & Zero Sim-PRNG Mutation
// =========================================================================
console.log('▶ TEST 5: MarbleLabRenderer Composition & Sim-PRNG Isolation');
{
  let simPrngCalls = 0;
  const simState = {
    simTime: 1.5,
    durationSeconds: 24,
    width: 1080,
    height: 1920,
    rng: () => { simPrngCalls++; return 0.25; },
    concept: createSampleConcept(),
    arena: { leftX: 48, rightX: 1032, topY: 256, bottomY: 1800, finishY: 1740 },
    pegs: [{ x: 300, y: 600, radius: 10 }, { x: 780, y: 600, radius: 10 }],
    obstacles: [{ x: 540, y: 900, w: 160, h: 24 }],
    gates: [{ x: 290, y: 750, w: 180, h: 40, op: '×', value: 2, color: '#c084fc' }],
    hazards: [{ x: 790, y: 1100, radius: 36, color: '#fb7185' }],
    balls: [
      { x: 290, y: 740, vx: 30, vy: 280, radius: 16, color: '#c084fc', hasShield: true },
      { x: 790, y: 700, vx: -40, vy: 340, radius: 12, color: '#4ade80' }
    ],
    competitors: [
      { id: 'left', label: 'MULTIPLIER', color: '#c084fc', count: 4 },
      { id: 'right', label: 'SPEED', color: '#4ade80', count: 36 }
    ],
    events: [
      { id: 'evt_000001', type: 'multiplication', time: 1.5, frame: 90, teamId: 'left', x: 290, y: 750, intensity: 0.9, lane: 'left', data: { factor: 2 } }
    ]
  };

  const renderer = new MarbleLabRenderer({ theme: 'dark_arcade' });
  const ctx = createMockCtx();
  renderer.render(ctx, simState, { dt: 1 / 60, theme: 'dark_arcade' });

  assert.strictEqual(ctx.saveDepth, 0, 'MarbleLabRenderer.render must leave ctx saveDepth at 0');
  assert.strictEqual(simPrngCalls, 0, 'MarbleLabRenderer must NEVER mutate simState.rng!');
  const stats = renderer.getStats();
  assert(stats.camera.zoom >= 1.0 && stats.camera.zoom <= 1.25);
  assert(stats.fx.particles > 0, 'Expected FX particles spawned from multiplication event');

  // Switch theme and render second frame
  renderer.render(ctx, simState, { dt: 1 / 60, theme: 'light_clean' });
  assert.strictEqual(ctx.saveDepth, 0, 'MarbleLabRenderer light_clean must leave ctx saveDepth at 0');

  console.log('  ✓ PASSED: MarbleLabRenderer composition and sim-PRNG isolation verified.\n');
}

console.log('🎉 ALL VISUAL & CAMERA DIRECTOR TESTS PASSED!');
