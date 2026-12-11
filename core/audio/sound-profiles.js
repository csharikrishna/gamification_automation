// Sound Profiles for Marble Lab & AudioDirector
// Maps rich SimulationEvent types to AudioDirective parameters across configurable profiles,
// with mass-dependent pitch/decay scaling, material-responsive acoustics (glass/ceramic/metal/stone),
// stereo panning from X position or lane, and sub-type differentiation (shield absorb/break, gate activate/break).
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
    'gravity',
    'shield',
    'elimination',
    'tension_riser',
    'payoff',
    'intro_hit'
  ]);

  const VALID_LANES = new Set(['left', 'right', 'center']);

  const VALID_MATERIALS = ['glass', 'ceramic', 'metal', 'stone'];

  const MATERIAL_ALIASES = {
    glass: 'glass',
    marble: 'glass',
    crystal: 'glass',
    acrylic: 'glass',
    ceramic: 'ceramic',
    porcelain: 'ceramic',
    clay: 'ceramic',
    metal: 'metal',
    steel: 'metal',
    iron: 'metal',
    chrome: 'metal',
    brass: 'metal',
    stone: 'stone',
    rock: 'stone',
    matte: 'stone',
    concrete: 'stone',
    granite: 'stone'
  };

  // Physically inspired modal parameters per marble material
  // modes: [freqRatio, decaySec, relativeGain]
  const MATERIAL_PROFILES = {
    glass: {
      name: 'glass',
      baseHzRange: [2400, 3400],
      pitchOffsetSemitones: 3,
      modes: [[1.0, 0.065, 1.0], [2.32, 0.040, 0.62], [3.85, 0.024, 0.34], [5.40, 0.014, 0.16]],
      clickMix: 0.42,
      gain: 0.28,
      reverbSend: 0.32,
      refSpeed: 550
    },
    ceramic: {
      name: 'ceramic',
      baseHzRange: [1550, 2250],
      pitchOffsetSemitones: 1,
      modes: [[1.0, 0.052, 1.0], [1.92, 0.030, 0.52], [3.18, 0.018, 0.28], [4.70, 0.010, 0.12]],
      clickMix: 0.50,
      gain: 0.30,
      reverbSend: 0.24,
      refSpeed: 600
    },
    metal: {
      name: 'metal',
      baseHzRange: [1950, 2900],
      pitchOffsetSemitones: 2,
      modes: [[1.0, 0.125, 1.0], [2.76, 0.072, 0.60], [5.40, 0.036, 0.32], [8.90, 0.018, 0.16]],
      clickMix: 0.28,
      gain: 0.31,
      reverbSend: 0.38,
      refSpeed: 650
    },
    stone: {
      name: 'stone',
      baseHzRange: [480, 820],
      pitchOffsetSemitones: -4,
      modes: [[1.0, 0.042, 1.0], [1.58, 0.025, 0.48], [2.41, 0.015, 0.22], [0.50, 0.070, 0.42]],
      clickMix: 0.58,
      gain: 0.34,
      reverbSend: 0.16,
      refSpeed: 520
    }
  };

  // Target surface modifiers (peg, tile, barrier, fortress, wall, ball, floor, gate)
  const TARGET_MATERIALS = {
    peg:      { freqMul: 1.05, subGain: 0.00, decayMul: 1.00, clickMul: 1.00, reverbSend: 0.30 },
    tile:     { freqMul: 0.68, subGain: 0.40, decayMul: 1.15, clickMul: 1.15, reverbSend: 0.22 },
    barrier:  { freqMul: 0.55, subGain: 0.55, decayMul: 1.30, clickMul: 1.25, reverbSend: 0.34 },
    fortress: { freqMul: 0.50, subGain: 0.65, decayMul: 1.40, clickMul: 1.20, reverbSend: 0.36 },
    wall:     { freqMul: 1.20, subGain: 0.05, decayMul: 0.72, clickMul: 0.90, reverbSend: 0.18 },
    ball:     { freqMul: 1.15, subGain: 0.00, decayMul: 0.65, clickMul: 1.20, reverbSend: 0.20 },
    floor:    { freqMul: 0.48, subGain: 0.50, decayMul: 1.10, clickMul: 1.30, reverbSend: 0.15 },
    gate:     { freqMul: 0.85, subGain: 0.35, decayMul: 1.20, clickMul: 1.00, reverbSend: 0.40 }
  };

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
        tile_impact:      { cue: 'click',         baseIntensity: 0.62, pitchSemitones: -1, duckMusicDb: -1.5 },
        tile_break:       { cue: 'barrier_break', baseIntensity: 0.88, pitchSemitones: 1,  duckMusicDb: -5 },
        tile_destroy:     { cue: 'barrier_break', baseIntensity: 0.88, pitchSemitones: 1,  duckMusicDb: -5 },
        barrier_impact:   { cue: 'click',         baseIntensity: 0.72, pitchSemitones: -3, duckMusicDb: -2.5 },
        barrier_hit:      { cue: 'click',         baseIntensity: 0.72, pitchSemitones: -3, duckMusicDb: -2.5 },
        fortress_hit:     { cue: 'click',         baseIntensity: 0.78, pitchSemitones: -4, duckMusicDb: -3 },
        fortress_break:   { cue: 'barrier_break', baseIntensity: 0.96, pitchSemitones: -2, duckMusicDb: -7 },
        tally:            { cue: 'click',         baseIntensity: 0.50, pitchSemitones: 5,  duckMusicDb: -1 },
        multiplication:   { cue: 'rise_tone',     baseIntensity: 0.78, pitchSemitones: 4,  duckMusicDb: -3 },
        gate:             { cue: 'barrier_break', baseIntensity: 0.90, pitchSemitones: 0,  duckMusicDb: -6 },
        barrier_break:    { cue: 'barrier_break', baseIntensity: 0.94, pitchSemitones: 2,  duckMusicDb: -6 },
        shield_block:     { cue: 'shield',        baseIntensity: 0.76, pitchSemitones: 3,  duckMusicDb: -4 },
        elimination:      { cue: 'elimination',   baseIntensity: 0.86, pitchSemitones: -2, duckMusicDb: -6 },
        powerup:          { cue: 'powerup',       baseIntensity: 0.88, pitchSemitones: 4,  duckMusicDb: -5 },
        comeback_trigger: { cue: 'powerup',       baseIntensity: 0.92, pitchSemitones: 5,  duckMusicDb: -6 },
        gravity_shift:    { cue: 'gravity',       baseIntensity: 0.82, pitchSemitones: -3, duckMusicDb: -5 },
        near_miss:        { cue: 'tension_riser', baseIntensity: 0.70, pitchSemitones: 2,  duckMusicDb: -4 },
        tension:          { cue: 'tension_riser', baseIntensity: 0.88, pitchSemitones: 0,  duckMusicDb: -5 },
        finish:           { cue: 'payoff',        baseIntensity: 1.00, pitchSemitones: 0,  duckMusicDb: -8 },
        intro:            { cue: 'intro_hit',     baseIntensity: 0.95, pitchSemitones: 0,  duckMusicDb: -7 },
        lead:             { cue: 'rise_tone',     baseIntensity: 0.75, pitchSemitones: 7,  duckMusicDb: -3 },
        course_stage:     { cue: 'rise_tone',     baseIntensity: 0.84, pitchSemitones: 5,  duckMusicDb: -4 }
      }
    },

    marble_lab_tension: {
      name: 'marble_lab_tension',
      description: 'Darker, suspense-driven profile with deeper impacts and heavier music ducking.',
      defaultPitchOffset: -2,
      musicEnabled: true,
      events: {
        bounce:           { cue: 'click',         baseIntensity: 0.40, pitchSemitones: -2, duckMusicDb: 0 },
        tile_impact:      { cue: 'click',         baseIntensity: 0.58, pitchSemitones: -4, duckMusicDb: -2 },
        tile_break:       { cue: 'barrier_break', baseIntensity: 0.90, pitchSemitones: -2, duckMusicDb: -6 },
        tile_destroy:     { cue: 'barrier_break', baseIntensity: 0.90, pitchSemitones: -2, duckMusicDb: -6 },
        barrier_impact:   { cue: 'click',         baseIntensity: 0.70, pitchSemitones: -5, duckMusicDb: -3 },
        barrier_hit:      { cue: 'click',         baseIntensity: 0.70, pitchSemitones: -5, duckMusicDb: -3 },
        fortress_hit:     { cue: 'click',         baseIntensity: 0.76, pitchSemitones: -6, duckMusicDb: -4 },
        fortress_break:   { cue: 'barrier_break', baseIntensity: 0.98, pitchSemitones: -4, duckMusicDb: -8 },
        tally:            { cue: 'click',         baseIntensity: 0.45, pitchSemitones: 0,  duckMusicDb: -1 },
        multiplication:   { cue: 'rise_tone',     baseIntensity: 0.72, pitchSemitones: -1, duckMusicDb: -4 },
        gate:             { cue: 'barrier_break', baseIntensity: 0.92, pitchSemitones: -3, duckMusicDb: -7 },
        barrier_break:    { cue: 'barrier_break', baseIntensity: 0.96, pitchSemitones: -2, duckMusicDb: -7 },
        shield_block:     { cue: 'shield',        baseIntensity: 0.78, pitchSemitones: -2, duckMusicDb: -5 },
        elimination:      { cue: 'elimination',   baseIntensity: 0.92, pitchSemitones: -5, duckMusicDb: -8 },
        powerup:          { cue: 'powerup',       baseIntensity: 0.86, pitchSemitones: 1,  duckMusicDb: -6 },
        comeback_trigger: { cue: 'powerup',       baseIntensity: 0.90, pitchSemitones: 2,  duckMusicDb: -7 },
        gravity_shift:    { cue: 'gravity',       baseIntensity: 0.88, pitchSemitones: -5, duckMusicDb: -6 },
        near_miss:        { cue: 'tension_riser', baseIntensity: 0.82, pitchSemitones: -1, duckMusicDb: -6 },
        tension:          { cue: 'tension_riser', baseIntensity: 0.95, pitchSemitones: -2, duckMusicDb: -7 },
        finish:           { cue: 'payoff',        baseIntensity: 1.00, pitchSemitones: -2, duckMusicDb: -9 },
        intro:            { cue: 'intro_hit',     baseIntensity: 0.96, pitchSemitones: -2, duckMusicDb: -8 },
        lead:             { cue: 'rise_tone',     baseIntensity: 0.78, pitchSemitones: 3,  duckMusicDb: -4 },
        course_stage:     { cue: 'rise_tone',     baseIntensity: 0.86, pitchSemitones: 2,  duckMusicDb: -5 }
      }
    },

    marble_lab_clean: {
      name: 'marble_lab_clean',
      description: 'Minimal, studio-clean profile with gentle ducking and balanced dynamics.',
      defaultPitchOffset: 0,
      musicEnabled: false,
      events: {
        bounce:           { cue: 'click',         baseIntensity: 0.35, pitchSemitones: 0,  duckMusicDb: 0 },
        tile_impact:      { cue: 'click',         baseIntensity: 0.50, pitchSemitones: -2, duckMusicDb: -1 },
        tile_break:       { cue: 'barrier_break', baseIntensity: 0.78, pitchSemitones: 0,  duckMusicDb: -4 },
        tile_destroy:     { cue: 'barrier_break', baseIntensity: 0.78, pitchSemitones: 0,  duckMusicDb: -4 },
        barrier_impact:   { cue: 'click',         baseIntensity: 0.60, pitchSemitones: -3, duckMusicDb: -2 },
        barrier_hit:      { cue: 'click',         baseIntensity: 0.60, pitchSemitones: -3, duckMusicDb: -2 },
        fortress_hit:     { cue: 'click',         baseIntensity: 0.68, pitchSemitones: -4, duckMusicDb: -2.5 },
        fortress_break:   { cue: 'barrier_break', baseIntensity: 0.86, pitchSemitones: -2, duckMusicDb: -5 },
        tally:            { cue: 'click',         baseIntensity: 0.40, pitchSemitones: 2,  duckMusicDb: 0 },
        multiplication:   { cue: 'rise_tone',     baseIntensity: 0.65, pitchSemitones: 2,  duckMusicDb: -2 },
        gate:             { cue: 'barrier_break', baseIntensity: 0.80, pitchSemitones: 0,  duckMusicDb: -4 },
        barrier_break:    { cue: 'barrier_break', baseIntensity: 0.82, pitchSemitones: 0,  duckMusicDb: -4 },
        shield_block:     { cue: 'shield',        baseIntensity: 0.68, pitchSemitones: 0,  duckMusicDb: -3 },
        elimination:      { cue: 'elimination',   baseIntensity: 0.76, pitchSemitones: -1, duckMusicDb: -4 },
        powerup:          { cue: 'powerup',       baseIntensity: 0.78, pitchSemitones: 2,  duckMusicDb: -4 },
        comeback_trigger: { cue: 'powerup',       baseIntensity: 0.82, pitchSemitones: 3,  duckMusicDb: -4 },
        gravity_shift:    { cue: 'gravity',       baseIntensity: 0.74, pitchSemitones: -2, duckMusicDb: -3 },
        near_miss:        { cue: 'tension_riser', baseIntensity: 0.60, pitchSemitones: 0,  duckMusicDb: -2 },
        tension:          { cue: 'tension_riser', baseIntensity: 0.75, pitchSemitones: 0,  duckMusicDb: -3 },
        finish:           { cue: 'payoff',        baseIntensity: 0.92, pitchSemitones: 0,  duckMusicDb: -5 },
        intro:            { cue: 'intro_hit',     baseIntensity: 0.85, pitchSemitones: 0,  duckMusicDb: -4 },
        lead:             { cue: 'rise_tone',     baseIntensity: 0.65, pitchSemitones: 5,  duckMusicDb: -2 },
        course_stage:     { cue: 'rise_tone',     baseIntensity: 0.74, pitchSemitones: 4,  duckMusicDb: -3 }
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

  function resolvePan(event, lane) {
    if (event && typeof event.x === 'number' && Number.isFinite(event.x)) {
      return Number(clamp(((event.x - 540) / 540) * 0.85, -0.85, 0.85).toFixed(4));
    }
    if (lane === 'left') return -0.45;
    if (lane === 'right') return 0.45;
    return 0;
  }

  function resolveMaterial(event) {
    const raw = (event && (
      (event.data && (event.data.material || event.data.marbleMaterial)) ||
      event.material
    ));
    if (typeof raw === 'string') {
      const normalized = MATERIAL_ALIASES[raw.trim().toLowerCase()];
      if (normalized) return normalized;
    }
    return 'glass';
  }

  function resolveTargetMaterial(event, evType) {
    const data = (event && event.data) || {};
    const raw = (data.targetMaterial || data.mat || data.surface || (event && event.mat));
    if (typeof raw === 'string') {
      const key = raw.trim().toLowerCase();
      if (TARGET_MATERIALS[key]) return key;
      if (key === 'brick' || key === 'block') return 'tile';
    }
    if (evType === 'fortress_hit' || evType === 'fortress_break') return 'fortress';
    if (evType === 'barrier_break' || evType === 'barrier_impact' || evType === 'barrier_hit') {
      if (data.fortress || (typeof data.barrierId === 'string' && data.barrierId.includes('fortress'))) {
        return 'fortress';
      }
      return 'barrier';
    }
    if (evType === 'tile_impact' || evType === 'tile_break' || evType === 'tile_destroy') return 'tile';
    if (evType === 'gate') return 'gate';
    return 'peg';
  }

  function resolveMass(event) {
    const raw = (event && (
      (event.data && typeof event.data.mass === 'number' ? event.data.mass : undefined) ??
      (typeof event.mass === 'number' ? event.mass : undefined)
    ));
    if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
      return clamp(raw, 0.25, 16.0);
    }
    return 1.0;
  }

  function resolveSubType(event, evType) {
    const data = (event && event.data) || {};
    if (evType === 'shield_block') {
      if (data.broken || data.shieldBroken || data.action === 'break' || data.absorbed === false) {
        return 'break';
      }
      return 'absorb';
    }
    if (evType === 'gate') {
      return (data.broken || data.destroyed) ? 'break' : 'activate';
    }
    if (evType === 'barrier_break' || evType === 'tile_break' || evType === 'tile_destroy' || evType === 'fortress_break') {
      return 'break';
    }
    if (evType === 'gravity_shift') {
      if (data.subType) return data.subType;
      return (typeof data.gy === 'number' && data.gy < 0) ? 'invert' : 'shift';
    }
    return data.subType || null;
  }

  function mapEventToDirective(event, profileOrName = 'marble_lab_arcade', overrides = {}) {
    const profile = getProfile(profileOrName);
    const evType = (event && event.type) ? String(event.type) : 'bounce';
    const mapping = profile.events[evType] || (evType === 'course_stage' ? profile.events.comeback_trigger : null) || (evType === 'tile_boost' ? profile.events.multiplication : null) || profile.events.bounce;

    const material = overrides.material && MATERIAL_PROFILES[overrides.material]
      ? overrides.material
      : resolveMaterial(event);
    const matProfile = MATERIAL_PROFILES[material];
    const targetMaterial = overrides.targetMaterial && TARGET_MATERIALS[overrides.targetMaterial]
      ? overrides.targetMaterial
      : resolveTargetMaterial(event, evType);
    const mass = typeof overrides.mass === 'number' && overrides.mass > 0
      ? clamp(overrides.mass, 0.25, 16.0)
      : resolveMass(event);
    const subType = overrides.subType !== undefined ? overrides.subType : resolveSubType(event, evType);

    const rawIntensity = (event && typeof event.intensity === 'number')
      ? (0.4 * mapping.baseIntensity + 0.6 * event.intensity)
      : mapping.baseIntensity;

    // Heavier mass slightly boosts perceived impact weight; shield break boosts intensity
    const massIntensityBoost = mass > 1.0 ? Math.min(0.14, Math.log2(mass) * 0.045) : 0;
    const subTypeBoost = (evType === 'shield_block' && subType === 'break') ? 0.12 : 0;

    const intensity = clamp(
      typeof overrides.intensity === 'number'
        ? overrides.intensity
        : (rawIntensity + massIntensityBoost + subTypeBoost),
      0.0,
      1.0
    );

    // Deterministic pitch modulation: tier/combo + mass physics + material resonance
    let pitchMod = 0;
    if (event && event.data) {
      if (typeof event.data.tier === 'number') pitchMod += clamp(event.data.tier, 0, 8) * 0.5;
      if (typeof event.data.combo === 'number') pitchMod += clamp(event.data.combo, 0, 12) * 0.5;
    }
    // Mass-dependent pitch shift: heavier objects resonate lower (-4.5 semitones per doubling, clamped)
    const massPitchShift = clamp(-4.5 * Math.log2(mass), -12, 6);
    const materialPitchShift = (mapping.cue === 'click') ? matProfile.pitchOffsetSemitones : (matProfile.pitchOffsetSemitones * 0.35);
    pitchMod += massPitchShift + materialPitchShift;

    const cue = VALID_CUES.has(overrides.cue) ? overrides.cue : mapping.cue;
    const lane = VALID_LANES.has(overrides.lane) ? overrides.lane : resolveLane(event);
    const pan = typeof overrides.pan === 'number' ? clamp(overrides.pan, -0.85, 0.85) : resolvePan(event, lane);
    const time = typeof overrides.time === 'number'
      ? overrides.time
      : (event && typeof event.time === 'number' ? event.time : 0);

    const baseDuck = typeof overrides.duckMusicDb === 'number' ? overrides.duckMusicDb : mapping.duckMusicDb;
    const duckMusicDb = (evType === 'shield_block' && subType === 'break')
      ? Math.min(baseDuck, -6)
      : baseDuck;

    const impactSpeed = (event && event.data && typeof event.data.impactSpeed === 'number')
      ? event.data.impactSpeed
      : (event && typeof event.speed === 'number' ? event.speed : null);

    const count = (event && event.data && typeof event.data.count === 'number')
      ? event.data.count
      : (event && typeof event.count === 'number' ? event.count : null);

    return {
      time: Math.max(0, Number(time.toFixed(6))),
      cue,
      eventType: evType,
      lane,
      pan,
      intensity: Number(intensity.toFixed(4)),
      pitchSemitones: Number(((overrides.pitchSemitones ?? mapping.pitchSemitones) + pitchMod).toFixed(2)),
      duckMusicDb,
      material,
      targetMaterial,
      mass: Number(mass.toFixed(3)),
      ...(subType ? { subType } : {}),
      ...(impactSpeed !== null ? { impactSpeed } : {}),
      ...(count !== null ? { count } : {})
    };
  }

  return {
    PROFILES,
    MATERIAL_PROFILES,
    TARGET_MATERIALS,
    VALID_CUES: Array.from(VALID_CUES),
    VALID_MATERIALS,
    getProfile,
    listProfiles,
    resolveMaterial,
    resolveMass,
    mapEventToDirective
  };
}));
