// Sound Profiles for Marble Lab & AudioDirector
// Maps rich SimulationEvent types to AudioDirective parameters across configurable profiles.
// UMD-compatible for both Node.js and browser Studio (index.html).

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = { SoundProfiles: api };
  } else {
    root.SoundProfiles = api;
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const VALID_CUES = new Set([
    'click',
    'rise_tone',
    'barrier_break',
    'powerup',
    'shield',
    'elimination',
    'tension_riser',
    'payoff',
    'intro_hit'
  ]);

  const VALID_LANES = new Set(['left', 'right', 'center']);

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  // Profile definitions: each maps SimulationEvent.type -> AudioDirective template
  const PROFILES = {
    marble_lab_arcade: {
      name: 'marble_lab_arcade',
      description: 'Punchy, energetic arcade soundscape with bright rewards and snappy impacts.',
      defaultPitchOffset: 0,
      musicEnabled: true,
      events: {
        bounce:           { cue: 'click',         baseIntensity: 0.45, pitchSemitones: 2,  duckMusicDb: 0 },
        tally:            { cue: 'click',         baseIntensity: 0.50, pitchSemitones: 5,  duckMusicDb: -1 },
        multiplication:   { cue: 'rise_tone',     baseIntensity: 0.78, pitchSemitones: 4,  duckMusicDb: -3 },
        gate:             { cue: 'barrier_break', baseIntensity: 0.90, pitchSemitones: 0,  duckMusicDb: -6 },
        barrier_break:    { cue: 'barrier_break', baseIntensity: 0.92, pitchSemitones: 2,  duckMusicDb: -6 },
        shield_block:     { cue: 'shield',        baseIntensity: 0.75, pitchSemitones: 3,  duckMusicDb: -4 },
        elimination:      { cue: 'elimination',   baseIntensity: 0.85, pitchSemitones: -2, duckMusicDb: -6 },
        comeback_trigger: { cue: 'powerup',       baseIntensity: 0.92, pitchSemitones: 5,  duckMusicDb: -6 },
        gravity_shift:    { cue: 'powerup',       baseIntensity: 0.80, pitchSemitones: -4, duckMusicDb: -5 },
        near_miss:        { cue: 'tension_riser', baseIntensity: 0.70, pitchSemitones: 2,  duckMusicDb: -4 },
        tension:          { cue: 'tension_riser', baseIntensity: 0.88, pitchSemitones: 0,  duckMusicDb: -5 },
        finish:           { cue: 'payoff',        baseIntensity: 1.00, pitchSemitones: 0,  duckMusicDb: -8 },
        intro:            { cue: 'intro_hit',     baseIntensity: 0.95, pitchSemitones: 0,  duckMusicDb: -7 },
        lead:             { cue: 'rise_tone',     baseIntensity: 0.75, pitchSemitones: 7,  duckMusicDb: -3 }
      }
    },

    marble_lab_tension: {
      name: 'marble_lab_tension',
      description: 'Darker, suspense-driven profile with deeper impacts and heavier music ducking.',
      defaultPitchOffset: -2,
      musicEnabled: true,
      events: {
        bounce:           { cue: 'click',         baseIntensity: 0.40, pitchSemitones: -2, duckMusicDb: 0 },
        tally:            { cue: 'click',         baseIntensity: 0.45, pitchSemitones: 0,  duckMusicDb: -1 },
        multiplication:   { cue: 'rise_tone',     baseIntensity: 0.72, pitchSemitones: -1, duckMusicDb: -4 },
        gate:             { cue: 'barrier_break', baseIntensity: 0.92, pitchSemitones: -3, duckMusicDb: -7 },
        barrier_break:    { cue: 'barrier_break', baseIntensity: 0.95, pitchSemitones: -2, duckMusicDb: -7 },
        shield_block:     { cue: 'shield',        baseIntensity: 0.78, pitchSemitones: -2, duckMusicDb: -5 },
        elimination:      { cue: 'elimination',   baseIntensity: 0.92, pitchSemitones: -5, duckMusicDb: -8 },
        comeback_trigger: { cue: 'powerup',       baseIntensity: 0.90, pitchSemitones: 2,  duckMusicDb: -7 },
        gravity_shift:    { cue: 'powerup',       baseIntensity: 0.86, pitchSemitones: -6, duckMusicDb: -6 },
        near_miss:        { cue: 'tension_riser', baseIntensity: 0.82, pitchSemitones: -1, duckMusicDb: -6 },
        tension:          { cue: 'tension_riser', baseIntensity: 0.95, pitchSemitones: -2, duckMusicDb: -7 },
        finish:           { cue: 'payoff',        baseIntensity: 1.00, pitchSemitones: -2, duckMusicDb: -9 },
        intro:            { cue: 'intro_hit',     baseIntensity: 0.96, pitchSemitones: -2, duckMusicDb: -8 },
        lead:             { cue: 'rise_tone',     baseIntensity: 0.78, pitchSemitones: 3,  duckMusicDb: -4 }
      }
    },

    marble_lab_clean: {
      name: 'marble_lab_clean',
      description: 'Minimal, studio-clean profile with gentle ducking and balanced dynamics.',
      defaultPitchOffset: 0,
      musicEnabled: false,
      events: {
        bounce:           { cue: 'click',         baseIntensity: 0.35, pitchSemitones: 0,  duckMusicDb: 0 },
        tally:            { cue: 'click',         baseIntensity: 0.40, pitchSemitones: 2,  duckMusicDb: 0 },
        multiplication:   { cue: 'rise_tone',     baseIntensity: 0.65, pitchSemitones: 2,  duckMusicDb: -2 },
        gate:             { cue: 'barrier_break', baseIntensity: 0.80, pitchSemitones: 0,  duckMusicDb: -4 },
        barrier_break:    { cue: 'barrier_break', baseIntensity: 0.82, pitchSemitones: 0,  duckMusicDb: -4 },
        shield_block:     { cue: 'shield',        baseIntensity: 0.68, pitchSemitones: 0,  duckMusicDb: -3 },
        elimination:      { cue: 'elimination',   baseIntensity: 0.76, pitchSemitones: -1, duckMusicDb: -4 },
        comeback_trigger: { cue: 'powerup',       baseIntensity: 0.82, pitchSemitones: 3,  duckMusicDb: -4 },
        gravity_shift:    { cue: 'powerup',       baseIntensity: 0.72, pitchSemitones: -2, duckMusicDb: -3 },
        near_miss:        { cue: 'tension_riser', baseIntensity: 0.60, pitchSemitones: 0,  duckMusicDb: -2 },
        tension:          { cue: 'tension_riser', baseIntensity: 0.75, pitchSemitones: 0,  duckMusicDb: -3 },
        finish:           { cue: 'payoff',        baseIntensity: 0.92, pitchSemitones: 0,  duckMusicDb: -5 },
        intro:            { cue: 'intro_hit',     baseIntensity: 0.85, pitchSemitones: 0,  duckMusicDb: -4 },
        lead:             { cue: 'rise_tone',     baseIntensity: 0.65, pitchSemitones: 5,  duckMusicDb: -2 }
      }
    }
  };

  function getProfile(name = 'marble_lab_arcade') {
    if (name && typeof name === 'object' && name.events) {
      return name;
    }
    return PROFILES[name] || PROFILES.marble_lab_arcade;
  }

  function listProfiles() {
    return Object.keys(PROFILES);
  }

  function resolveLane(event) {
    if (event && VALID_LANES.has(event.lane)) return event.lane;
    if (event && typeof event.x === 'number') {
      if (event.x < 420) return 'left';
      if (event.x > 660) return 'right';
    }
    return 'center';
  }

  function mapEventToDirective(event, profileOrName = 'marble_lab_arcade', overrides = {}) {
    const profile = getProfile(profileOrName);
    const evType = (event && event.type) ? String(event.type) : 'bounce';
    const mapping = profile.events[evType] || profile.events.bounce;

    const rawIntensity = (event && typeof event.intensity === 'number')
      ? (0.4 * mapping.baseIntensity + 0.6 * event.intensity)
      : mapping.baseIntensity;

    const intensity = clamp(
      typeof overrides.intensity === 'number' ? overrides.intensity : rawIntensity,
      0.0,
      1.0
    );

    // Subtle deterministic pitch modulation from event data (e.g. combo/count/tier)
    let pitchMod = 0;
    if (event && event.data) {
      if (typeof event.data.tier === 'number') pitchMod += clamp(event.data.tier, 0, 8) * 0.5;
      if (typeof event.data.combo === 'number') pitchMod += clamp(event.data.combo, 0, 12) * 0.5;
    }

    const cue = VALID_CUES.has(overrides.cue) ? overrides.cue : mapping.cue;
    const lane = VALID_LANES.has(overrides.lane) ? overrides.lane : resolveLane(event);
    const time = typeof overrides.time === 'number'
      ? overrides.time
      : (event && typeof event.time === 'number' ? event.time : 0);

    return {
      time: Math.max(0, Number(time.toFixed(6))),
      cue,
      lane,
      intensity: Number(intensity.toFixed(4)),
      pitchSemitones: Number(((overrides.pitchSemitones ?? mapping.pitchSemitones) + pitchMod).toFixed(2)),
      duckMusicDb: typeof overrides.duckMusicDb === 'number' ? overrides.duckMusicDb : mapping.duckMusicDb
    };
  }

  return {
    PROFILES,
    VALID_CUES: Array.from(VALID_CUES),
    getProfile,
    listProfiles,
    mapEventToDirective
  };
}));
