const assert = require('assert');
const { BeatDetector, BEAT_TYPES } = require('../core/narrative/beat-detector.js');
const { NarrativeDirector } = require('../core/narrative/narrative-director.js');

console.log('🧪 RUNNING NARRATIVE DIRECTOR & BEAT DETECTOR TEST SUITE...\n');

const sampleConcept = {
  id: 'multiplication_vs_speed_01',
  version: '1.0.0',
  series: 'impossible_races',
  channelIdentity: 'The Marble Lab',
  mode: 'multiplication_vs_speed',
  premise: 'One multiplying marble vs 36 speed marbles.',
  curiosityQuestion: 'Can speed beat exponential growth?',
  openingHook: {
    style: 'simple_competition',
    headline: '1 BALL vs 36 BALLS',
    subline: 'One ball multiplies. The others never stop.',
    firstFrameAction: 'Immediate barrier collision at t=0.3s'
  },
  rules: {
    durationProfile: 'STANDARD',
    targetDurationSeconds: 20,
    winCondition: 'highest_count',
    maxEntities: 240,
    gravityMode: 'normal',
    gateMode: 'breakable',
    comebackThreshold: 0.35
  },
  payoff: {
    revealStyle: 'count_burst',
    replayPrompt: 'Did you spot the turning point at 9s?',
    loopTransition: 'Cut back to t=0 opening impact'
  },
  seed: 42
};

// =========================================================================
// TEST 1: All 6 Narrative Beats + Lead Changes + Replay Score
// =========================================================================
console.log('▶ TEST 1: 6-Beat Detection, Lead Changes & Replay Score');
{
  const events = [
    { id: 'evt_001', type: 'intro', time: 0.1, frame: 6, teamId: null, x: 540, y: 300, intensity: 0.4, lane: 'center', data: {} },
    { id: 'evt_002', type: 'near_miss', time: 0.55, frame: 33, teamId: 'left', x: 320, y: 640, intensity: 0.88, lane: 'left', data: {} },
    { id: 'evt_003', type: 'gate', time: 1.8, frame: 108, teamId: 'right', x: 760, y: 800, intensity: 0.55, lane: 'right', data: {} },
    { id: 'evt_004', type: 'lead', time: 2.4, frame: 144, teamId: 'right', x: 760, y: 900, intensity: 0.6, lane: 'right', data: { leader: 'right' } },
    { id: 'evt_005', type: 'multiplication', time: 4.2, frame: 252, teamId: 'left', x: 320, y: 1100, intensity: 0.82, lane: 'left', data: { delta: 8, count: 9 } },
    { id: 'evt_006', type: 'lead', time: 8.5, frame: 510, teamId: 'left', x: 320, y: 1250, intensity: 0.78, lane: 'left', data: { leader: 'left' } },
    { id: 'evt_007', type: 'comeback_trigger', time: 10.4, frame: 624, teamId: 'right', x: 760, y: 1320, intensity: 0.86, lane: 'right', data: { leader: 'right' } },
    { id: 'evt_008', type: 'tension', time: 15.2, frame: 912, teamId: 'left', x: 340, y: 1620, intensity: 0.9, lane: 'left', data: {} },
    { id: 'evt_009', type: 'near_miss', time: 17.6, frame: 1056, teamId: 'left', x: 360, y: 1750, intensity: 0.94, lane: 'left', data: {} },
    { id: 'evt_010', type: 'finish', time: 19.5, frame: 1170, teamId: 'left', x: 360, y: 1850, intensity: 1.0, lane: 'left', data: { winner: 'left', finalCount: 64 } }
  ];

  const director = new NarrativeDirector();
  const plan = director.buildPlan(events, sampleConcept);

  assert.strictEqual(plan.conceptId, 'multiplication_vs_speed_01');
  assert.strictEqual(plan.verifiedTruth, true);
  assert.strictEqual(plan.winner, 'left');
  assert.strictEqual(plan.leadChanges, 2, 'Should count right -> left -> right as 2 lead changes');
  assert(plan.replayScore >= 60 && plan.replayScore <= 100, `Unexpected replayScore: ${plan.replayScore}`);
  assert.strictEqual(plan.beats.length, 6, 'Must emit all 6 narrative beats');

  const expectedOrder = [
    BEAT_TYPES.STOP_SCROLL,
    BEAT_TYPES.ESTABLISH_CHALLENGE,
    BEAT_TYPES.FIRST_PAYOFF,
    BEAT_TYPES.ESCALATION,
    BEAT_TYPES.TENSION,
    BEAT_TYPES.PAYOFF_LOOP
  ];
  assert.deepStrictEqual(plan.beats.map((b) => b.beatType), expectedOrder);

  assert.strictEqual(plan.beats[0].anchorEventId, 'evt_002');
  assert.strictEqual(plan.beats[0].headline, '1 BALL vs 36 BALLS');
  assert.strictEqual(plan.beats[2].anchorEventId, 'evt_005');
  assert.strictEqual(plan.beats[3].anchorEventId, 'evt_007');
  assert.strictEqual(plan.beats[4].anchorEventId, 'evt_009');
  assert.strictEqual(plan.beats[5].anchorEventId, 'evt_010');
  assert.strictEqual(plan.loopRecommendation.style, 'seamless_hook_cut');

  console.log('  ✓ PASSED: All 6 beats, leadChanges, replayScore, and loop recommendation verified.\n');
}

