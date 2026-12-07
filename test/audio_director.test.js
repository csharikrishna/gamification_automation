const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { SoundProfiles } = require('../core/audio/sound-profiles');
const { AudioDirector } = require('../core/audio/audio-director');

console.log('🔊 RUNNING AUDIO DIRECTOR & SOUND PROFILES TEST SUITE...\n');

// =========================================================================
// TEST 1: SoundProfiles — 3 Profiles & All 12+ SimulationEvent Mappings
// =========================================================================
console.log('▶ TEST 1: SoundProfiles event-to-cue mapping across all 3 profiles');
{
  const profiles = SoundProfiles.listProfiles();
  assert(profiles.includes('marble_lab_arcade'), 'Must include marble_lab_arcade');
  assert(profiles.includes('marble_lab_tension'), 'Must include marble_lab_tension');
  assert(profiles.includes('marble_lab_clean'), 'Must include marble_lab_clean');

  const eventTypes = [
    'bounce', 'multiplication', 'barrier_break', 'shield_block',
    'elimination', 'comeback_trigger', 'gravity_shift', 'near_miss',
    'tension', 'finish', 'intro', 'lead', 'gate', 'tally'
  ];

  const validCues = new Set(SoundProfiles.VALID_CUES);
  const validLanes = new Set(['left', 'right', 'center']);

  for (const profileName of profiles) {
    for (const type of eventTypes) {
      const directive = SoundProfiles.mapEventToDirective({
        id: `evt_${type}`,
        type,
        time: 1.25,
        lane: 'left',
        intensity: 0.8
      }, profileName);

      assert(validCues.has(directive.cue), `${profileName}:${type} produced invalid cue: ${directive.cue}`);
      assert(validLanes.has(directive.lane), `Invalid lane: ${directive.lane}`);
      assert(directive.intensity >= 0 && directive.intensity <= 1, `Intensity out of range: ${directive.intensity}`);
      assert.strictEqual(typeof directive.pitchSemitones, 'number', 'pitchSemitones must be numeric');
      assert(directive.duckMusicDb <= 0, `duckMusicDb must be <= 0, got ${directive.duckMusicDb}`);
    }
  }

  // Verify profile differentiation
  const tensionFinish = SoundProfiles.mapEventToDirective({ type: 'finish', time: 5 }, 'marble_lab_tension');
  const cleanFinish = SoundProfiles.mapEventToDirective({ type: 'finish', time: 5 }, 'marble_lab_clean');
  assert(tensionFinish.duckMusicDb < cleanFinish.duckMusicDb, 'Tension profile should duck music deeper than clean profile');

  console.log('  ✓ PASSED: All 3 profiles and 14 event types map to valid AudioDirectives.\n');
}

// =========================================================================
// TEST 2: AudioDirector — Speed-Ramp Timestamp Remapping & NarrativePlan
// =========================================================================
console.log('▶ TEST 2: Speed-ramp timestamp remapping & NarrativePlan integration');
{
  const director = new AudioDirector({ profile: 'marble_lab_arcade' });

  const editorialTimeline = {
    conceptId: 'test_concept_01',
    seed: 42,
    totalSimSeconds: 10,
    targetOutputSeconds: 12,
    segments: [
      { simStart: 0, simEnd: 2, playbackRate: 1.0, beatType: 'stop_scroll' },     // video: 0..2
      { simStart: 2, simEnd: 6, playbackRate: 2.0, beatType: 'escalation' },      // video: 2..4
      { simStart: 6, simEnd: 10, playbackRate: 0.5, beatType: 'payoff_loop' }     // video: 4..12
    ]
  };

  assert.strictEqual(director.remapTime(0, editorialTimeline), 0);
  assert.strictEqual(director.remapTime(1.0, editorialTimeline), 1.0);
  assert.strictEqual(director.remapTime(2.0, editorialTimeline), 2.0);
  assert.strictEqual(director.remapTime(4.0, editorialTimeline), 3.0);
  assert.strictEqual(director.remapTime(6.0, editorialTimeline), 4.0);
  assert.strictEqual(director.remapTime(8.0, editorialTimeline), 8.0);
  assert.strictEqual(director.remapTime(10.0, editorialTimeline), 12.0);

  const events = [
    { id: 'e1', type: 'bounce', time: 1.0, x: 200, lane: 'left', intensity: 0.5 },
    { id: 'e2', type: 'multiplication', time: 4.0, x: 800, lane: 'right', intensity: 0.7 },
    { id: 'e3', type: 'barrier_break', time: 8.0, x: 540, lane: 'center', intensity: 0.8 },
    { id: 'e4', type: 'shield_block', time: 8.5, x: 300, lane: 'left', intensity: 0.7 },
    { id: 'e5', type: 'elimination', time: 9.0, x: 750, lane: 'right', intensity: 0.9 }
  ];

  const narrativePlan = {
    conceptId: 'test_concept_01',
    durationSeconds: 10,
    beats: [
      { beatType: 'stop_scroll', startTime: 0, endTime: 2, anchorEventId: null, intensity: 0.95 },
      { beatType: 'tension', startTime: 6, endTime: 9, anchorEventId: 'e3', intensity: 0.9 },
      { beatType: 'payoff_loop', startTime: 9.5, endTime: 10, anchorEventId: null, intensity: 1.0 }
    ]
  };

  const directives = director.direct(events, narrativePlan, editorialTimeline);

  // Should include injected intro_hit (t=0), tension_riser (t=4.0), payoff (t=11.0) + 5 events = 8 directives
  assert.strictEqual(directives.length, 8, `Expected 8 directives, got ${directives.length}`);

  // Verify monotonic timestamps
  for (let i = 1; i < directives.length; i++) {
    assert(directives[i].time >= directives[i - 1].time, 'Directives must be sorted monotonically by time');
  }

  // Verify specific remapped cues
  const intro = directives.find((d) => d.cue === 'intro_hit');
  const bounce = directives.find((d) => d.cue === 'click');
  const mult = directives.find((d) => d.cue === 'rise_tone');
  const riser = directives.find((d) => d.cue === 'tension_riser');
  const barrier = directives.find((d) => d.cue === 'barrier_break');
  const payoff = directives.find((d) => d.cue === 'payoff');

  assert(intro && Math.abs(intro.time - 0) < 1e-6, 'Injected intro_hit at t=0');
  assert(bounce && Math.abs(bounce.time - 1.0) < 1e-6, 'Bounce remapped to 1.0s');
  assert(mult && Math.abs(mult.time - 3.0) < 1e-6, 'Multiplication at sim 4s remapped to 3.0s');
  assert(riser && Math.abs(riser.time - 4.0) < 1e-6, 'Tension beat at sim 6s remapped to 4.0s');
  assert(barrier && Math.abs(barrier.time - 8.0) < 1e-6, 'Barrier break at sim 8s remapped to 8.0s');
  assert(payoff && Math.abs(payoff.time - 11.0) < 1e-6, 'Payoff beat at sim 9.5s remapped to 11.0s');

  console.log('  ✓ PASSED: Speed-ramp remapping and NarrativePlan beat injection verified.\n');
}

