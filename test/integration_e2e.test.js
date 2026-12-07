'use strict';

/**
 * Wave 1-5 End-to-End Integration Test Suite
 * Owner: qa-perf (Independent QA)
 *
 * Verifies the complete Marble Lab pipeline against docs/evolution/INTERFACE_CONTRACTS.md:
 *   ConceptGenerator -> MarbleLabAdapter -> NarrativeDirector -> Visual/Camera
 *   -> AudioDirector -> EditorialEngine -> AnalyticsEngine
 */

const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

const ALL_MODES = [
  'multiplication_vs_speed',
  'giant_vs_swarm',
  'split_vs_shield',
  'gravity_vs_chaos',
  'last_marble_standing',
  'comeback_machine',
  'impossible_gate',
  'one_life_challenge'
];

const VALID_SERIES = new Set([
  'impossible_races',
  'physics_experiments',
  'last_one_standing'
]);

const VALID_HOOK_STYLES = new Set([
  'simple_competition',
  'unexpected_mechanics',
  'direct_prediction'
]);

const VALID_SIM_EVENTS = new Set([
  'bounce', 'gate', 'multiplication', 'tally', 'finish',
  'tension', 'intro', 'lead',
  'shield_block', 'elimination', 'comeback_trigger',
  'gravity_shift', 'near_miss', 'barrier_break', 'barrier_hit'
]);

const VALID_BEATS = new Set([
  'stop_scroll', 'establish_challenge', 'first_payoff',
  'escalation', 'tension', 'payoff_loop'
]);

const VALID_AUDIO_CUES = new Set([
  'click', 'rise_tone', 'barrier_break', 'powerup',
  'shield', 'elimination', 'tension_riser', 'payoff', 'intro_hit'
]);