// =========================================================================
// TEST 2: Dead-Zone Detection (low_activity vs intentional suspense_pause)
// =========================================================================
console.log('▶ TEST 2: Dead-Zone Detection (low_activity vs suspense_pause)');
{
  const events = [
    { id: 'e1', type: 'barrier_break', time: 0.5, frame: 30, teamId: 'left', intensity: 0.85 },
    // Low-intensity bounces during 0.5s .. 4.0s should NOT break a low_activity dead zone
    { id: 'e2', type: 'bounce', time: 1.6, frame: 96, teamId: 'left', intensity: 0.15 },
    { id: 'e3', type: 'bounce', time: 2.8, frame: 168, teamId: 'right', intensity: 0.2 },
    { id: 'e4', type: 'multiplication', time: 4.1, frame: 246, teamId: 'left', intensity: 0.8 },
    // Active mid-game
    { id: 'e5', type: 'elimination', time: 10.5, frame: 630, teamId: 'right', intensity: 0.75 },
    // Intentional 2.5s late-game suspense pause before climax finish at 13.0s
    { id: 'e6', type: 'finish', time: 13.0, frame: 780, teamId: 'left', intensity: 0.98, data: { winner: 'left' } }
  ];

  const detector = new BeatDetector();
  const deadZones = detector.detectDeadZones(events, { durationSeconds: 13.5 });

  const lowZones = deadZones.filter((d) => d.reason === 'low_activity');
  const suspenseZones = deadZones.filter((d) => d.reason === 'suspense_pause');

  assert(lowZones.length >= 1, 'Should detect at least 1 low_activity dead zone');
  assert(lowZones[0].recommendedSpeed > 1.0 && lowZones[0].recommendedSpeed <= 2.5, 'low_activity should recommend speedup > 1.0');
  assert.strictEqual(suspenseZones.length, 1, 'Should classify late-game pre-finish pause as suspense_pause');
  assert.strictEqual(suspenseZones[0].recommendedSpeed, 1.0, 'suspense_pause should preserve 1.0x speed');

  console.log('  ✓ PASSED: low_activity speedup and suspense_pause preservation verified.\n');
}

// =========================================================================
// TEST 3: Truth Verification (Never Fabricates Winners or Events)
// =========================================================================
console.log('▶ TEST 3: Truth Verification & Short-Duration Scaling');
{
  // Unfinished simulation with lead events but NO finish event
  const unfinishedEvents = [
    { id: 'u1', type: 'lead', time: 0.4, frame: 24, teamId: 'right', intensity: 0.7, data: { leader: 'right' } },
    { id: 'u2', type: 'multiplication', time: 3.5, frame: 210, teamId: 'left', intensity: 0.75 },
    { id: 'u3', type: 'lead', time: 6.0, frame: 360, teamId: 'left', intensity: 0.8, data: { leader: 'left' } }
  ];
  const validIds = new Set(unfinishedEvents.map((e) => e.id));

  const director = new NarrativeDirector();
  const plan = director.buildPlan(unfinishedEvents, sampleConcept, { durationSeconds: 9.0 });

  assert.strictEqual(plan.verifiedTruth, true);
  assert.strictEqual(plan.winner, null, 'Must NOT fabricate a winner when no finish event exists');
  assert.strictEqual(plan.leadChanges, 1);
  assert.strictEqual(plan.loopRecommendation.style, 'cliffhanger_loop');

  for (const beat of plan.beats) {
    assert(beat.startTime >= 0 && beat.endTime >= beat.startTime && beat.endTime <= 9.0,
      `Beat ${beat.beatType} out of bounds: [${beat.startTime}, ${beat.endTime}]`);
    if (beat.anchorEventId !== null) {
      assert(validIds.has(beat.anchorEventId), `Fabricated anchorEventId: ${beat.anchorEventId}`);
    }
  }

  // Empty events edge case
  const emptyPlan = director.buildPlan([], null);
  assert.strictEqual(emptyPlan.verifiedTruth, true);
  assert.strictEqual(emptyPlan.winner, null);
  assert.strictEqual(emptyPlan.leadChanges, 0);
  assert.strictEqual(emptyPlan.replayScore, 0);
  assert(emptyPlan.beats.every((b) => b.anchorEventId === null), 'Empty events must have null anchorEventIds');

  console.log('  ✓ PASSED: Truth verification, short-duration scaling, and empty-event safety verified.\n');
}

// =========================================================================
// TEST 4: UMD Export Check
// =========================================================================
console.log('▶ TEST 4: UMD Export Verification');
{
  assert.strictEqual(typeof BeatDetector, 'function');
  assert.strictEqual(typeof NarrativeDirector, 'function');
  console.log('  ✓ PASSED: CommonJS/UMD exports verified.\n');
}

console.log('✅ ALL NARRATIVE DIRECTOR TESTS PASSED!');
