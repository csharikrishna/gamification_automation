const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { SoundProfiles } = require('../core/audio/sound-profiles');
const { AudioDirector } = require('../core/audio/audio-director');

console.log('🔊 RUNNING AUDIO DIRECTOR & SOUND PROFILES TEST SUITE...\n');

// =========================================================================
// TEST 1: SoundProfiles — 3 Profiles & All SimulationEvent Mappings
// =========================================================================
console.log('▶ TEST 1: SoundProfiles event-to-cue mapping across all 3 profiles');
{
  const profiles = SoundProfiles.listProfiles();
  assert(profiles.includes('marble_lab_arcade'), 'Must include marble_lab_arcade');
  assert(profiles.includes('marble_lab_tension'), 'Must include marble_lab_tension');
  assert(profiles.includes('marble_lab_clean'), 'Must include marble_lab_clean');

  const eventTypes = [
    'bounce', 'tile_impact', 'tile_break', 'barrier_impact', 'barrier_hit',
    'fortress_hit', 'fortress_break', 'multiplication', 'barrier_break',
    'shield_block', 'elimination', 'powerup', 'comeback_trigger', 'gravity_shift',
    'near_miss', 'tension', 'finish', 'intro', 'lead', 'gate', 'tally'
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

  console.log('  ✓ PASSED: All 3 profiles and 16 event types map to valid AudioDirectives.\n');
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

  // A narrative beat may anticipate a climax but must never invent a finish.
  // 5 real events plus intro and tension cues; no synthetic victory sound.
  assert.strictEqual(directives.length, 7, `Expected 7 directives, got ${directives.length}`);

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
  assert(!payoff, 'No payoff cue without an authoritative finish event');
  const withFinish = director.direct(events.concat({ id: 'finish', type: 'finish', time: 9.8, intensity: 1, lane: 'right' }), narrativePlan, editorialTimeline);
  const realPayoff = withFinish.filter(d => d.cue === 'payoff');
  assert.strictEqual(realPayoff.length, 1);
  assert(Math.abs(realPayoff[0].time - 11.6) < 1e-6, 'Victory sound must follow the actual finish at 9.8s');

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
    { id: 's2', type: 'bounce', time: 0.3, lane: 'left', intensity: 0.5, data: { material: 'glass', mass: 1.0 } },
    { id: 's3', type: 'multiplication', time: 0.7, lane: 'right', intensity: 0.8, data: { count: 12 } },
    { id: 's4', type: 'shield_block', time: 1.1, lane: 'left', intensity: 0.75, data: { broken: false } },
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

    let sumSq = 0;
    const totalInt16 = Math.min(24000, (buf.length - 44) / 2);
    for (let i = 0; i < totalInt16; i++) {
      const sample = buf.readInt16LE(44 + i * 2) / 32768;
      sumSq += sample * sample;
    }
    const rms = Math.sqrt(sumSq / totalInt16);
    assert(rms > 0.001, `Rendered audio must not be silent (RMS=${rms})`);
  }

  const premiumDir = new AudioDirector({ profile: 'marble_lab_tension', engine: 'premium' });
  const resPremium = premiumDir.renderWav(sampleEvents, 3.0, premiumPath);
  assert(fs.existsSync(premiumPath), 'Premium WAV file must be written to disk');
  assertValidWav(resPremium.buffer, 48000, 3.0);

  const synthDir = new AudioDirector({ profile: 'marble_lab_clean', engine: 'synthesizer' });
  const resSynth = synthDir.renderWav(sampleEvents, 3.0, synthPath);
  assert(fs.existsSync(synthPath), 'Synthesizer WAV file must be written to disk');
  assertValidWav(resSynth.buffer, 44100, 3.0);

  fs.rmSync(tmpDir, { recursive: true, force: true });
  console.log('  ✓ PASSED: Both PremiumAudio (48kHz) and AudioSynthesizer (44.1kHz) WAVs generated and verified.\n');
}

