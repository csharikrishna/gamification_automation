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
    'core/visual/marble-hud.js',
    'core/visual/hud-renderer.js',
    'games/marble-lab/rendering/arena-art.js',
    'games/marble-lab/rendering/obstacle-art.js',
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

// =========================================================================
// TEST 6: CameraDirector Critically-Damped Spring, Emphasis & Visibility
// =========================================================================
console.log('▶ TEST 6: CameraDirector Critically-Damped Spring, Emphasis & Visibility');
{
  // 6a. Critically-damped spring: frame-rate independence & zero overshoot
  const cam60 = new CameraDirector({ width: 1080, height: 1920, fxSeed: 101 });
  const cam120 = new CameraDirector({ width: 1080, height: 1920, fxSeed: 202 });
  const closeState = {
    simTime: 20.0,
    durationSeconds: 24,
    balls: [{ x: 520, y: 1550 }, { x: 560, y: 1560 }],
    competitors: [
      { id: 'left', count: 48, progress: 0.88 },
      { id: 'right', count: 50, progress: 0.89 }
    ]
  };

  let prevZoom = 1.0;
  for (let i = 0; i < 60; i++) {
    const d60 = cam60.update(closeState, 1 / 60);
    cam120.update(closeState, 1 / 120);
    const d120 = cam120.update(closeState, 1 / 120);
    // Monotonic approach to target (zero overshoot)
    assert(d60.zoom >= prevZoom - 1e-4, `Zoom overshot or oscillated: ${prevZoom} -> ${d60.zoom}`);
    prevZoom = d60.zoom;
    // Frame-rate independence & zero random zooming across different fxSeeds
    assert(Math.abs(d60.zoom - d120.zoom) < 0.002, `60fps vs 120fps zoom diverged: ${d60.zoom} vs ${d120.zoom}`);
    assert(Math.abs(d60.panX - d120.panX) < 0.1, `60fps vs 120fps panX diverged: ${d60.panX} vs ${d120.panX}`);
    assert(Math.abs(d60.panY - d120.panY) < 0.1, `60fps vs 120fps panY diverged: ${d60.panY} vs ${d120.panY}`);
  }

  // 6b. Event-driven emphasis (lead_change, barrier_break, comeback_trigger)
  const camEvt = new CameraDirector({ width: 1080, height: 1920 });
  const dLead = camEvt.update({
    simTime: 5.0,
    durationSeconds: 24,
    balls: [{ x: 500, y: 900 }, { x: 580, y: 940 }],
    competitors: [{ id: 'left', count: 12, progress: 0.3 }, { id: 'right', count: 10, progress: 0.25 }],
    events: [{ id: 'e_lead', type: 'lead', time: 5.0, teamId: 'left', x: 500, y: 900 }]
  }, 1 / 60);
  assert.strictEqual(dLead.reason, 'lead_change_emphasis');
  assert.strictEqual(dLead.focusTeam, 'left');

  const dBreak = camEvt.update({
    simTime: 6.5,
    durationSeconds: 24,
    balls: [{ x: 500, y: 900 }, { x: 580, y: 940 }],
    competitors: [{ id: 'left', count: 12, progress: 0.3 }, { id: 'right', count: 10, progress: 0.25 }],
    events: [
      { id: 'e_lead', type: 'lead', time: 5.0, teamId: 'left', x: 500, y: 900 },
      { id: 'e_break', type: 'barrier_break', time: 6.5, teamId: 'right', x: 580, y: 940, intensity: 0.9 }
    ]
  }, 1 / 60);
  assert.strictEqual(dBreak.reason, 'barrier_break_emphasis');
  assert(dBreak.shake > 0.1 && dBreak.shake <= 0.85, `Expected restrained barrier_break shake, got ${dBreak.shake}`);

  // 6c. Visibility-safe framing: wide-spread competitors must NEVER be clipped off-screen
  const camWide = new CameraDirector({ width: 1080, height: 1920 });
  for (let i = 0; i < 60; i++) {
    camWide.update({
      simTime: 12.0 + i / 60,
      durationSeconds: 24,
      balls: [{ x: 80, y: 1750, radius: 16 }, { x: 1000, y: 250, radius: 16 }],
      competitors: [{ id: 'left', count: 20, progress: 0.5 }, { id: 'right', count: 20, progress: 0.5 }]
    }, 1 / 60);
  }
  const wideDir = camWide.getDirective();
  const mapX = (wx) => 540 + wideDir.panX + (wx - 540) * wideDir.zoom;
  const mapY = (wy) => 960 + wideDir.panY + (wy - 960) * wideDir.zoom;
  assert(mapX(80) >= 0 && mapX(1000) <= 1080, `Wide competitors clipped horizontally: ${mapX(80)} .. ${mapX(1000)}`);
  assert(mapY(250) >= 0 && mapY(1750) <= 1920, `Wide competitors clipped vertically: ${mapY(250)} .. ${mapY(1750)}`);

  console.log('  ✓ PASSED: Critically-damped spring, event emphasis, and competitor visibility verified.\n');
}