// =========================================================================
// TEST 3: AudioDirector.renderWav — Premium & Synthesizer WAV Generation
// =========================================================================
console.log('▶ TEST 3: WAV buffer & file generation (PremiumAudio & AudioSynthesizer)');
{
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'audio-dir-test-'));
  const premiumPath = path.join(tmpDir, 'premium_out.wav');
  const synthPath = path.join(tmpDir, 'synth_out.wav');

  const sampleEvents = [
    { id: 's1', type: 'intro', time: 0.0, lane: 'center', intensity: 0.95 },
    { id: 's2', type: 'bounce', time: 0.3, lane: 'left', intensity: 0.5 },
    { id: 's3', type: 'multiplication', time: 0.7, lane: 'right', intensity: 0.8 },
    { id: 's4', type: 'shield_block', time: 1.1, lane: 'left', intensity: 0.75 },
    { id: 's5', type: 'comeback_trigger', time: 1.4, lane: 'right', intensity: 0.9 },
    { id: 's6', type: 'tension', time: 1.6, lane: 'center', intensity: 0.9 },
    { id: 's7', type: 'elimination', time: 2.0, lane: 'left', intensity: 0.88 },
    { id: 's8', type: 'finish', time: 2.4, lane: 'center', intensity: 1.0 }
  ];

  function assertValidWav(buf, expectedSampleRate, durationSec) {
    assert(Buffer.isBuffer(buf), 'Output must include a Buffer');
    assert(buf.length > 44, 'WAV buffer must be larger than 44-byte header');
    assert.strictEqual(buf.toString('ascii', 0, 4), 'RIFF');
    assert.strictEqual(buf.toString('ascii', 8, 12), 'WAVE');
    assert.strictEqual(buf.toString('ascii', 12, 16), 'fmt ');
    assert.strictEqual(buf.readUInt32LE(24), expectedSampleRate);
    assert.strictEqual(buf.toString('ascii', 36, 40), 'data');

    const expectedSamples = Math.ceil(durationSec * expectedSampleRate);
    const expectedDataBytes = expectedSamples * 2 * 2; // 16-bit stereo
    assert.strictEqual(buf.readUInt32LE(40), expectedDataBytes, 'Data chunk size must match duration & sample rate');

    // Verify non-silent audio (RMS > 0)
    let sumSq = 0;
    const totalInt16 = Math.min(24000, (buf.length - 44) / 2);
    for (let i = 0; i < totalInt16; i++) {
      const sample = buf.readInt16LE(44 + i * 2) / 32768;
      sumSq += sample * sample;
    }
    const rms = Math.sqrt(sumSq / totalInt16);
    assert(rms > 0.001, `Rendered audio must not be silent (RMS=${rms})`);
  }

  // Premium engine
  const premiumDir = new AudioDirector({ profile: 'marble_lab_tension', engine: 'premium' });
  const resPremium = premiumDir.renderWav(sampleEvents, 3.0, premiumPath);
  assert(fs.existsSync(premiumPath), 'Premium WAV file must be written to disk');
  assertValidWav(resPremium.buffer, 48000, 3.0);

  // Synthesizer engine
  const synthDir = new AudioDirector({ profile: 'marble_lab_clean', engine: 'synthesizer' });
  const resSynth = synthDir.renderWav(sampleEvents, 3.0, synthPath);
  assert(fs.existsSync(synthPath), 'Synthesizer WAV file must be written to disk');
  assertValidWav(resSynth.buffer, 44100, 3.0);

  // Cleanup
  fs.rmSync(tmpDir, { recursive: true, force: true });
  console.log('  ✓ PASSED: Both PremiumAudio (48kHz) and AudioSynthesizer (44.1kHz) WAVs generated and verified.\n');
}

console.log('🎉 ALL AUDIO DIRECTOR TESTS PASSED!');