// =========================================================================
// TEST 4: Mass-Dependent, Material-Responsive, Shield & Stereo Panning
// =========================================================================
console.log('▶ TEST 4: Mass/material variation, shield absorb/break, and stereo panning');
{
  const lightGlass = SoundProfiles.mapEventToDirective({
    type: 'bounce', time: 0.5, x: 140, intensity: 0.6, data: { material: 'glass', mass: 0.5 }
  });
  const heavyStone = SoundProfiles.mapEventToDirective({
    type: 'bounce', time: 0.5, x: 940, intensity: 0.6, data: { material: 'stone', mass: 8.0 }
  });
  const metalTile = SoundProfiles.mapEventToDirective({
    type: 'tile_impact', time: 0.8, x: 540, intensity: 0.7, data: { material: 'metal', mass: 2.0, targetMaterial: 'tile' }
  });
  const ceramicBarrier = SoundProfiles.mapEventToDirective({
    type: 'barrier_impact', time: 1.0, x: 540, intensity: 0.7, data: { material: 'ceramic', mass: 1.5, targetMaterial: 'barrier' }
  });

  assert.strictEqual(lightGlass.material, 'glass');
  assert.strictEqual(heavyStone.material, 'stone');
  assert.strictEqual(metalTile.material, 'metal');
  assert.strictEqual(metalTile.targetMaterial, 'tile');
  assert.strictEqual(ceramicBarrier.material, 'ceramic');
  assert.strictEqual(ceramicBarrier.targetMaterial, 'barrier');

  assert(heavyStone.pitchSemitones < lightGlass.pitchSemitones - 8,
    `Heavy stone (${heavyStone.pitchSemitones}) must pitch significantly lower than light glass (${lightGlass.pitchSemitones})`);
  assert(heavyStone.intensity > lightGlass.intensity,
    'Heavy stone should have higher impact intensity than light glass at same base intensity');
  assert(lightGlass.pan < -0.5, `Left x=140 should pan left, got ${lightGlass.pan}`);
  assert(heavyStone.pan > 0.5, `Right x=940 should pan right, got ${heavyStone.pan}`);

  const shieldAbsorb = SoundProfiles.mapEventToDirective({
    type: 'shield_block', time: 1.2, lane: 'left', intensity: 0.7, data: { broken: false }
  });
  const shieldBreak = SoundProfiles.mapEventToDirective({
    type: 'shield_block', time: 1.5, lane: 'left', intensity: 0.7, data: { broken: true }
  });
  assert.strictEqual(shieldAbsorb.subType, 'absorb');
  assert.strictEqual(shieldBreak.subType, 'break');
  assert(shieldBreak.intensity > shieldAbsorb.intensity, 'Shield break should have higher intensity than shield absorb');
  assert(shieldBreak.duckMusicDb <= shieldAbsorb.duckMusicDb, 'Shield break should duck music at least as deeply as absorb');

  // Verify actual stereo energy separation in rendered WAV (music disabled to isolate panned impact)
  const director = new AudioDirector({ profile: 'marble_lab_clean', engine: 'premium', music: false });
  const leftRes = director.renderWav([
    { type: 'bounce', time: 0.1, x: 80, intensity: 0.9, data: { material: 'metal', mass: 2.0 } }
  ], 0.8, null, { music: false });
  let energyL = 0;
  let energyR = 0;
  for (let o = 44; o + 3 < leftRes.buffer.length; o += 4) {
    const l = leftRes.buffer.readInt16LE(o) / 32768;
    const r = leftRes.buffer.readInt16LE(o + 2) / 32768;
    energyL += l * l;
    energyR += r * r;
  }
  assert(energyL > energyR * 3, `Left-panned metal impact must have >3x L energy vs R (L=${energyL}, R=${energyR})`);

  console.log('  ✓ PASSED: Mass/material variation, shield absorb/break, and stereo panning verified.\n');
}