// =========================================================================
// TEST 7: FXEngine Frame-Rate Independence & Semantic Event Coverage
// =========================================================================
console.log('▶ TEST 7: FXEngine Frame-Rate Independence & Semantic Event Coverage');
{
  // 7a. Frame-rate independence of callouts & particles (1/60 vs 2 * 1/120)
  const fx60 = new FXEngine({ fxSeed: 777 });
  const fx120 = new FXEngine({ fxSeed: 777 });
  fx60.emit({ type: 'floating_text', x: 540, y: 900, color: '#ffffff', intensity: 0.8, text: 'TEST!' });
  fx120.emit({ type: 'floating_text', x: 540, y: 900, color: '#ffffff', intensity: 0.8, text: 'TEST!' });
  fx60.emit({ type: 'debris', x: 400, y: 800, color: '#94a3b8', intensity: 0.9 });
  fx120.emit({ type: 'debris', x: 400, y: 800, color: '#94a3b8', intensity: 0.9 });

  for (let i = 0; i < 20; i++) {
    fx60.update(1 / 60);
    fx120.update(1 / 120);
    fx120.update(1 / 120);
  }
  assert(Math.abs(fx60.calloutPool[0].y - fx120.calloutPool[0].y) < 0.05,
    `Callout Y diverged across frame rates: ${fx60.calloutPool[0].y} vs ${fx120.calloutPool[0].y}`);
  assert(Math.abs(fx60.particlePool[0].x - fx120.particlePool[0].x) < 0.05,
    `Particle X diverged across frame rates: ${fx60.particlePool[0].x} vs ${fx120.particlePool[0].x}`);

  // 7b. Semantic events: barrier_hit, barrier_break, gate, shield_recovery, bounce, near_miss
  const fxEv = new FXEngine({ maxParticles: 120, maxFlashes: 12, maxPulses: 16, maxTrails: 40, maxCallouts: 10 });
  fxEv.processEvents([
    { id: 'ev_bhit', type: 'barrier_hit', time: 1.0, x: 300, y: 700, teamId: 'left', intensity: 0.6 },
    { id: 'ev_bbrk', type: 'barrier_break', time: 1.1, x: 300, y: 700, teamId: 'left', intensity: 0.95 },
    { id: 'ev_gate', type: 'gate', time: 1.2, x: 700, y: 800, teamId: 'right', intensity: 0.7 },
    { id: 'ev_srec', type: 'shield_recovery', time: 1.3, x: 400, y: 600, teamId: 'left', intensity: 0.8 },
    { id: 'ev_bnc', type: 'bounce', time: 1.4, x: 500, y: 500, teamId: 'right', intensity: 0.8 },
    { id: 'ev_nm', type: 'near_miss', time: 1.5, x: 540, y: 900, teamId: 'left', intensity: 0.7 }
  ], 2.0);

  // Restrained ball trails (slow ball should not spawn trail, fast ball should)
  fxEv.emitBallTrails([
    { x: 200, y: 200, vx: 10, vy: 20, radius: 12, color: '#ffffff' },
    { x: 400, y: 400, vx: 0, vy: 400, radius: 14, color: '#4ade80' }
  ]);
  fxEv.update(1 / 60);

  const counts = fxEv.getActiveCounts();
  assert(counts.particles > 0 && counts.particles <= 120, `Unexpected particle count: ${counts.particles}`);
  assert(counts.pulses > 0 && counts.pulses <= 16, `Unexpected pulse count: ${counts.pulses}`);
  assert(counts.flashes > 0 && counts.flashes <= 12, `Unexpected flash count: ${counts.flashes}`);
  assert(counts.trails === 1, `Expected 1 restrained trail for fast ball only, got ${counts.trails}`);

  const ctx = createMockCtx();
  fxEv.render(ctx, 'dark_arcade');
  fxEv.render(ctx, 'light_clean');
  assert.strictEqual(ctx.saveDepth, 0, 'FXEngine.render must balance ctx.save/restore across themes');

  console.log('  ✓ PASSED: FXEngine frame-rate independence, semantic events, and restrained trails verified.\n');
}

