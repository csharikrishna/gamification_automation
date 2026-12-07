// Series Catalog for "The Marble Lab"
// Defines the 3 recurring series and all 8 asymmetric game modes.
// UMD export: works in both Node.js (module.exports) and Browser (window.SeriesCatalog).

(function (root) {
  'use strict';

  const CHANNEL_IDENTITY = 'The Marble Lab';

  const SERIES = {
    impossible_races: {
      id: 'impossible_races',
      name: 'Impossible Races',
      channelIdentity: CHANNEL_IDENTITY,
      tagline: 'Asymmetric matchups where one side bends the rules.',
      modes: ['multiplication_vs_speed', 'impossible_gate', 'comeback_machine']
    },
    physics_experiments: {
      id: 'physics_experiments',
      name: 'Physics Experiments',
      channelIdentity: CHANNEL_IDENTITY,
      tagline: 'Extreme mass, gravity, and collision lab tests.',
      modes: ['giant_vs_swarm', 'split_vs_shield', 'gravity_vs_chaos']
    },
    last_one_standing: {
      id: 'last_one_standing',
      name: 'Last One Standing',
      channelIdentity: CHANNEL_IDENTITY,
      tagline: 'Shrinking arenas, 1-life gauntlets, and pure survival.',
      modes: ['last_marble_standing', 'one_life_challenge']
    }
  };

  const MODES = {
    multiplication_vs_speed: {
      id: 'multiplication_vs_speed',
      name: 'Multiplication vs Speed',
      series: 'impossible_races',
      description: 'One multiplying marble faces a swarm of ultra-fast non-multiplying racers.',
      winCondition: 'most_laps',
      defaultDurationProfile: 'QUICK',
      gravityMode: 'normal',
      gateMode: 'standard',
      comebackThreshold: null,
      maxEntities: 240,
      competitorArchetypes: [
        {
          id: 'left',
          labelPool: ['1x CLONER', 'MULTI BALL', 'EXPANDER', 'MITOSIS'],
          initialCountRange: [1, 2],
          radiusRange: [14, 18],
          massRange: [1.0, 1.4],
          speedMultiplierRange: [0.85, 1.05],
          abilities: ['multiply_on_hit']
        },
        {
          id: 'right',
          labelPool: ['SPEED SWARM', 'TURBO PACK', 'BLITZERS', 'HYPER BALLS'],
          initialCountRange: [24, 42],
          radiusRange: [8, 11],
          massRange: [0.7, 0.95],
          speedMultiplierRange: [1.55, 2.05],
          abilities: ['speed_boost']
        }
      ],
      premiseTemplates: [
        '{leftCount} {leftLabel} can clone while {rightCount} {rightLabel} race for laps.',
        'Can cloning beat {rightCount} {rightLabel} in completed laps before time runs out?',
        '{leftCount} {leftLabel} vs {rightCount} {rightLabel} at {rightSpeed}x speed.'
      ],
      curiosityQuestions: [
        'Can pure speed beat exponential growth?',
        'How many hits does it take for {leftCount} {leftLabel} to overtake a swarm?',
        'Does an early lead survive exponential multiplication?'
      ],
      firstFrameActions: [
        'Drop {leftCount} cloner ball on left while {rightCount} turbo balls blitz the right chute.',
        'Simultaneous gate release: {leftLabel} aims for first multiplier peg as {rightLabel} sprints.'
      ],
      revealStyles: ['photo_finish_counter', 'exponential_crossover_zoom', 'final_tally_freeze'],
      replayPrompts: [
        'Watch the exact second the cloners overtake in completed laps!',
        'Comment your pick before 0:03 — did speed or math win?',
        'Loop back to frame 1: notice the first bounce that decided everything.'
      ],
      loopTransitions: ['snap_reset_flash', 'gate_rewind_wipe', 'counter_zero_dissolve']
    },

    giant_vs_swarm: {
      id: 'giant_vs_swarm',
      name: 'Giant vs Swarm',
      series: 'physics_experiments',
      description: 'A single massive high-momentum titan battles a dense swarm of tiny marbles.',
      winCondition: 'barrier_damage',
      defaultDurationProfile: 'STANDARD',
      gravityMode: 'normal',
      gateMode: 'breakable',
      comebackThreshold: null,
      maxEntities: 240,
      competitorArchetypes: [
        {
          id: 'left',
          labelPool: ['THE TITAN', 'GIANT CORE', 'COLOSSUS', 'HEAVYWEIGHT'],
          initialCountRange: [1, 1],
          radiusRange: [36, 48],
          massRange: [14.0, 22.0],
          speedMultiplierRange: [0.9, 1.15],
          abilities: ['heavy_momentum', 'barrier_crush']
        },
        {
          id: 'right',
          labelPool: ['MINI SWARM', 'MICRO PACK', 'ANT COLONY', 'TINY ARMY'],
          initialCountRange: [60, 110],
          radiusRange: [6, 8],
          massRange: [0.35, 0.55],
          speedMultiplierRange: [1.15, 1.45],
          abilities: ['swarm_chip', 'gap_slip']
        }
      ],
      premiseTemplates: [
        'One {leftMass}x mass {leftLabel} smashes through barriers vs {rightCount} {rightLabel}.',
        'Brute momentum vs {rightCount} tiny marbles slipping through every crack.',
        'Can {rightCount} {rightLabel} outscore a single {leftRadius}px {leftLabel}?'
      ],
      curiosityQuestions: [
        'Can one giant do more barrier damage than {rightCount} tiny marbles?',
        'What happens when mass collides with sheer numbers?',
        'Can the swarm chip the barrier faster than the Titan crushes it?'
      ],
      firstFrameActions: [
        'Release the {leftRadius}px Titan from center-left as {rightCount} micro-marbles flood the funnel.',
        'Immediate heavy drop: Titan shakes the first breakable gate on impact.'
      ],
      revealStyles: ['shatter_slow_mo', 'mass_vs_count_split', 'arena_collapse_finish'],
      replayPrompts: [
        'Rewatch the barrier shatter — one heavy bounce changed the whole race!',
        'Team {leftLabel} or Team {rightLabel}? Drop your vote in the comments.',
        'Notice how the tiny marbles slip past the broken gate edge.'
      ],
      loopTransitions: ['titan_drop_cut', 'swarm_scatter_wipe', 'impact_flash_loop']
    },

    split_vs_shield: {
      id: 'split_vs_shield',
      name: 'Split vs Shield',
      series: 'physics_experiments',
      description: 'Splitter marbles divide on collision against armored shield-bearing contenders.',
      winCondition: 'last_standing',
      defaultDurationProfile: 'STANDARD',
      gravityMode: 'normal',
      gateMode: 'standard',
      comebackThreshold: null,
      maxEntities: 220,
      competitorArchetypes: [
        {
          id: 'left',
          labelPool: ['SPLITTER', 'CELL DIVIDE', 'FRACTAL', 'SHARD'],
          initialCountRange: [3, 6],
          radiusRange: [12, 15],
          massRange: [0.85, 1.1],
          speedMultiplierRange: [1.1, 1.35],
          abilities: ['split_on_collision']
        },
        {
          id: 'right',
          labelPool: ['AEGIS', 'SHIELDED', 'IRON GUARD', 'DEFLECTOR'],
          initialCountRange: [10, 18],
          radiusRange: [14, 17],
          massRange: [1.8, 2.6],
          speedMultiplierRange: [1.0, 1.2],
          abilities: ['shield', 'knockback_resist']
        }
      ],
      premiseTemplates: [
        '{leftCount} {leftLabel}s split on impact while {rightCount} {rightLabel}s block hits with shields.',
        'Dividing marbles meet regenerating armor in a {duration}s clash.',
        'Hits split {leftLabel}s into more marbles while {rightLabel}s defend with regenerating shields.'
      ],
      curiosityQuestions: [
        'Can regenerating shields hold back endless splitting?',
        'Do shields outlast exponential fragmentation?',
        'Which wins: armor that refuses to break, or numbers that never stop?'
      ],
      firstFrameActions: [
        'Splitters drop into a dense peg grid while Shielded marbles lock down the center lane.',
        'First clash at t=0.4s triggers an immediate shield pulse and first split.'
      ],
      revealStyles: ['shield_break_climax', 'final_population_tally', 'slow_mo_deflection'],
      replayPrompts: [
        'Count how many shield blocks happened before the first break!',
        'Did you expect armor or cloning to take the crown?',
        'Watch the bottom-right corner on replay — sneaky bounce!'
      ],
      loopTransitions: ['shield_pulse_fade', 'split_zoom_cut', 'radial_wipe_reset']
    },

    gravity_vs_chaos: {
      id: 'gravity_vs_chaos',
      name: 'Gravity vs Chaos',
      series: 'physics_experiments',
      description: 'Steady-gravity racers compete against alternating/chaotic gravity & rotating obstacles.',
      winCondition: 'most_laps',
      defaultDurationProfile: 'STANDARD',
      gravityMode: 'chaos',
      gateMode: 'standard',
      comebackThreshold: null,
      maxEntities: 180,
      competitorArchetypes: [
        {
          id: 'left',
          labelPool: ['STEADY G', 'TRUE NORTH', 'ANCHOR', 'CLASSIC'],
          initialCountRange: [8, 14],
          radiusRange: [12, 14],
          massRange: [1.2, 1.5],
          speedMultiplierRange: [1.05, 1.25],
          abilities: ['gravity_anchor']
        },
        {
          id: 'right',
          labelPool: ['CHAOS FLIP', 'ZERO-G', 'VORTEX', 'INVERTER'],
          initialCountRange: [8, 14],
          radiusRange: [12, 14],
          massRange: [0.9, 1.2],
          speedMultiplierRange: [1.2, 1.5],
          abilities: ['chaos_gravity', 'spin_boost']
        }
      ],
      premiseTemplates: [
        '{leftLabel} obeys normal gravity while {rightLabel} rides shifting chaos gravity.',
        'Predictable physics vs pure {gravityMode} gravity in a rotating obstacle gauntlet.',
        '{leftCount} {leftLabel}s vs {rightCount} {rightLabel}s when gravity shifts mid-air.'
      ],
      curiosityQuestions: [
        'Is chaotic gravity a curse or a secret shortcut?',
        'Can steady physics beat shifting chaos gravity?',
        'What happens when gravity reverses mid-air?'
      ],
      firstFrameActions: [
        'Drop both teams as {rightLabel} braces for the first gravity shift.',
        'Spinning blades engage immediately as {rightLabel} faces shifting gravity.'
      ],
      revealStyles: ['gravity_flip_finish', 'photo_finish_line', 'vortex_slow_mo'],
      replayPrompts: [
        'The gravity flip at the halfway mark was wild — watch it again!',
        'Would you rather have steady gravity or chaos boost?',
        'Track the #1 marble from frame 1 on your second watch.'
      ],
      loopTransitions: ['horizon_flip_loop', 'spin_blur_reset', 'flash_cut']
    },

    last_marble_standing: {
      id: 'last_marble_standing',
      name: 'Survival Arena',
      series: 'last_one_standing',
      description: 'Two teams compete inside a low-gravity shrinking safe zone with moving paddles.',
      winCondition: 'last_standing',
      defaultDurationProfile: 'EXTENDED',
      gravityMode: 'normal',
      gateMode: 'standard',
      comebackThreshold: null,
      maxEntities: 160,
      competitorArchetypes: [
        {
          id: 'left',
          labelPool: ['CRIMSON', 'ALPHA SQUAD', 'VANGUARD', 'SOLAR'],
          initialCountRange: [16, 28],
          radiusRange: [11, 13],
          massRange: [1.0, 1.3],
          speedMultiplierRange: [1.0, 1.2],
          abilities: ['survival_dodge']
        },
        {
          id: 'right',
          labelPool: ['COBALT', 'OMEGA PACK', 'SHADOWS', 'GLACIER'],
          initialCountRange: [16, 28],
          radiusRange: [11, 13],
          massRange: [1.0, 1.3],
          speedMultiplierRange: [1.0, 1.2],
          abilities: ['survival_dodge']
        }
      ],
      premiseTemplates: [
        '{totalCount} marbles enter the shrinking ring — survive the hazard zone!',
        'The safe zone shrinks continuously — {leftLabel} vs {rightLabel} for survival.',
        'Dodge the elimination traps: {leftCount} {leftLabel} vs {rightCount} {rightLabel}.'
      ],
      curiosityQuestions: [
        'Which team survives the shrinking death ring?',
        'Out of {totalCount} marbles, who stays inside the ring longest?',
        'Will a lucky bounce save the final underdog?'
      ],
      firstFrameActions: [
        'Release all {totalCount} marbles into the arena as the outer hazard ring powers up.',
        'Sweepers patrol the arena as the safe zone starts shrinking.'
      ],
      revealStyles: ['final_two_duel_slowmo', 'spotlight_survivor_freeze', 'elimination_countdown'],
      replayPrompts: [
        'Pick one marble at 0:01 and see how far it makes it!',
        'That last-second dodge near the ring edge was unreal — rewatch!',
        'Comment which color you backed from the start.'
      ],
      loopTransitions: ['ring_expand_reset', 'survivor_zoom_out', 'flash_cut']
    },

    comeback_machine: {
      id: 'comeback_machine',
      name: 'Comeback Machine',
      series: 'impossible_races',
      description: 'Falling behind triggers an emergency multiplier and speed surge at the comeback threshold.',
      winCondition: 'most_laps',
      defaultDurationProfile: 'STANDARD',
      gravityMode: 'normal',
      gateMode: 'standard',
      comebackThreshold: 0.35,
      maxEntities: 240,
      competitorArchetypes: [
        {
          id: 'left',
          labelPool: ['UNDERDOG', 'PHOENIX', 'COMEBACK', 'SPARK'],
          initialCountRange: [2, 5],
          radiusRange: [12, 15],
          massRange: [1.0, 1.2],
          speedMultiplierRange: [0.95, 1.15],
          abilities: ['comeback_boost', 'multiply_on_hit']
        },
        {
          id: 'right',
          labelPool: ['FAVORITE', 'JUGGERNAUT', 'FRONTRUNNER', 'APEX'],
          initialCountRange: [20, 35],
          radiusRange: [11, 13],
          massRange: [1.1, 1.4],
          speedMultiplierRange: [1.2, 1.4],
          abilities: ['early_surge']
        }
      ],
      premiseTemplates: [
        '{leftLabel} starts down {leftCount} to {rightCount} — until the Comeback Machine activates.',
        'Fall 35% behind on laps to activate a one-time boost: {leftLabel} vs {rightLabel}.',
        'Can a one-time boost help {leftLabel} catch up before time runs out?'
      ],
      curiosityQuestions: [
        'Can the Comeback Machine erase a {rightCount}-marble lead?',
        'Is an early lead actually a trap in this mode?',
        'How fast does the underdog surge once it triggers?'
      ],
      firstFrameActions: [
        '{rightLabel} storms ahead off the start while {leftLabel} charges the comeback meter.',
        'Show live deficit bar immediately as {rightLabel} takes a commanding lead.'
      ],
      revealStyles: ['comeback_surge_climax', 'lead_change_freeze', 'photo_finish_counter'],
      replayPrompts: [
        'Watch whether the one-time comeback boost changes the race!',
        'Did you doubt the underdog? Rewatch the surge!',
        'Spot the exact frame the lead changed.'
      ],
      loopTransitions: ['meter_reset_wipe', 'surge_flash_loop', 'counter_zero_dissolve']
    },

    impossible_gate: {
      id: 'impossible_gate',
      name: 'Impossible Gate',
      series: 'impossible_races',
      description: 'Each pass narrows the gate until only razor-thin precision or sheer force gets through.',
      winCondition: 'first_to_finish',
      defaultDurationProfile: 'QUICK',
      gravityMode: 'normal',
      gateMode: 'narrowing',
      comebackThreshold: null,
      maxEntities: 200,
      competitorArchetypes: [
        {
          id: 'left',
          labelPool: ['NEEDLE', 'MICRO PRECISION', 'SLIPSTREAM', 'LASER'],
          initialCountRange: [6, 12],
          radiusRange: [7, 9],
          massRange: [0.8, 1.0],
          speedMultiplierRange: [1.3, 1.65],
          abilities: ['precision_fit']
        },
        {
          id: 'right',
          labelPool: ['BULLDOZER', 'HEAVY PACK', 'RAMMER', 'TANK'],
          initialCountRange: [12, 22],
          radiusRange: [13, 16],
          massRange: [1.6, 2.2],
          speedMultiplierRange: [1.0, 1.2],
          abilities: ['gate_pressure']
        }
      ],
      premiseTemplates: [
        'Every marble that passes shrinks the gate — first to {finishTarget} wins.',
        'Precision vs power as the exit gap narrows with every pass.',
        'First to {finishTarget} finishers wins before the Impossible Gate slams shut.'
      ],
      curiosityQuestions: [
        'Will {leftLabel} or {rightLabel} reach {finishTarget} finishers first?',
        'Do tiny fast marbles beat heavy rammers through a shrinking gap?',
        'How narrow can the gate get before total gridlock?'
      ],
      firstFrameActions: [
        'Both teams funnel toward the narrowing gate; every pass shrinks the opening.',
        'First to {finishTarget} finishers wins as the gate narrows.'
      ],
      revealStyles: ['pixel_squeeze_slowmo', 'gate_slam_finish', 'photo_finish_line'],
      replayPrompts: [
        'Look how tiny that final gap was — 1 pixel wider or narrower!',
        'Rewatch to see which marble jammed the gate for the other team.',
        'Precision or brute force? Comment below!'
      ],
      loopTransitions: ['gate_open_wipe', 'zoom_through_gate', 'flash_cut']
    },

    one_life_challenge: {
      id: 'one_life_challenge',
      name: 'One Life Challenge',
      series: 'last_one_standing',
      description: 'Single-hit elimination: one hazard touch and you are out forever.',
      winCondition: 'last_standing',
      defaultDurationProfile: 'QUICK',
      gravityMode: 'alternating',
      gateMode: 'breakable',
      comebackThreshold: null,
      maxEntities: 120,
      competitorArchetypes: [
        {
          id: 'left',
          labelPool: ['SURVIVOR A', 'GOLD RUNNER', 'GHOST', 'ACE'],
          initialCountRange: [8, 12],
          radiusRange: [13, 16],
          massRange: [1.1, 1.4],
          speedMultiplierRange: [1.25, 1.5],
          abilities: ['one_life', 'agile_bounce']
        },
        {
          id: 'right',
          labelPool: ['GAUNTLET', 'HUNTERS', 'SWARM', 'TRAPS'],
          initialCountRange: [10, 18],
          radiusRange: [10, 12],
          massRange: [0.9, 1.2],
          speedMultiplierRange: [1.1, 1.35],
          abilities: ['one_life']
        }
      ],
      premiseTemplates: [
        'One hit = instant elimination. {leftCount} {leftLabel} vs {rightCount} {rightLabel}.',
        'No respawns, no shields: survive {duration}s of alternating gravity and traps.',
        '{leftLabel} gets ONE life against {rightCount} {rightLabel} in a lethal gauntlet.'
      ],
      curiosityQuestions: [
        'Can a 1-life marble survive the entire gauntlet?',
        'One mistake ends it all — how long does {leftLabel} last?',
        'Who survives when every single hit is fatal?'
      ],
      firstFrameActions: [
        'Drop {leftLabel} and {rightLabel} with 1-LIFE stakes as hazards sweep the arena.',
        'Alternating gravity and sweeping traps turn every bounce into sudden death.'
      ],
      revealStyles: ['heart_stopping_near_miss', 'final_survivor_spotlight', 'instant_elim_freeze'],
      replayPrompts: [
        'That millimeter dodge past the sweeper saved the whole run!',
        'Watch the 1-life marbles on replay — pure luck or physics?',
        'Tag a friend who would choke on 1 life!'
      ],
      loopTransitions: ['halo_pulse_reset', 'flash_cut', 'gauntlet_rewind']
    }
  };

  class SeriesCatalog {
    static get CHANNEL_IDENTITY() {
      return CHANNEL_IDENTITY;
    }

    static get SERIES() {
      return SERIES;
    }

    static get MODES() {
      return MODES;
    }

    static listSeries() {
      return Object.values(SERIES);
    }

    static getSeries(seriesId) {
      return SERIES[seriesId] || null;
    }

    static isValidSeries(seriesId) {
      return Object.prototype.hasOwnProperty.call(SERIES, seriesId);
    }

    static listModes(seriesId = null) {
      const all = Object.values(MODES);
      if (!seriesId) return all;
      return all.filter((m) => m.series === seriesId);
    }

    static getMode(modeId) {
      return MODES[modeId] || null;
    }

    static isValidMode(modeId) {
      return Object.prototype.hasOwnProperty.call(MODES, modeId);
    }

    static getSeriesForMode(modeId) {
      const mode = MODES[modeId];
      return mode ? SERIES[mode.series] || null : null;
    }
  }

  if (typeof window !== 'undefined') {
    window.SeriesCatalog = SeriesCatalog;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { SeriesCatalog };
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
