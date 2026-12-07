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
const os = require('os');
const { createHash } = require('crypto');
const { evaluateQuality } = require('../games/marble-lab/production/quality');
const { hashJSON, buildRenderEvidence } = require('../games/marble-lab/production/render-evidence');
const { validateEvidence, packageReview, ALL_ARCHIVE_DIRS } = require('../scripts/package-marble-lab-review');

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

function makeValidSampleFixture(dir, mode, index, commit = 'a'.repeat(40), tree = 'b'.repeat(40)) {
  const seed = 1000 + index;
  const videoName = `${mode}_seed${seed}.mp4`;
  const videoPath = path.join(dir, videoName);
  const videoBytes = Buffer.from(`MP4_FIXTURE_${mode}_${seed}`);
  fs.writeFileSync(videoPath, videoBytes);
  const sha256 = createHash('sha256').update(videoBytes).digest('hex');

  const result = {
    isFinished: true,
    isDraw: false,
    winner: 'LEFT',
    winnerId: 'left',
    winningScore: 12,
    losingScore: 9
  };
  const events = [
    { id: 'evt_1', type: 'intro', time: 0, frame: 0 },
    { id: 'evt_2', type: 'finish', time: 18, frame: 1080, data: { winnerId: 'left', winningScore: 12, losingScore: 9 } }
  ];
  const eventHash = hashJSON(events);
  const evidence = {
    schemaVersion: 3,
    source: { commit, tree, dirty: false },
    mode,
    seed,
    conceptSpec: { id: `${mode}_1`, mode, seed },
    adapterConfig: { mode, seed },
    normalizedConfig: { mode, seed },
    theme: 'dark_arcade',
    fps: 60,
    dt: 1 / 60,
    frameCount: 1080,
    result,
    events,
    eventHash,
    browserEventHash: eventHash,
    timeline: {
      segments: [{ simStart: 0, simEnd: 18, playbackRate: 1 }],
      cameraMarkers: [{ time: 0, panX: 0, panY: 0, zoom: 1.04, shake: 0 }],
      captionOverlays: [],
      loopTransition: { enabled: true, fadeSeconds: 0.35 }
    },
    qualityReport: { passed: true, score: 90, issues: [] },
    renderer: {
      cachedSprites: 8,
      camera: { panX: 0, panY: 0, zoom: 1.05, shake: 0 },
      production: {
        frames: 1080,
        materialDraws: 4320,
        fallbackDraws: 0,
        cameraFrames: 900,
        minScale: 0.9,
        maxScale: 1.05,
        maxPan: 18.5,
        materialTypes: { glass: 2160, metal: 2160 }
      }
    },
    validation: {
      valid: true,
      bitstreamVerified: true,
      width: 1080,
      height: 1920,
      fps: 60,
      exactFrameCount: 1080,
      durationSeconds: 18,
      hasAudio: true,
      loudnessLufs: -13.1,
      truePeakDbtp: -2.0,
      sha256,
      filePath: videoName
    }
  };
  const evidencePath = path.join(dir, `${mode}_seed${seed}_evidence.json`);
  fs.writeFileSync(evidencePath, JSON.stringify(evidence, null, 2));
  return { evidence, evidencePath, videoPath };
}