// =========================================================================
// TEST 5: Density Management & Zero Clipping Under Extreme Swarm Load
// =========================================================================
console.log('▶ TEST 5: Density management & zero-clipping guarantee under 150-marble burst');
{
  const director = new AudioDirector({ profile: 'marble_lab_arcade', engine: 'premium' });
  const swarmEvents = [];
  const materials = ['glass', 'ceramic', 'metal', 'stone'];
  for (let i = 0; i < 150; i++) {
    swarmEvents.push({
      id: `swarm_${i}`,
      type: i % 15 === 0 ? 'barrier_impact' : 'bounce',
      time: 0.2 + (i % 20) * 0.004, // 150 impacts packed into 80ms!
      x: 120 + (i * 47) % 840,
      intensity: 0.85,
      data: { material: materials[i % materials.length], mass: 0.5 + (i % 5) }
    });
  }
  swarmEvents.push({ id: 'brk', type: 'barrier_break', time: 0.25, x: 540, intensity: 1.0 });
  swarmEvents.push({ id: 'fin', type: 'finish', time: 0.6, x: 540, intensity: 1.0 });

  const res = director.renderWav(swarmEvents, 1.8);
  assert(res.peak <= 0.9601, `Rendered peak must never clip (expected <= 0.96, got ${res.peak})`);

  let maxInt16 = 0;
  for (let o = 44; o + 1 < res.buffer.length; o += 2) {
    const s = Math.abs(res.buffer.readInt16LE(o));
    if (s > maxInt16) maxInt16 = s;
  }
  assert(maxInt16 < 32767, `16-bit PCM must have zero clipped samples (maxAbs=${maxInt16})`);

  console.log(`  ✓ PASSED: 150-impact burst rendered cleanly with zero clipping (peak=${res.peak.toFixed(4)}, maxInt16=${maxInt16}).\n`);
}

// =========================================================================
// TEST 6: Exact Frame-to-Event Synchronization Across Speed Ramps
// =========================================================================
console.log('▶ TEST 6: Frame-to-event sync across normal (1.0x), accelerated (2.0x), and slow-mo (0.4x)');
{
  const director = new AudioDirector({ profile: 'marble_lab_arcade', fps: 60 });
  const timeline = {
    conceptId: 'sync_test',
    seed: 99,
    totalSimSeconds: 8,
    segments: [
      { simStart: 0, simEnd: 2, playbackRate: 1.0, beatType: 'stop_scroll' },  // video: 0..2
      { simStart: 2, simEnd: 6, playbackRate: 2.0, beatType: 'escalation' },   // video: 2..4
      { simStart: 6, simEnd: 8, playbackRate: 0.4, beatType: 'payoff_loop' }   // video: 4..9
    ]
  };

  const mapper = director.buildTimeMapper(timeline);
  for (const simT of [0, 0.5, 2.0, 3.5, 6.0, 7.0, 8.0]) {
    const vidT = mapper.simTimeToVideoTime(simT);
    const roundTrip = mapper.videoTimeToSimTime(vidT);
    assert(Math.abs(roundTrip - simT) < 1e-6, `Round-trip failed at simT=${simT}: got ${roundTrip}`);
  }

  const events = [
    { id: 'n1', type: 'bounce', time: 1.0, x: 300, intensity: 0.6 },
    { id: 'a1', type: 'gate', time: 4.0, x: 540, intensity: 0.8, data: { activated: true } },
    { id: 's1', type: 'barrier_break', time: 7.0, x: 780, intensity: 0.95 }
  ];

  const syncReport = director.verifySync(events, timeline, 60);
  assert.strictEqual(syncReport.synchronized, true, 'All events must be frame-synchronized');
  assert.strictEqual(syncReport.monotonic, true, 'Directives must be monotonic');
  assert.strictEqual(syncReport.maxFrameError, 0, 'Frame error must be 0');

  const directives = director.direct(events, null, timeline, { fps: 60 });
  assert.strictEqual(directives[0].playbackRate, 1.0);
  assert.strictEqual(directives[0].videoFrame, 60);  // 1.0s * 60fps
  assert.strictEqual(directives[1].playbackRate, 2.0);
  assert.strictEqual(directives[1].videoFrame, 180); // 3.0s * 60fps
  assert.strictEqual(directives[2].playbackRate, 0.4);
  assert.strictEqual(directives[2].videoFrame, 390); // 6.5s * 60fps

  // Render WAV with music off and verify audio onset at slow-mo barrier_break (t=6.5s)
  const wavRes = director.renderWav(events, 8.0, null, { editorialTimeline: timeline, music: false });
  const sr = wavRes.sampleRate;
  const beforeIdx = Math.floor(6.45 * sr);
  const afterIdx = Math.floor(6.51 * sr);
  const beforeSample = Math.abs(wavRes.buffer.readInt16LE(44 + beforeIdx * 4));
  let peakAfter = 0;
  for (let s = afterIdx; s < Math.floor(6.6 * sr); s++) {
    const val = Math.abs(wavRes.buffer.readInt16LE(44 + s * 4));
    if (val > peakAfter) peakAfter = val;
  }
  assert(peakAfter > beforeSample * 5 && peakAfter > 1000,
    `Slow-mo barrier_break onset at 6.5s must align with audio energy (before=${beforeSample}, peakAfter=${peakAfter})`);

  console.log('  ✓ PASSED: Exact frame-to-event sync verified across 1.0x, 2.0x, and 0.4x playback.\n');
}

