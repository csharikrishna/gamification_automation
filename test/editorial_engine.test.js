const assert = require('assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const { EditorialEngine } = require('../core/production/editorial-engine');
const { TimelineExporter } = require('../core/production/timeline-exporter');

console.log('🧪 RUNNING EDITORIAL ENGINE & TIMELINE EXPORTER TEST SUITE...\n');

function makeSampleConcept(overrides = {}) {
  return Object.assign({
    id: 'multiplication_vs_speed_test_01',
    version: '1.0.0',
    series: 'impossible_races',
    channelIdentity: 'The Marble Lab',
    mode: 'multiplication_vs_speed',
    premise: 'One fast marble vs one multiplying marble.',
    curiosityQuestion: 'Can pure speed beat exponential growth?',
    openingHook: {
      style: 'simple_competition',
      headline: '1 FAST BALL vs MULTIPLIER',
      subline: 'Speed vs exponential growth.',
      firstFrameAction: 'Immediate launch at t=0'
    },
    rules: {
      durationProfile: 'STANDARD',
      targetDurationSeconds: 26,
      winCondition: 'highest_count',
      maxEntities: 240,
      gravityMode: 'normal',
      gateMode: 'standard',
      comebackThreshold: null
    },
    payoff: {
      revealStyle: 'winner_zoom',
      replayPrompt: 'Did you spot the turning point?',
      loopTransition: 'seamless_fade'
    },
    seed: 1337
  }, overrides);
}

function makeSampleEvents() {
  return [
    { id: 'evt_001', type: 'intro', time: 0.05, frame: 3, teamId: null, x: 540, y: 300, intensity: 0.7, lane: 'center', data: {} },
    { id: 'evt_002', type: 'bounce', time: 0.6, frame: 36, teamId: 'left', x: 300, y: 500, intensity: 0.4, lane: 'left', data: {} },
    { id: 'evt_003', type: 'multiplication', time: 2.4, frame: 144, teamId: 'right', x: 760, y: 720, intensity: 0.85, lane: 'right', data: { delta: 4 } },
    { id: 'evt_004', type: 'gate', time: 8.5, frame: 510, teamId: 'left', x: 290, y: 1100, intensity: 0.8, lane: 'left', data: {} },
    { id: 'evt_005', type: 'comeback_trigger', time: 14.2, frame: 852, teamId: 'right', x: 780, y: 1240, intensity: 0.95, lane: 'right', data: {} },
    { id: 'evt_006', type: 'tension', time: 20.0, frame: 1200, teamId: null, x: 540, y: 1400, intensity: 0.85, lane: 'center', data: {} },
    { id: 'evt_007', type: 'finish', time: 24.5, frame: 1470, teamId: 'right', x: 770, y: 1650, intensity: 1.0, lane: 'right', data: {} }
  ];
}

function makeSampleNarrative() {
  return {
    conceptId: 'multiplication_vs_speed_test_01',
    durationSeconds: 26,
    beats: [
      { beatType: 'stop_scroll', startTime: 0, endTime: 2.0, anchorEventId: 'evt_001', headline: '1 FAST BALL vs MULTIPLIER', summary: 'Hook', intensity: 0.8 },
      { beatType: 'establish_challenge', startTime: 2.0, endTime: 5.5, anchorEventId: 'evt_003', headline: null, summary: 'First split', intensity: 0.7 },
      { beatType: 'first_payoff', startTime: 5.5, endTime: 10.0, anchorEventId: 'evt_004', headline: 'FIRST GATE SHATTERED', summary: 'Gate break', intensity: 0.85 },
      { beatType: 'escalation', startTime: 10.0, endTime: 18.0, anchorEventId: 'evt_005', headline: 'COMEBACK SURGE', summary: 'Comeback', intensity: 0.92 },
      { beatType: 'tension', startTime: 18.0, endTime: 23.5, anchorEventId: 'evt_006', headline: null, summary: 'Neck and neck', intensity: 0.9 },
      { beatType: 'payoff_loop', startTime: 23.5, endTime: 26.0, anchorEventId: 'evt_007', headline: 'EXPONENTIAL WINS!', summary: 'Finish', intensity: 1.0 }
    ],
    deadZones: [
      { startTime: 4.0, endTime: 7.0, reason: 'low_activity', recommendedSpeed: 2.0 }
    ],
    leadChanges: 3,
    winner: 'right',
    replayScore: 86,
    verifiedTruth: true
  };
}

// =========================================================================
// TEST 1: Segment Continuity, Dead-Zone Speed-Up & Climax Slow-Mo
// =========================================================================
console.log('▶ TEST 1: Timeline Segment Continuity & Speed Ramps');
{
  const engine = new EditorialEngine();
  const concept = makeSampleConcept();
  const events = makeSampleEvents();
  const narrative = makeSampleNarrative();

  const timeline = engine.buildTimeline(concept, events, narrative);

  assert.strictEqual(timeline.conceptId, concept.id);
  assert.strictEqual(timeline.seed, concept.seed);
  assert.strictEqual(timeline.totalSimSeconds, 26);
  assert(Array.isArray(timeline.segments) && timeline.segments.length >= 3, 'Should produce multiple segments');

  // Strict continuity check
  assert.strictEqual(timeline.segments[0].simStart, 0, 'First segment must start at 0');
  for (let i = 0; i < timeline.segments.length; i++) {
    const seg = timeline.segments[i];
    assert(seg.simEnd > seg.simStart, `Segment ${i} must have positive duration`);
    assert(seg.playbackRate > 0, `Segment ${i} must have positive playbackRate`);
    if (i > 0) {
      assert.strictEqual(seg.simStart, timeline.segments[i - 1].simEnd, `Segment ${i} must connect seamlessly to previous`);
    }
  }
  assert.strictEqual(
    timeline.segments[timeline.segments.length - 1].simEnd,
    timeline.totalSimSeconds,
    'Last segment must end at totalSimSeconds'
  );

  // Verify dead-zone speed-up (> 1.0) and climax slow-mo (< 1.0)
  const hasSpeedUp = timeline.segments.some(s => s.playbackRate > 1.2);
  const hasSlowMo = timeline.segments.some(s => s.playbackRate < 0.95);
  assert(hasSpeedUp, 'Dead zone should produce a speed-up segment (playbackRate > 1.2)');
  assert(hasSlowMo, 'Climax should produce a slow-mo segment (playbackRate < 0.95)');

  console.log(`  ✓ PASSED: ${timeline.segments.length} continuous segments with speed-ups & climax slow-mo.\n`);
}

// =========================================================================
// TEST 2: Monotonic & Invertible Time-Remapping (TimelineExporter)
// =========================================================================
console.log('▶ TEST 2: Monotonic & Invertible Time-Remapping');
{
  const engine = new EditorialEngine();
  const timeline = engine.buildTimeline(makeSampleConcept(), makeSampleEvents(), makeSampleNarrative());
  const exporter = new TimelineExporter(timeline);

  const outputDuration = TimelineExporter.getOutputDuration(timeline);
  assert(outputDuration > 0 && Number.isFinite(outputDuration), 'Output duration must be positive');
  assert(Math.abs(outputDuration - timeline.targetOutputSeconds) < 1e-4, 'targetOutputSeconds should match mapped output duration');

  // Sample 120 points across [0, totalSimSeconds]
  let prevVideo = -1;
  for (let i = 0; i <= 120; i++) {
    const simT = (i / 120) * timeline.totalSimSeconds;
    const vidT = exporter.simTimeToVideoTime(simT);
    assert(vidT > prevVideo, `simTimeToVideoTime must be strictly increasing at simT=${simT}`);
    prevVideo = vidT;

    const roundTrip = exporter.videoTimeToSimTime(vidT);
    assert(Math.abs(roundTrip - simT) < 1e-7, `Round-trip mismatch at simT=${simT}: got ${roundTrip}`);
  }

  // Remap events preserves causal ordering
  const events = makeSampleEvents();
  const remapped = TimelineExporter.remapEventsToVideoTime(timeline, events);
  for (let i = 1; i < remapped.length; i++) {
    assert(remapped[i].time >= remapped[i - 1].time, 'Remapped events must preserve causal order');
  }

  console.log(`  ✓ PASSED: 121-point monotonic & invertible round-trip verified (output=${outputDuration.toFixed(2)}s).\n`);
}

// =========================================================================
// TEST 3: Dynamic coverFrameSeconds Selection
// =========================================================================
console.log('▶ TEST 3: Dynamic coverFrameSeconds Selection');
{
  const engine = new EditorialEngine();

  const eventsEarlyPeak = [
    { id: 'e1', type: 'intro', time: 0.1, intensity: 0.5, lane: 'center' },
    { id: 'e2', type: 'barrier_break', time: 6.2, intensity: 0.98, lane: 'left' },
    { id: 'e3', type: 'bounce', time: 15.0, intensity: 0.2, lane: 'right' }
  ];
  const tl1 = engine.buildTimeline(makeSampleConcept(), eventsEarlyPeak, { durationSeconds: 20, beats: [], deadZones: [] });

  const eventsLatePeak = [
    { id: 'e1', type: 'intro', time: 0.1, intensity: 0.5, lane: 'center' },
    { id: 'e2', type: 'bounce', time: 5.0, intensity: 0.2, lane: 'left' },
    { id: 'e3', type: 'comeback_trigger', time: 14.8, intensity: 0.99, lane: 'right' }
  ];
  const tl2 = engine.buildTimeline(makeSampleConcept(), eventsLatePeak, { durationSeconds: 20, beats: [], deadZones: [] });

  assert(tl1.coverFrameSeconds >= 0 && tl1.coverFrameSeconds <= 20, 'coverFrameSeconds 1 within bounds');
  assert(tl2.coverFrameSeconds >= 0 && tl2.coverFrameSeconds <= 20, 'coverFrameSeconds 2 within bounds');
  assert.notStrictEqual(tl1.coverFrameSeconds, tl2.coverFrameSeconds, 'coverFrameSeconds must adapt dynamically to peak events');
  assert.strictEqual(tl1.coverFrameSeconds, 6.2, 'Should pick peak barrier_break at 6.2s');
  assert.strictEqual(tl2.coverFrameSeconds, 14.8, 'Should pick peak comeback_trigger at 14.8s');

  console.log(`  ✓ PASSED: Dynamic coverFrameSeconds (${tl1.coverFrameSeconds}s vs ${tl2.coverFrameSeconds}s).\n`);
}

// =========================================================================
// TEST 4: Configurable Duration Profiles & Serialization
// =========================================================================
console.log('▶ TEST 4: Configurable Duration Profiles & Serialization');
{
  const engine = new EditorialEngine();
  const quick = engine.buildTimeline(
    makeSampleConcept({ rules: { durationProfile: 'QUICK', targetDurationSeconds: 14 } }),
    [{ id: 'q1', type: 'finish', time: 13.2, intensity: 1.0, lane: 'center' }],
    { durationSeconds: 14, beats: [], deadZones: [] }
  );
  const extended = engine.buildTimeline(
    makeSampleConcept({ rules: { durationProfile: 'EXTENDED', targetDurationSeconds: 50 } }),
    [{ id: 'x1', type: 'finish', time: 48.0, intensity: 1.0, lane: 'center' }],
    { durationSeconds: 50, beats: [], deadZones: [] }
  );

  assert(quick.totalSimSeconds < extended.totalSimSeconds, 'Profiles must support distinct durations');
  assert(quick.targetOutputSeconds < 22 && extended.targetOutputSeconds > 35, 'Output durations reflect profile');

  const tmpFile = path.join(os.tmpdir(), `editorial_test_${Date.now()}.json`);
  TimelineExporter.exportToFile(quick, tmpFile);
  const parsed = JSON.parse(fs.readFileSync(tmpFile, 'utf8'));
  fs.unlinkSync(tmpFile);

  assert.strictEqual(parsed.conceptId, quick.conceptId);
  assert(Array.isArray(parsed.segments) && parsed.segments[0].videoStart === 0);
  assert(Number.isFinite(parsed.coverFrameVideoSeconds));

  console.log(`  ✓ PASSED: Profiles (QUICK=${quick.targetOutputSeconds}s, EXTENDED=${extended.targetOutputSeconds}s) & JSON export verified.\n`);
}

console.log('🎉 ALL EDITORIAL ENGINE TESTS PASSED!');
