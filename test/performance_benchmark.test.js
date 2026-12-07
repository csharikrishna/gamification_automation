'use strict';

/**
 * Wave 1-5 Performance & Resource Benchmark Suite
 * Owner: qa-perf (Independent QA)
 *
 * Benchmarks:
 *   1. Physics simulation step throughput (mean & p99 ms/frame) across all 8 modes
 *   2. Entity cap compliance (balls.length <= rules.maxEntities)
 *   3. Memory stability across consecutive runs (heapUsed delta)
 *   4. Narrative + Editorial + Audio + Mock-Canvas Render pipeline overhead
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

const BENCHMARK_MODES = [
  'multiplication_vs_speed',
  'giant_vs_swarm',
  'split_vs_shield',
  'gravity_vs_chaos',
  'last_marble_standing',
  'comeback_machine',
  'impossible_gate',
  'one_life_challenge'
];

function requireModule(relPath) {
  const fullPath = path.join(ROOT, relPath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Missing required module: ${relPath}`);
  }
  return require(fullPath);
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

function createNoopCtx() {
  const noop = () => {};
  const grad = { addColorStop: noop };
  const base = {
    canvas: { width: 1080, height: 1920 },
    measureText: () => ({ width: 50 }),
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    globalAlpha: 1,
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    font: '16px sans-serif',
    textAlign: 'left',
    textBaseline: 'top',
    shadowBlur: 0,
    shadowColor: 'transparent'
  };
  return new Proxy(base, {
    get(target, prop) {
      if (prop in target) return target[prop];
      return noop;
    }
  });
}

function runBenchmarks() {
  console.log('=== Marble Lab Performance & Memory Benchmark Suite ===\n');

  const { ConceptGenerator } = requireModule('core/content/concept-generator.js');
  const { MarbleLabAdapter } = requireModule('games/marble-lab/game-adapter.js');
  const { NarrativeDirector } = requireModule('core/narrative/narrative-director.js');
  const { EditorialEngine } = requireModule('core/production/editorial-engine.js');
  const { AudioDirector } = requireModule('core/audio/audio-director.js');
  const { CameraDirector } = requireModule('core/visual/camera-director.js');
  const { FXEngine } = requireModule('core/visual/fx-engine.js');
  const { MarbleLabRenderer } = requireModule('games/marble-lab/rendering/renderer.js');

  const narrativeDirector = new NarrativeDirector();
  const editorialEngine = new EditorialEngine();
  const audioDirector = new AudioDirector();
  const cameraDirector = new CameraDirector();
  const fxEngine = new FXEngine();
  const renderer = new MarbleLabRenderer({ cameraDirector, fxEngine });
  const ctx = createNoopCtx();

  const results = [];
  const startHeap = process.memoryUsage().heapUsed;
  let postWarmupHeap = null;

  for (let i = 0; i < BENCHMARK_MODES.length; i++) {
    const mode = BENCHMARK_MODES[i];
    const spec = ConceptGenerator.generate({ mode, seed: 5000 + i });
    const sim = new MarbleLabAdapter(spec, spec.seed);

    const fps = 60;
    const dt = 1 / fps;
    const totalFrames = 1200; // 20s @ 60fps
    const stepTimesMs = [];
    const renderTimesMs = [];
    let maxEntitiesObserved = 0;

    for (let f = 0; f < totalFrames; f++) {
      const t0 = performance.now();
      sim.step(dt);
      const t1 = performance.now();
      stepTimesMs.push(t1 - t0);

      const state = sim.observe();
      if (state.balls.length > maxEntitiesObserved) {
        maxEntitiesObserved = state.balls.length;
      }
      for (let bi = 0; bi < state.balls.length; bi++) {
        const b = state.balls[bi];
        assert.ok(Number.isFinite(b.x) && Number.isFinite(b.y), `${mode}: NaN/Inf ball position`);
      }

      const r0 = performance.now();
      renderer.render(ctx, state, { theme: 'dark_arcade' });
      const r1 = performance.now();
      renderTimesMs.push(r1 - r0);

      if (sim.isFinished()) break;
    }

    const events = sim.getEvents();
    const p0 = performance.now();
    const plan = narrativeDirector.buildPlan(events, spec);
    const timeline = editorialEngine.buildTimeline(spec, events, plan);
    audioDirector.direct(events, plan, timeline);
    const postMs = performance.now() - p0;

    stepTimesMs.sort((a, b) => a - b);
    renderTimesMs.sort((a, b) => a - b);

    const meanStepMs = stepTimesMs.reduce((a, b) => a + b, 0) / stepTimesMs.length;
    const p99StepMs = percentile(stepTimesMs, 99);
    const meanRenderMs = renderTimesMs.reduce((a, b) => a + b, 0) / renderTimesMs.length;
    const p99RenderMs = percentile(renderTimesMs, 99);

    assert.ok(maxEntitiesObserved <= spec.rules.maxEntities,
      `${mode}: maxEntitiesObserved (${maxEntitiesObserved}) exceeded cap (${spec.rules.maxEntities})`);
    assert.ok(p99StepMs < 16.67,
      `${mode}: p99 physics step (${p99StepMs.toFixed(2)}ms) exceeded 60fps frame budget (16.67ms)`);
    assert.ok(meanRenderMs < 16.67,
      `${mode}: mean mock-render (${meanRenderMs.toFixed(2)}ms) exceeded 60fps frame budget (16.67ms)`);

    const row = {
      mode,
      frames: stepTimesMs.length,
      maxEntitiesObserved,
      meanStepMs: Number(meanStepMs.toFixed(3)),
      p99StepMs: Number(p99StepMs.toFixed(3)),
      meanRenderMs: Number(meanRenderMs.toFixed(3)),
      p99RenderMs: Number(p99RenderMs.toFixed(3)),
      postPipelineMs: Number(postMs.toFixed(3))
    };
    results.push(row);
    console.log(
      `[BENCH] ${mode.padEnd(24)} frames=${String(row.frames).padStart(4)} ` +
      `entities=${String(row.maxEntitiesObserved).padStart(3)} ` +
      `step_mean=${row.meanStepMs}ms step_p99=${row.p99StepMs}ms ` +
      `render_mean=${row.meanRenderMs}ms post=${row.postPipelineMs}ms`
    );
  }

  if (typeof global.gc === 'function') global.gc();
  postWarmupHeap = process.memoryUsage().heapUsed;

  // Memory stability pass: 2 additional batches of heavy spawn/collision modes
  for (let pass = 0; pass < 2; pass++) {
    for (const mode of ['multiplication_vs_speed', 'split_vs_shield', 'gravity_vs_chaos']) {
      const spec = ConceptGenerator.generate({ mode, seed: 6000 + pass * 10 });
      const sim = new MarbleLabAdapter(spec, spec.seed);
      for (let f = 0; f < 600; f++) {
        sim.step(1 / 60);
        renderer.render(ctx, sim.observe(), { theme: 'dark_arcade' });
        if (sim.isFinished()) break;
      }
    }
  }

  if (typeof global.gc === 'function') global.gc();
  const endHeap = process.memoryUsage().heapUsed;
  const heapDeltaMb = Number(((endHeap - startHeap) / (1024 * 1024)).toFixed(2));
  const stabilityDeltaMb = Number(((endHeap - postWarmupHeap) / (1024 * 1024)).toFixed(2));
  console.log(`\nHeap delta across 8 full runs + stability pass: ${heapDeltaMb} MB (post-warmup delta: ${stabilityDeltaMb} MB)`);
  assert.ok(heapDeltaMb < 150, `Excessive heap growth: ${heapDeltaMb} MB`);
  assert.ok(stabilityDeltaMb < 60, `Memory leak suspected post-warmup: ${stabilityDeltaMb} MB`);

  return { results, heapDeltaMb, stabilityDeltaMb };
}

if (require.main === module) {
  runBenchmarks();
}

module.exports = { runBenchmarks };