// =========================================================================
// TEST 7: Gravity Shift, Fortress/Tile Destruction & Heavy-Marble Thud Cues
// =========================================================================
console.log('▶ TEST 7: Gravity shift, fortress/tile destruction, and heavy-marble thud cues');
{
  const profiles = SoundProfiles.listProfiles();
  for (const p of profiles) {
    const gravShift = SoundProfiles.mapEventToDirective({
      type: 'gravity_shift', time: 1.0, lane: 'center', intensity: 0.85, data: { gx: 120, gy: 780 }
    }, p);
    const gravInvert = SoundProfiles.mapEventToDirective({
      type: 'gravity_shift', time: 2.0, lane: 'right', intensity: 0.9, data: { gx: -80, gy: -500 }
    }, p);
    assert.strictEqual(gravShift.cue, 'gravity', `${p}: gravity_shift must map to gravity cue`);
    assert.strictEqual(gravShift.subType, 'shift');
    assert.strictEqual(gravInvert.cue, 'gravity', `${p}: inverted gravity_shift must map to gravity cue`);
    assert.strictEqual(gravInvert.subType, 'invert');
  }

  const fortressHit = SoundProfiles.mapEventToDirective({
    type: 'barrier_hit', time: 1.2, lane: 'right', intensity: 0.8, data: { barrierId: 'fortress_block_3', mass: 8.0, material: 'stone' }
  });
  const fortressBreak = SoundProfiles.mapEventToDirective({
    type: 'fortress_break', time: 1.5, lane: 'right', intensity: 0.95, data: { mass: 8.0, material: 'stone' }
  });
  const tileBreak = SoundProfiles.mapEventToDirective({
    type: 'tile_break', time: 1.8, lane: 'left', intensity: 0.85, data: { material: 'ceramic' }
  });

  assert.strictEqual(fortressHit.targetMaterial, 'fortress');
  assert.strictEqual(fortressBreak.cue, 'barrier_break');
  assert.strictEqual(fortressBreak.targetMaterial, 'fortress');
  assert.strictEqual(tileBreak.cue, 'barrier_break');
  assert.strictEqual(tileBreak.targetMaterial, 'tile');

  const director = new AudioDirector({ profile: 'marble_lab_arcade', engine: 'premium', music: false });
  const cueRes = director.renderWav([
    { id: 'g1', type: 'gravity_shift', time: 0.1, x: 540, intensity: 0.85, data: { gx: 100, gy: -600 } },
    { id: 'f1', type: 'fortress_hit', time: 0.9, x: 760, intensity: 0.85, data: { mass: 8.0, material: 'stone' } },
    { id: 'f2', type: 'fortress_break', time: 1.4, x: 760, intensity: 0.96, data: { mass: 8.0, material: 'stone' } },
    { id: 't1', type: 'tile_break', time: 2.2, x: 280, intensity: 0.88, data: { material: 'ceramic' } }
  ], 3.0, null, { music: false });

  const stats = AudioDirector.analyzeLoudness(cueRes.buffer);
  assert(stats.peak > 0.05 && stats.peak <= 0.96, `Gravity/fortress/tile cues must render cleanly (peak=${stats.peak})`);

  // Verify heavy stone fortress impact carries stronger sub-250Hz energy than light glass peg bounce
  function lowBandEnergy(buf) {
    const sr = buf.readUInt32LE(24);
    const alpha = (2 * Math.PI * 250) / (sr + 2 * Math.PI * 250);
    let lp = 0;
    let energy = 0;
    for (let o = 44; o + 3 < buf.length; o += 4) {
      const mono = ((buf.readInt16LE(o) + buf.readInt16LE(o + 2)) * 0.5) / 32768;
      lp += alpha * (mono - lp);
      energy += lp * lp;
    }
    return energy;
  }

  const lightRes = director.renderWav([
    { type: 'bounce', time: 0.1, x: 540, intensity: 0.7, data: { material: 'glass', mass: 0.5, targetMaterial: 'peg' } }
  ], 0.7, null, { music: false });
  const heavyRes = director.renderWav([
    { type: 'fortress_hit', time: 0.1, x: 540, intensity: 0.7, data: { material: 'stone', mass: 8.0, targetMaterial: 'fortress' } }
  ], 0.7, null, { music: false });

  const lightLow = lowBandEnergy(lightRes.buffer);
  const heavyLow = lowBandEnergy(heavyRes.buffer);
  assert(heavyLow > lightLow * 4, `Heavy stone fortress thud must have >4x low-band energy vs light glass peg (heavy=${heavyLow.toFixed(4)}, light=${lightLow.toFixed(4)})`);

  console.log('  ✓ PASSED: Gravity, fortress/tile destruction, and heavy-marble thud cues verified.\n');
}