test('buildRenderEvidence and validateEvidence reject null winners, wrong scores, and missing diagnostics', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-ev-'));
  try {
    const { evidence } = makeValidSampleFixture(tmp, 'giant_vs_swarm', 1);
    assert.doesNotThrow(() => validateEvidence(evidence));

    const nullWinner = structuredClone(evidence);
    nullWinner.result.winnerId = null;
    assert.throws(() => validateEvidence(nullWinner), /authoritative result/);

    const swappedScores = structuredClone(evidence);
    swappedScores.result.winningScore = 5;
    swappedScores.result.losingScore = 10;
    assert.throws(() => validateEvidence(swappedScores), /authoritative result/);

    const noMaterials = structuredClone(evidence);
    noMaterials.renderer.production.materialTypes = {};
    assert.throws(() => validateEvidence(noMaterials), /material, or camera diagnostics/);

    const noCameraBounds = structuredClone(evidence);
    delete noCameraBounds.renderer.production.maxScale;
    assert.throws(() => validateEvidence(noCameraBounds), /material, or camera diagnostics/);

    assert.throws(() => buildRenderEvidence({
      identity: evidence.source,
      conceptSpec: evidence.conceptSpec,
      adapterConfig: evidence.adapterConfig,
      normalizedConfig: evidence.normalizedConfig,
      events: evidence.events,
      result: { ...evidence.result, winnerId: null },
      timeline: evidence.timeline,
      qualityReport: evidence.qualityReport,
      validation: evidence.validation,
      browserProof: { eventHash: evidence.eventHash, result: evidence.result, renderer: evidence.renderer },
      fps: 60,
      frameCount: 1080,
      theme: 'dark_arcade'
    }), /authoritative simulation result/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('packageReview builds full V3 archive and rejects mixed git revisions or incomplete V3 artifacts', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-pkg-'));
  const modes = ['multiplication_vs_speed', 'giant_vs_swarm', 'gravity_vs_chaos', 'last_marble_standing', 'comeback_machine'];
  try {
    const fixturesDir = path.join(tmp, 'fixtures');
    const artifactsDir = path.join(tmp, 'artifacts');
    fs.mkdirSync(fixturesDir, { recursive: true });
    for (const sub of ['individual_contact_sheets', 'before_after', 'seed_qualification', 'benchmarks', 'test_results', 'code_review']) {
      fs.mkdirSync(path.join(artifactsDir, sub), { recursive: true });
    }
    fs.writeFileSync(path.join(artifactsDir, 'individual_contact_sheets', '01_sheet.png'), 'PNG_DATA');
    fs.writeFileSync(path.join(artifactsDir, 'before_after', 'comparison.png'), 'PNG_DATA');
    fs.writeFileSync(path.join(artifactsDir, 'seed_qualification', 'qual.json'), JSON.stringify({ passedCount: 10 }));
    fs.writeFileSync(path.join(artifactsDir, 'benchmarks', 'bench.json'), JSON.stringify({ fps: 60 }));
    fs.writeFileSync(path.join(artifactsDir, 'test_results', 'results.txt'), 'PASS 100%');
    fs.writeFileSync(path.join(artifactsDir, 'code_review', 'AUDIO_AUDIT.md'), '# Audio Audit\n\nVerified.\n');

    const samples = modes.map((m, i) => makeValidSampleFixture(fixturesDir, m, i));
    const evidencePaths = samples.map(s => s.evidencePath);
    const dest = path.join(tmp, 'review_v3');

    const entries = packageReview(dest, evidencePaths, { artifactsDir, requireCompleteV3: true });
    assert.equal(entries.length, 5);
    for (const dir of ALL_ARCHIVE_DIRS) {
      assert.ok(fs.existsSync(path.join(dest, dir)), `Missing archive dir: ${dir}`);
    }
    assert.ok(fs.existsSync(path.join(dest, 'event_logs', '01_multiplication_vs_speed.json')));
    assert.ok(fs.existsSync(path.join(dest, 'material_diagnostics', '02_giant_vs_swarm.json')));
    assert.ok(fs.existsSync(path.join(dest, 'camera_diagnostics', '03_gravity_vs_chaos.json')));
    assert.ok(fs.existsSync(path.join(dest, 'code_review', 'AUDIO_AUDIT.md')));

    const manifest = JSON.parse(fs.readFileSync(path.join(dest, 'REVIEW_MANIFEST.json'), 'utf8'));
    assert.equal(manifest.visualReview, 'PENDING_HUMAN_INSPECTION');
    assert.equal(manifest.supplementalArtifacts.hasAudioAudit, true);

    // Reject incomplete V3 when strict mode is enabled
    assert.throws(
      () => packageReview(path.join(tmp, 'review_incomplete'), evidencePaths, { requireCompleteV3: true }),
      /Missing individual_contact_sheets/
    );

    // Reject mixed git revisions
    const mixed = makeValidSampleFixture(fixturesDir, 'comeback_machine', 99, 'c'.repeat(40), 'd'.repeat(40));
    const mixedPaths = [...evidencePaths.slice(0, 4), mixed.evidencePath];
    assert.throws(
      () => packageReview(path.join(tmp, 'review_mixed'), mixedPaths),
      /same source revision/
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