function requireModule(relPath) {
  const fullPath = path.join(ROOT, relPath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Missing required module: ${relPath}`);
  }
  return require(fullPath);
}

function createMockCanvasContext() {
  const noop = () => {};
  const grad = { addColorStop: noop };
  const base = {
    canvas: { width: 1080, height: 1920 },
    measureText: (t) => ({ width: String(t || '').length * 10 }),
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

function assertConceptSpec(spec, ConceptSchema) {
  assert.strictEqual(typeof spec.id, 'string');
  assert.ok(spec.id.length > 0, 'ConceptSpec.id must be non-empty');
  assert.strictEqual(spec.version, '1.0.0');
  assert.ok(VALID_SERIES.has(spec.series), `Invalid series: ${spec.series}`);
  assert.strictEqual(spec.channelIdentity, 'The Marble Lab');
  assert.ok(ALL_MODES.includes(spec.mode), `Invalid mode: ${spec.mode}`);
  assert.strictEqual(typeof spec.premise, 'string');
  assert.strictEqual(typeof spec.curiosityQuestion, 'string');

  assert.ok(spec.openingHook && typeof spec.openingHook === 'object');
  assert.ok(VALID_HOOK_STYLES.has(spec.openingHook.style), `Invalid hook style: ${spec.openingHook.style}`);
  assert.strictEqual(typeof spec.openingHook.headline, 'string');
  assert.strictEqual(typeof spec.openingHook.subline, 'string');
  assert.strictEqual(typeof spec.openingHook.firstFrameAction, 'string');

  assert.ok(Array.isArray(spec.competitors) && spec.competitors.length >= 2, 'At least 2 competitors required');
  for (const c of spec.competitors) {
    assert.strictEqual(typeof c.id, 'string');
    assert.strictEqual(typeof c.label, 'string');
    assert.strictEqual(typeof c.color, 'string');
    assert.strictEqual(typeof c.initialCount, 'number');
    assert.strictEqual(typeof c.radius, 'number');
    assert.strictEqual(typeof c.mass, 'number');
    assert.strictEqual(typeof c.speedMultiplier, 'number');
    assert.ok(Array.isArray(c.abilities));
  }

  assert.ok(spec.rules && typeof spec.rules === 'object');
  assert.ok(['QUICK', 'STANDARD', 'EXTENDED'].includes(spec.rules.durationProfile));
  assert.strictEqual(typeof spec.rules.targetDurationSeconds, 'number');
  const validWinConditions = (ConceptSchema && ConceptSchema.VALID_WIN_CONDITIONS) || [
    'highest_count', 'first_to_finish', 'last_standing', 'score_threshold', 'most_laps', 'barrier_damage'
  ];
  assert.ok(validWinConditions.includes(spec.rules.winCondition), `Invalid winCondition: ${spec.rules.winCondition}`);
  assert.strictEqual(typeof spec.rules.maxEntities, 'number');
  assert.ok(['normal', 'alternating', 'chaos'].includes(spec.rules.gravityMode));
  assert.ok(['standard', 'narrowing', 'breakable'].includes(spec.rules.gateMode));

  assert.ok(spec.payoff && typeof spec.payoff === 'object');
  assert.strictEqual(typeof spec.payoff.revealStyle, 'string');
  assert.strictEqual(typeof spec.payoff.replayPrompt, 'string');
  assert.strictEqual(typeof spec.payoff.loopTransition, 'string');
  assert.strictEqual(typeof spec.seed, 'number');
}

function assertFiniteState(state, mode, maxEntities) {
  assert.ok(Number.isFinite(state.simTime), `${mode}: simTime not finite`);
  assert.ok(Number.isFinite(state.gravity.x) && Number.isFinite(state.gravity.y), `${mode}: gravity not finite`);
  assert.ok(state.balls.length <= maxEntities, `Entity cap exceeded in ${mode}: ${state.balls.length} > ${maxEntities}`);
  for (const b of state.balls) {
    assert.ok(
      Number.isFinite(b.x) && Number.isFinite(b.y) &&
      Number.isFinite(b.vx) && Number.isFinite(b.vy) &&
      Number.isFinite(b.radius) && b.radius > 0 &&
      Number.isFinite(b.mass) && b.mass > 0 &&
      Number.isFinite(b.hp),
      `${mode}: NaN/Inf or invalid ball state for ${b.id}`
    );
  }
  if (Array.isArray(state.obstacles)) {
    for (const o of state.obstacles) {
      assert.ok(Number.isFinite(o.x) && Number.isFinite(o.y), `${mode}: NaN/Inf obstacle coords`);
      if (o.hp !== undefined) assert.ok(Number.isFinite(o.hp), `${mode}: NaN/Inf obstacle hp`);
    }
  }
  if (Array.isArray(state.gates)) {
    for (const g of state.gates) {
      assert.ok(Number.isFinite(g.x) && Number.isFinite(g.y), `${mode}: NaN/Inf gate coords`);
      if (g.width !== undefined) assert.ok(Number.isFinite(g.width), `${mode}: NaN/Inf gate width`);
    }
  }
  for (const t of state.teams) {
    assert.ok(
      Number.isFinite(t.metric) && Number.isFinite(t.activeCount) &&
      Number.isFinite(t.score) && t.activeCount >= 0,
      `${mode}: invalid team state for ${t.id}`
    );
  }
}

function assertSimulationEvents(events) {
  assert.ok(Array.isArray(events) && events.length > 0, 'Simulation must emit events');
  const seenIds = new Set();
  for (const evt of events) {
    assert.strictEqual(typeof evt.id, 'string');
    assert.ok(!seenIds.has(evt.id), `Duplicate SimulationEvent id: ${evt.id}`);
    seenIds.add(evt.id);
    assert.ok(VALID_SIM_EVENTS.has(evt.type), `Invalid SimulationEvent type: ${evt.type}`);
    assert.strictEqual(typeof evt.time, 'number');
    assert.strictEqual(typeof evt.frame, 'number');
    assert.ok(Number.isFinite(evt.time), `Event time not finite: ${evt.time}`);
    assert.ok(Number.isFinite(evt.x) && evt.x >= 0 && evt.x <= 1080, `Event x out of bounds: ${evt.x}`);
    assert.ok(Number.isFinite(evt.y) && evt.y >= 0 && evt.y <= 1920, `Event y out of bounds: ${evt.y}`);
    assert.ok(Number.isFinite(evt.intensity) && evt.intensity >= 0 && evt.intensity <= 1, `Event intensity out of bounds: ${evt.intensity}`);
    assert.ok(['left', 'right', 'center'].includes(evt.lane), `Invalid lane: ${evt.lane}`);
  }
}

function assertNarrativePlan(plan, events) {
  assert.strictEqual(typeof plan.conceptId, 'string');
  assert.strictEqual(typeof plan.durationSeconds, 'number');
  assert.strictEqual(plan.verifiedTruth, true, 'NarrativePlan.verifiedTruth must be true');
  assert.ok(Array.isArray(plan.beats) && plan.beats.length > 0);
  const eventIds = new Set(events.map((e) => e.id));
  for (const beat of plan.beats) {
    assert.ok(VALID_BEATS.has(beat.beatType), `Invalid beatType: ${beat.beatType}`);
    assert.ok(beat.startTime <= beat.endTime, 'Beat startTime must be <= endTime');
    if (beat.anchorEventId !== null) {
      assert.ok(eventIds.has(beat.anchorEventId), `Beat references unknown anchorEventId: ${beat.anchorEventId}`);
    }
    assert.ok(beat.intensity >= 0 && beat.intensity <= 1);
  }
  assert.ok(Array.isArray(plan.deadZones));
  assert.strictEqual(typeof plan.leadChanges, 'number');
  assert.ok(plan.replayScore >= 0 && plan.replayScore <= 100);
}

function assertEditorialTimeline(timeline) {
  assert.strictEqual(typeof timeline.conceptId, 'string');
  assert.strictEqual(typeof timeline.seed, 'number');
  assert.strictEqual(typeof timeline.totalSimSeconds, 'number');
  assert.strictEqual(typeof timeline.targetOutputSeconds, 'number');
  assert.strictEqual(typeof timeline.coverFrameSeconds, 'number');
  assert.ok(timeline.coverFrameSeconds >= 0 && timeline.coverFrameSeconds <= timeline.totalSimSeconds);
  assert.ok(Array.isArray(timeline.segments) && timeline.segments.length > 0);

  let prevEnd = 0;
  for (const seg of timeline.segments) {
    assert.ok(Math.abs(seg.simStart - prevEnd) < 1e-4, `Segment gap/overlap: ${seg.simStart} vs ${prevEnd}`);
    assert.ok(seg.simEnd > seg.simStart, 'Segment simEnd must be > simStart');
    assert.ok(seg.playbackRate > 0, 'playbackRate must be > 0');
    prevEnd = seg.simEnd;
  }

  assert.ok(Array.isArray(timeline.cameraMarkers));
  assert.ok(Array.isArray(timeline.audioCues));
  for (const cue of timeline.audioCues) {
    assert.ok(VALID_AUDIO_CUES.has(cue.cue), `Invalid AudioDirective cue: ${cue.cue}`);
    assert.ok(['left', 'right', 'center'].includes(cue.lane));
    assert.ok(cue.intensity >= 0 && cue.intensity <= 1);
  }
  assert.ok(Array.isArray(timeline.captionOverlays));
  assert.ok(timeline.loopTransition && typeof timeline.loopTransition.enabled === 'boolean');
}

function runE2E() {
  console.log('=== Wave 1-5 Integration E2E Verification ===\n');

  const { ConceptGenerator } = requireModule('core/content/concept-generator.js');
  const { ConceptSchema } = requireModule('core/content/concept-schema.js');
  const { SeriesCatalog } = requireModule('core/content/series-catalog.js');
  const { MarbleLabAdapter } = requireModule('games/marble-lab/game-adapter.js');
  const { NarrativeDirector } = requireModule('core/narrative/narrative-director.js');
  const { CameraDirector } = requireModule('core/visual/camera-director.js');
  const { FXEngine } = requireModule('core/visual/fx-engine.js');
  const { MarbleLabRenderer, computeSafeWorldLayout } = requireModule('games/marble-lab/rendering/renderer.js');
  const MarbleLabMaterials = requireModule('games/marble-lab/rendering/materials.js');
  const { AudioDirector } = requireModule('core/audio/audio-director.js');
  const { EditorialEngine } = requireModule('core/production/editorial-engine.js');
  const { TimelineExporter } = requireModule('core/production/timeline-exporter.js');
  const { YouTubeCSVImporter } = requireModule('core/analytics/youtube-csv-importer.js');
  const { AnalyticsEngine } = requireModule('core/analytics/analytics-engine.js');
  const { ExperimentTracker } = requireModule('core/analytics/experiment-tracker.js');

  assert.ok(ConceptSchema, 'ConceptSchema loaded');
  assert.ok(SeriesCatalog, 'SeriesCatalog loaded');

  const narrativeDirector = new NarrativeDirector();
  const audioDirector = new AudioDirector();
  const editorialEngine = new EditorialEngine();
  const mockCtx = createMockCanvasContext();

  for (let i = 0; i < ALL_MODES.length; i++) {
    const mode = ALL_MODES[i];
    const seed = 1001 + i * 37;
    console.log(`[E2E] Mode: ${mode} (seed=${seed})`);

    // 1. Concept Generation (deterministic)
    const specA = ConceptGenerator.generate({ mode, seed });
    const specB = ConceptGenerator.generate({ mode, seed });
    assertConceptSpec(specA, ConceptSchema);
    assert.deepStrictEqual(specA, specB, `ConceptGenerator must be deterministic for ${mode}`);

    // 2. Simulation & Bit-Exact Replay
    const sim1 = new MarbleLabAdapter(specA, specA.seed);
    const sim2 = new MarbleLabAdapter(specA, specA.seed);

    const fps = 60;
    const dt = 1 / fps;
    const maxFrames = Math.ceil((specA.rules.targetDurationSeconds + 2) * fps);

    const camera = new CameraDirector();
    const fx = new FXEngine();
    const renderer = new MarbleLabRenderer({ cameraDirector: camera, fxEngine: fx, requirePremium: true });

    for (let f = 0; f < maxFrames; f++) {
      sim1.step(dt);
      sim2.step(dt);
      const state1 = sim1.observe();
      assertFiniteState(state1, mode, specA.rules.maxEntities);
      const ballSnapshot = state1.balls.length > 0 ? { x: state1.balls[0].x, y: state1.balls[0].y } : null;
      renderer.render(mockCtx, state1, { theme: 'dark_arcade' });
      const dir = camera.getDirective();
      assert.ok(
        Number.isFinite(dir.panX) && Number.isFinite(dir.panY) &&
        Number.isFinite(dir.zoom) && Number.isFinite(dir.shake),
        `${mode}: camera directive contains NaN/Inf`
      );
      if (ballSnapshot && state1.balls.length > 0) {
        assert.strictEqual(state1.balls[0].x, ballSnapshot.x, `${mode}: renderer mutated ball x`);
        assert.strictEqual(state1.balls[0].y, ballSnapshot.y, `${mode}: renderer mutated ball y`);
      }
      if (sim1.isFinished() && sim2.isFinished()) break;
    }

    const rStats = renderer.getStats();
    assert.ok(rStats.production.frames > 0, `${mode}: renderer recorded 0 frames`);
    assert.ok(rStats.production.materialDraws > 0, `${mode}: materialDraws must be > 0`);
    assert.strictEqual(rStats.production.fallbackDraws, 0, `${mode}: fallbackDraws must be 0 in V3`);
    assert.ok(Object.keys(rStats.production.materialTypes || {}).length > 0, `${mode}: materialTypes diagnostics empty`);
    assert.ok(Number.isFinite(rStats.production.minScale) && Number.isFinite(rStats.production.maxScale), `${mode}: camera scale diagnostics not finite`);
    if (typeof camera.getDiagnostics === 'function') {
      const camDiag = camera.getDiagnostics();
      assert.ok(camDiag.samples > 0, `${mode}: camera diagnostics samples must be > 0`);
      assert.ok(Number.isFinite(camDiag.minZoom) && Number.isFinite(camDiag.maxZoom) && camDiag.minZoom <= camDiag.maxZoom, `${mode}: invalid camera zoom diagnostics`);
      assert.ok(Number.isFinite(camDiag.maxPanX) && Number.isFinite(camDiag.maxPanY), `${mode}: invalid camera pan diagnostics`);
    }

    assert.strictEqual(sim1.isFinished(), true, `${mode}: simulation did not finish within ${maxFrames} frames`);
    assert.ok(sim1.getResult() && sim1.getResult().isFinished === true, `${mode}: missing finished result`);

    const hash1 = crypto.createHash('sha256').update(JSON.stringify(sim1.getReplay())).digest('hex');
    const hash2 = crypto.createHash('sha256').update(JSON.stringify(sim2.getReplay())).digest('hex');
    assert.strictEqual(hash1, hash2, `Bit-exact replay mismatch for ${mode}`);
    assert.deepStrictEqual(sim1.getEvents(), sim2.getEvents(), `Event log replay mismatch for ${mode}`);

    const events = sim1.getEvents();
    assertSimulationEvents(events);
    assert.ok(events.some((e) => e.type === 'finish'), `${mode}: missing finish event`);

    if (mode === 'impossible_gate') {
      const gateEvents = events.filter((e) => e.type === 'gate' || e.type === 'near_miss');
      assert.ok(gateEvents.length > 0, 'impossible_gate must emit gate/near_miss crossing events');
      const narrowingGates = sim1.observe().gates.filter((g) => g.kind === 'narrowing');
      for (const g of narrowingGates) {
        assert.ok(Number.isFinite(g.width) && g.width >= g.minWidth, 'narrowing gate width fell below minWidth');
      }
    }

    // 3. Narrative Plan (Truth-Verified)
    const plan = narrativeDirector.buildPlan(events, specA);
    assertNarrativePlan(plan, events);

    // 4. Editorial Timeline & Time Remapping
    const timeline = editorialEngine.buildTimeline(specA, events, plan);
    assertEditorialTimeline(timeline);

    const midSim = timeline.totalSimSeconds * 0.5;
    const mappedVideo = TimelineExporter.simTimeToVideoTime(timeline, midSim);
    const roundTripSim = TimelineExporter.videoTimeToSimTime(timeline, mappedVideo);
    assert.ok(Math.abs(roundTripSim - midSim) < 0.05, `Time remap round-trip drift too high: ${roundTripSim} vs ${midSim}`);

    // 5. Audio Directives
    const audioCues = audioDirector.direct(events, plan, timeline);
    assert.ok(Array.isArray(audioCues) && audioCues.length > 0, `AudioDirector produced no cues for ${mode}`);
    for (const ac of audioCues) {
      assert.ok(Number.isFinite(ac.time) && Number.isFinite(ac.intensity), `${mode}: NaN/Inf in audio cue`);
    }
  }

  // 5a. V3 Camera Transform & Safe Bounds Verification
  const camState = { arena: { leftX: 60, rightX: 1020, topY: 280, bottomY: 1740 } };
  const camNormal = computeSafeWorldLayout(camState, 1080, 1920, { zoom: 1.0, panX: 0, panY: 0 });
  const camZoomed = computeSafeWorldLayout(camState, 1080, 1920, { zoom: 1.12, panX: 80, panY: -90 });
  assert.ok(camZoomed.scale > camNormal.scale, 'Camera zoom must increase world layout scale');
  assert.ok(camZoomed.pan > 0, 'Camera pan must shift world layout');
  assert.ok(camZoomed.x >= 1080 * 0.045 - 1e-6 && camZoomed.y >= 1920 * 0.23 - 1e-6, 'Camera transform violated top-left safe bounds');

  // 5b. V3 Sprite Cache Hit-Rate Verification (with mock offscreen canvas)
  let offscreenCreates = 0;
  let drawImageCalls = 0;
  const prevDoc = global.document;
  try {
    global.document = {
      createElement(tag) {
        if (tag === 'canvas') {
          offscreenCreates++;
          return { width: 0, height: 0, getContext: () => createMockCanvasContext() };
        }
        return {};
      }
    };
    const cacheSpec = ConceptGenerator.generate({ mode: 'multiplication_vs_speed', seed: 1001 });
    const cacheSim = new MarbleLabAdapter(cacheSpec, cacheSpec.seed);
    const cacheRenderer = new MarbleLabRenderer({ requirePremium: true });
    const cacheCtx = createMockCanvasContext();
    cacheCtx.drawImage = () => { drawImageCalls++; };
    for (let f = 0; f < 90; f++) {
      cacheSim.step(1 / 60);
      cacheRenderer.render(cacheCtx, cacheSim.observe(), { theme: 'dark_arcade' });
    }
    const cacheStats = cacheRenderer.getStats();
    assert.ok(cacheStats.cachedSprites > 0, 'Sprite cache must populate entries when offscreen canvas is available');
    assert.ok(drawImageCalls > 0, 'Renderer must blit cached marble sprites via drawImage');
    const hitRate = (drawImageCalls - offscreenCreates) / Math.max(1, drawImageCalls);
    assert.ok(hitRate >= 0.75, `Sprite cache hit-rate too low: ${(hitRate * 100).toFixed(1)}%`);
  } finally {
    if (prevDoc === undefined) delete global.document;
    else global.document = prevDoc;
  }
  assert.ok(MarbleLabMaterials && MarbleLabMaterials.MATERIAL_PRESETS, 'MarbleLabMaterials presets must be exported');

  // 5c. V3 Security & Hygiene Checks (scoped to Marble Lab / V3 modules)
  const scanDirs = [
    'games/marble-lab',
    'core/content',
    'core/narrative',
    'core/visual',
    'core/audio',
    'core/production'
  ];
  const secretPattern = /(?:AIza[0-9A-Za-z_-]{30,}|sk-[0-9A-Za-z]{20,}|ghp_[0-9A-Za-z]{30,}|AKIA[0-9A-Z]{16})/;
  const dangerousPattern = /\b(?:eval|new\s+Function)\s*\(/;
  const absWinPathPattern = /['"][A-Za-z]:\\(?:Gamification|Users)/;
  function walkFiles(dir) {
    const out = [];
    if (!fs.existsSync(dir)) return out;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walkFiles(full));
      else if (entry.name.endsWith('.js')) out.push(full);
    }
    return out;
  }
  const v3Files = [];
  for (const relDir of scanDirs) {
    v3Files.push(...walkFiles(path.join(ROOT, relDir)));
  }
  for (const file of walkFiles(path.join(ROOT, 'scripts'))) {
    if (path.basename(file).includes('marble-lab')) v3Files.push(file);
  }
  for (const file of v3Files) {
    const src = fs.readFileSync(file, 'utf8');
    const rel = path.relative(ROOT, file);
    assert.ok(!secretPattern.test(src), `Security hygiene failure: potential secret in ${rel}`);
    assert.ok(!dangerousPattern.test(src), `Security hygiene failure: eval/Function in ${rel}`);
    assert.ok(!absWinPathPattern.test(src), `Portability hygiene failure: hardcoded Windows path in ${rel}`);
  }

  // 5b. Tie / Draw Invariant (scoringVersion=2) & Tight Entity Cap Invariant
  const tieSim = new MarbleLabAdapter({
    mode: 'last_marble_standing',
    seed: 42,
    durationSeconds: 0.05,
    rules: { scoringVersion: 2 }
  });
  while (!tieSim.isFinished()) tieSim.step(1 / 60);
  const tieResult = tieSim.getResult();
  const tieState = tieSim.observe();
  assert.strictEqual(tieResult.isDraw, true, 'scoringVersion=2 equal metrics must produce isDraw=true');
  assert.strictEqual(tieResult.winnerId, null, 'Draw must have winnerId=null');
  assert.strictEqual(tieResult.winner, null, 'Draw must have winner=null');
  assert.strictEqual(tieState.winner, null, 'observe().winner must be null on draw');

  const tightSpec = ConceptGenerator.generate({ mode: 'split_vs_shield', seed: 777, durationProfile: 'QUICK' });
  const tightSim = new MarbleLabAdapter({
    mode: tightSpec.mode,
    seed: tightSpec.seed,
    conceptSpec: tightSpec,
    rules: { maxEntities: 24 }
  });
  while (!tightSim.isFinished()) {
    tightSim.step(1 / 60);
    const st = tightSim.observe();
    assertFiniteState(st, 'split_vs_shield(tight_cap)', 24);
  }

  // 6. Analytics & Experiment Loop
  const sampleCsv = [
    'videoId,conceptId,series,mode,hookStyle,seed,publishedAt,window,shownInFeed,stayedToWatch,views,avgViewDurationSec,avgPercentageViewed,subscribersGained,comments,shares,likes',
    'vid_01,multiplication_vs_speed_1001,impossible_races,multiplication_vs_speed,simple_competition,1001,2026-12-01T12:00:00Z,48h,1000,68.0%,680,0:18,95.0%,12,15,8,45',
    'vid_02,giant_vs_swarm_1038,physics_experiments,giant_vs_swarm,unexpected_mechanics,1038,2026-12-02T12:00:00Z,48h,1200,74.0%,888,0:20,105.0%,19,22,14,67'
  ].join('\n');

  const importer = new YouTubeCSVImporter({ window: '48h' });
  const records = importer.parseCSV(sampleCsv);
  assert.strictEqual(records.length, 2);

  const analytics = new AnalyticsEngine();
  const summary = analytics.computeChannelMedians(records);
  assert.strictEqual(typeof summary.medians.stayedToWatch, 'number');

  const tracker = new ExperimentTracker({ engine: analytics });
  tracker.recordRun(1, records[0]);
  const nextExp = tracker.recommendNextExperiment();
  assert.ok(nextExp && typeof nextExp === 'object');
  assert.strictEqual(typeof nextExp.slot, 'number');

  console.log('\n[PASS] All 8 Marble Lab modes + full E2E pipeline verified!');
}

if (require.main === module) {
  runE2E();
}

module.exports = { runE2E };