// =========================================================================
// TEST 8: Restrained Mastering — LUFS (~ -13 LUFS), Peak, Dynamic Range & Stereo Balance
// =========================================================================
console.log('▶ TEST 8: Restrained mastering (~ -13 LUFS, zero clipping, dynamic range, stereo balance)');
{
  const director = new AudioDirector({ profile: 'marble_lab_arcade', engine: 'premium', music: true });
  const matchEvents = [
    { id: 'm1', type: 'intro', time: 0.0, x: 540, intensity: 0.95 },
    { id: 'm2', type: 'bounce', time: 0.6, x: 260, intensity: 0.55, data: { material: 'glass', mass: 1.0 } },
    { id: 'm3', type: 'bounce', time: 1.0, x: 820, intensity: 0.6, data: { material: 'stone', mass: 6.0 } },
    { id: 'm4', type: 'multiplication', time: 1.6, x: 300, intensity: 0.82, data: { count: 8 } },
    { id: 'm5', type: 'gravity_shift', time: 2.3, x: 540, intensity: 0.85, data: { gx: 0, gy: -780 } },
    { id: 'm6', type: 'barrier_hit', time: 3.0, x: 760, intensity: 0.78, data: { barrierId: 'fortress_2', mass: 6.0, material: 'stone' } },
    { id: 'm7', type: 'shield_block', time: 3.6, x: 320, intensity: 0.8, data: { broken: false } },
    { id: 'm8', type: 'tension', time: 4.2, x: 540, intensity: 0.9 },
    { id: 'm9', type: 'fortress_break', time: 5.0, x: 760, intensity: 0.96, data: { mass: 6.0, material: 'stone' } },
    { id: 'm10', type: 'comeback_trigger', time: 5.5, x: 300, intensity: 0.92 },
    { id: 'm11', type: 'elimination', time: 6.1, x: 780, intensity: 0.88 },
    { id: 'm12', type: 'finish', time: 6.6, x: 540, intensity: 1.0 }
  ];

  const res = director.renderWav(matchEvents, 8.0);
  const m = res.mastering;
  assert(m && Number.isFinite(m.integratedLufs), 'Mastering report must include finite integratedLufs');
  assert(m.integratedLufs >= -15.5 && m.integratedLufs <= -10.5,
    `Integrated loudness must target ~ -13 LUFS (got ${m.integratedLufs} LUFS)`);
  assert(res.peak <= 0.92 && m.peakDb <= -0.7,
    `True-peak ceiling must be restrained (peak=${res.peak}, peakDb=${m.peakDb} dBFS)`);
  assert(m.dynamicRangeDb >= 4.0,
    `Mix must preserve dynamic range >= 4.0 dB (got ${m.dynamicRangeDb} dB)`);
  assert(Math.abs(m.stereoBalanceDb) <= 1.5,
    `Stereo balance must stay centered within +-1.5 dB (got ${m.stereoBalanceDb} dB)`);

  // Verify zero clipped 16-bit samples in rendered WAV buffer
  let maxInt16 = 0;
  for (let o = 44; o + 1 < res.buffer.length; o += 2) {
    const s = Math.abs(res.buffer.readInt16LE(o));
    if (s > maxInt16) maxInt16 = s;
  }
  assert(maxInt16 < 32767, `16-bit PCM must have zero clipped samples (maxInt16=${maxInt16})`);

  console.log(`  ✓ PASSED: Mastering verified (LUFS=${m.integratedLufs}, peak=${m.peakDb}dBFS, DR=${m.dynamicRangeDb}dB, L/R=${m.stereoBalanceDb}dB).\n`);
}

console.log('🎉 ALL AUDIO DIRECTOR TESTS PASSED!');