// =========================================================================
// TEST 8: V3 Editorial CameraMarkers, CameraDirector.getDiagnostics() & FX Upgrades
// =========================================================================
console.log('▶ TEST 8: V3 Editorial CameraMarkers, Diagnostics & FX Upgrades');
{
  const cam = new CameraDirector({ width: 1080, height: 1920 });
  const initDiag = cam.getDiagnostics();
  assert.strictEqual(initDiag.samples, 0);
  assert.strictEqual(initDiag.markerHits, 0);
  assert.strictEqual(initDiag.minZoom, 1.0);
  assert.strictEqual(initDiag.maxZoom, 1.0);

  const markers = [
    { time: 3.0, panX: 45, panY: -35, zoom: 1.18, shake: 0.4, focusTeam: 'left', reason: 'barrier_break_impact' },
    { time: 6.0, panX: -50, panY: 40, zoom: 1.22, shake: 0.6, focusTeam: 'right', reason: 'comeback_trigger_impact' }
  ];
  const loadedCount = cam.setEditorialMarkers(markers);
  assert.strictEqual(loadedCount, 2, 'Expected 2 editorial markers loaded');

  const hint = cam.applyEditorialHint(3.05);
  assert(hint && hint.env > 0.5, 'Expected active editorial hint near t=3.05');
  assert.strictEqual(hint.reason, 'barrier_break_impact');

  // Run frames across both marker windows
  for (let i = 0; i < 60; i++) {
    const t = 2.8 + i * (1 / 60);
    cam.update({
      simTime: t,
      videoTime: t,
      durationSeconds: 24,
      balls: [{ x: 460, y: 920 }, { x: 620, y: 980 }],
      competitors: [{ id: 'left', count: 20, progress: 0.4 }, { id: 'right', count: 18, progress: 0.35 }]
    }, 1 / 60);
  }
  for (let i = 0; i < 30; i++) {
    const t = 5.95 + i * (1 / 60);
    cam.update({
      simTime: t,
      videoTime: t,
      durationSeconds: 24,
      balls: [{ x: 480, y: 940 }, { x: 600, y: 960 }],
      competitors: [{ id: 'left', count: 25, progress: 0.5 }, { id: 'right', count: 26, progress: 0.52 }]
    }, 1 / 60);
  }

  const diag = cam.getDiagnostics();
  assert.strictEqual(diag.samples, 90, `Expected 90 samples, got ${diag.samples}`);
  assert(diag.minZoom >= 1.0 && diag.maxZoom <= 1.25, `Zoom bounds violated in diagnostics: ${JSON.stringify(diag)}`);
  assert(diag.maxZoom > 1.10, `Expected editorial markers to lift maxZoom > 1.10, got ${diag.maxZoom}`);
  assert(diag.maxPanX > 0 && diag.maxPanX <= 90, `Unexpected maxPanX: ${diag.maxPanX}`);
  assert(diag.maxPanY >= 0 && diag.maxPanY <= 140, `Unexpected maxPanY: ${diag.maxPanY}`);
  assert.strictEqual(diag.markerHits, 2, `Expected 2 editorial markerHits, got ${diag.markerHits}`);

  // V3 FXEngine power_up + anticipation + speed-gated trails
  const fx = new FXEngine({ maxParticles: 120, maxFlashes: 12, maxPulses: 16, maxTrails: 24, maxCallouts: 10 });
  fx.processEvents([
    { id: 'v3_ten', type: 'tension', time: 1.0, x: 540, y: 900, intensity: 0.8 },
    { id: 'v3_pwr', type: 'power_up', time: 1.2, x: 380, y: 760, teamId: 'left', intensity: 0.9, data: { label: 'SPEED!' } }
  ], 2.0);
  fx.emitBallTrails([
    { x: 300, y: 500, vx: 5, vy: 10, radius: 12, color: '#ffffff' },
    { x: 500, y: 700, vx: 320, vy: 420, radius: 14, color: '#c084fc' }
  ]);
  fx.update(1 / 60);
  const fxCounts = fx.getActiveCounts();
  assert(fxCounts.particles > 0, 'Expected particles from tension/power_up');
  assert(fxCounts.pulses >= 2, `Expected >= 2 pulses from tension+power_up, got ${fxCounts.pulses}`);
  assert.strictEqual(fxCounts.trails, 1, 'Expected 1 speed-gated trail');

  const ctx = createMockCtx();
  fx.render(ctx, 'dark_arcade');
  assert.strictEqual(ctx.saveDepth, 0, 'FXEngine.render must balance ctx.save/restore after V3 upgrades');
  console.log('  ✓ PASSED: V3 editorial camera markers, diagnostics, and FX upgrades verified.\n');
}

console.log('🎉 ALL VISUAL & CAMERA DIRECTOR TESTS PASSED!');
