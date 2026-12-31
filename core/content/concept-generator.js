// Deterministic Seeded Concept Generator for "The Marble Lab"
// Produces varied, schema-validated ConceptSpec objects across 3 series, 8 modes,
// and 3 opening hook styles (A: simple_competition, B: unexpected_mechanics, C: direct_prediction).
// UMD export: works in both Node.js (module.exports) and Browser (window.ConceptGenerator).

(function (root) {
  'use strict';

  function resolveDependencies() {
    const win = typeof window !== 'undefined' ? window : (root && root.window ? root.window : null);
    let SeriesCatalog = (root && root.SeriesCatalog) || (win && win.SeriesCatalog);
    let ConceptSchema = (root && root.ConceptSchema) || (win && win.ConceptSchema);
    let PRNG = (root && root.PRNG) || (win && win.PRNG);

    if (typeof require === 'function') {
      if (!SeriesCatalog) ({ SeriesCatalog } = require('./series-catalog.js'));
      if (!ConceptSchema) ({ ConceptSchema } = require('./concept-schema.js'));
      if (!PRNG) ({ PRNG } = require('../simulation/prng.js'));
    }

    if (!PRNG) {
      // Inline Mulberry32 fallback if PRNG was not preloaded
      PRNG = class FallbackPRNG {
        constructor(seed = 1337) {
          this.initialSeed = typeof seed === 'number' ? seed : 1337;
          this.s = this.initialSeed >>> 0;
        }
        random() {
          let t = (this.s += 0x6D2B79F5);
          t = Math.imul(t ^ (t >>> 15), t | 1);
          t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
          return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        }
        range(min, max) { return min + this.random() * (max - min); }
        rangeInt(min, max) { return Math.floor(this.range(min, max + 1)); }
        choice(arr) { return (!arr || arr.length === 0) ? null : arr[Math.floor(this.random() * arr.length)]; }
      };
    }

    return { SeriesCatalog, ConceptSchema, PRNG };
  }

  // WCAG & color-blind-safe high-contrast pairs (never red+green; avoids theme-default hexes)
  const SAFE_PALETTE_PAIRS = Object.freeze([
    ['#f87171', '#38bdf8'], // Coral-red vs Sky-blue
    ['#fb923c', '#22d3ee'], // Orange vs Cyan
    ['#fbbf24', '#818cf8'], // Gold vs Indigo
    ['#2dd4bf', '#f472b6'], // Teal vs Pink
    ['#60a5fa', '#facc15'], // Blue vs Yellow
    ['#e879f9', '#34d399'], // Fuchsia vs Mint-emerald
    ['#ff8a65', '#38bdf8'], // Coral vs Sky
    ['#a3e635', '#c026d3']  // Lime vs Magenta
  ]);

  const HOOK_HEADLINES_BY_MODE = Object.freeze({
    multiplication_vs_speed: {
      unexpected_mechanics: ['CLONING ON HIT', 'CLONES vs TURBO', '{leftCount} STARTING CLONERS'],
      direct_prediction: ['SPEED OR MATH?', 'WHO WINS IN {duration}s?', 'CAN {leftCount} BEAT {rightCount}?']
    },
    giant_vs_swarm: {
      unexpected_mechanics: ['{leftMass}x MASS TITAN', 'BRUTE FORCE vs SWARM', 'ONE WRECKING BALL'],
      direct_prediction: ['SIZE OR NUMBERS?', 'TITAN OR SWARM?', 'PICK A SIDE NOW']
    },
    split_vs_shield: {
      unexpected_mechanics: ['SHIELD vs SPLIT', 'REGENERATING ARMOR', 'SPLITTING MARBLES'],
      direct_prediction: ['DOES ARMOR HOLD?', 'SPLIT OR SHIELD?', 'WHO BREAKS FIRST?']
    },
    gravity_vs_chaos: {
      unexpected_mechanics: ['GRAVITY SHIFTS LIVE', 'CHAOS GRAVITY ON', 'SHIFTING PHYSICS'],
      direct_prediction: ['STEADY OR CHAOS?', 'MOST LAPS WINS', 'CAN CHAOS WIN?']
    },
    last_marble_standing: {
      unexpected_mechanics: ['SHRINKING DEATH RING', 'NO SECOND CHANCES', 'ARENA CLOSES IN'],
      direct_prediction: ['WHO SURVIVES?', 'PICK THE WINNING TEAM', 'SURVIVE THE RING']
    },
    comeback_machine: {
      unexpected_mechanics: ['COMEBACK SURGE AT 35%', '35% DEFICIT = BOOST', 'UNDERDOG POWER-UP'],
      direct_prediction: ['CAN IT COME BACK?', 'UNDERDOG OR FAVORITE?', 'WATCH THE 35% MARK']
    },
    impossible_gate: {
      unexpected_mechanics: ['GATE SHRINKS EVERY PASS', 'RAZOR-THIN EXIT', 'CLOSING IN REAL TIME'],
      direct_prediction: ['FIRST TO {finishTarget}?', 'SPEED OR FORCE?', 'WHO SQUEEZES THROUGH?']
    },
    one_life_challenge: {
      unexpected_mechanics: ['1 HIT = ELIMINATED', 'ZERO RESPAWNS', 'SUDDEN DEATH RUN'],
      direct_prediction: ['HOW LONG CAN IT LAST?', 'SURVIVE OR CRASH?', '1 LIFE. NO MISTAKES.']
    }
  });

  function roundTo(value, decimals = 2) {
    const factor = Math.pow(10, decimals);
    return Math.round(value * factor) / factor;
  }

  // Finish lines for modes that otherwise end only on the clock. Fitted once
  // across 60 seeds per mode and profile (never from the seed being made):
  // target = coefficient x duration (x starting balls when scoring speed
  // tracks the ball count), set so the leader usually reaches it at about
  // 85-93% of the clock. Giant vs Swarm STANDARD/EXTENDED are absent: their
  // finite blocks usually all break first, which is already a real ending.
  const TARGET_FIT = Object.freeze({
    giant_vs_swarm: { QUICK: [1, 0.5328] },
    gravity_vs_chaos: { QUICK: [1, 0.0987], STANDARD: [1, 0.1084], EXTENDED: [1, 0.1143] },
    multiplication_vs_speed: { QUICK: [1, 0.2642], STANDARD: [0, 16.5175], EXTENDED: [0, 20.3368] },
    comeback_machine: { QUICK: [1, 0.3017], STANDARD: [0, 13.8406], EXTENDED: [0, 18.1579] },
    factory_run: { QUICK: [1, 0.1265], STANDARD: [0, 5.63], EXTENDED: [0, 7.60] }
  });
  // Readable finish lines: 7, 35, 190, 700 rather than 7.3, 36, 194, 727.
  function readableTarget(value) {
    const step = value >= 500 ? 50 : value >= 100 ? 10 : value >= 30 ? 5 : 1;
    return Math.max(1, Math.floor(value / step) * step);
  }
  function targetRule(modeId, experience, profile, seconds, winCondition, competitors) {
    if (!['most_laps', 'barrier_damage'].includes(winCondition)) return {};
    const fit = TARGET_FIT[experience === 'factory_run' ? 'factory_run' : modeId]?.[profile];
    if (!fit) return {};
    const balls = competitors.reduce((sum, c) => sum + c.initialCount, 0);
    return { targetScore: readableTarget(fit[1] * seconds * (fit[0] ? balls : 1)) };
  }

  function interpolate(template, vars) {
    return template.replace(/\{(\w+)\}/g, (_, key) => (
      vars[key] !== undefined ? String(vars[key]) : `{${key}}`
    ));
  }

  class ConceptGenerator {
    static get SAFE_PALETTE_PAIRS() {
      return SAFE_PALETTE_PAIRS;
    }

    /**
     * Generates a single deterministic ConceptSpec from options.
     * @param {Object} [options]
     * @param {number} [options.seed=1337]
     * @param {string} [options.series]
     * @param {string} [options.mode]
     * @param {string} [options.hookStyle]
     * @param {string} [options.durationProfile]
     * @param {number} [options.index]
     * @returns {Object} Validated ConceptSpec
     */
    static generate(options = {}) {
      if (![undefined, 'timer', 'target'].includes(options.finishRule)) throw new RangeError('Unknown finish rule');
      const { SeriesCatalog, ConceptSchema, PRNG } = resolveDependencies();

      const rawSeed = typeof options.seed === 'number' && Number.isFinite(options.seed)
        ? (options.seed >>> 0)
        : 1337;
      const rng = new PRNG(rawSeed);

      // 1. Resolve series & mode
      let modeId = options.mode;
      if (!modeId) {
        const candidateModes = options.series && SeriesCatalog.isValidSeries(options.series)
          ? SeriesCatalog.getSeries(options.series).modes
          : ConceptSchema.VALID_MODES;
        modeId = rng.choice(candidateModes);
      }

      const modeSpec = SeriesCatalog.getMode(modeId);
      if (!modeSpec) {
        throw new Error(`Unknown mode "${modeId}" in ConceptGenerator.generate`);
      }

      const seriesId = modeSpec.series;
      const experience = options.experience || 'arena';
      if (!['arena','factory_run'].includes(experience)) throw new RangeError('Unknown experience');
      if (experience === 'factory_run' && (modeId !== 'multiplication_vs_speed' || options.arenaRevision !== 4)) {
        throw new RangeError('factory_run requires V4 multiplication_vs_speed');
      }
      const arenaRevision = options.arenaRevision ?? 3;
      if (![2, 3, 4].includes(arenaRevision)) throw new RangeError('Unknown arena revision');

      // 2. Resolve durationProfile & targetDurationSeconds
      const durationProfile = (options.durationProfile || modeSpec.defaultDurationProfile || 'STANDARD').toUpperCase();
      const profileBounds = ConceptSchema.DURATION_PROFILES[durationProfile] || ConceptSchema.DURATION_PROFILES.STANDARD;
      const targetDurationSeconds = roundTo(rng.range(profileBounds.min, profileBounds.max), 1);

      // 3. Generate asymmetric competitors
      const rawPair = rng.choice(SAFE_PALETTE_PAIRS);
      const swapColors = rng.random() < 0.5;
      const colors = swapColors ? [rawPair[1], rawPair[0]] : [rawPair[0], rawPair[1]];

      const competitors = modeSpec.competitorArchetypes.map((arch, idx) => {
        const initialCount = rng.rangeInt(arch.initialCountRange[0], arch.initialCountRange[1]);
        const radius = roundTo(rng.range(arch.radiusRange[0], arch.radiusRange[1]), 1);
        const mass = roundTo(rng.range(arch.massRange[0], arch.massRange[1]), 2);
        const speedMultiplier = roundTo(rng.range(arch.speedMultiplierRange[0], arch.speedMultiplierRange[1]), 2);
        const label = rng.choice(arch.labelPool);

        return {
          id: arch.id,
          label,
          color: colors[idx % colors.length],
          initialCount,
          radius,
          mass,
          speedMultiplier,
          abilities: arch.abilities.slice()
        };
      });

      const left = competitors[0];
      const right = competitors[1];
      // New generated experiments match starting conditions. Only the declared
      // gravity law differs; color and labels are cosmetic.
      if (modeId === 'gravity_vs_chaos' || modeId === 'last_marble_standing') {
        for (const key of ['initialCount', 'radius', 'mass', 'speedMultiplier']) right[key] = left[key];
        left.material = right.material = 'glass';
        if (modeId === 'gravity_vs_chaos') {
          left.abilities = ['gravity_anchor'];
          right.abilities = ['chaos_gravity'];
          left.label = 'STEADY';
          right.label = 'CHAOS';
        }
      }
      if (modeId === 'giant_vs_swarm') {
        left.material = 'metal';
        right.material = 'glass';
      }
      if (arenaRevision === 4) {
        // Larger actual collision radii for the tiny swarm; retain the
        // population disadvantage and avoid a purely cosmetic radius change.
        if (modeId === 'giant_vs_swarm') right.radius = Math.max(9, right.radius);
        // Factory Run: improve ball readability on phone screens and give the
        // cloning team a slight head start so QUICK matches contest the lead.
        if (experience === 'factory_run') {
          left.initialCount = Math.min(8, left.initialCount + 4);
          left.radius = Math.max(16, left.radius);
          right.radius = Math.max(12, right.radius);
        }
      }
      const baseMinCount = Math.min(left.initialCount, right.initialCount);
      const finishTarget = arenaRevision === 4 && modeSpec.winCondition === 'first_to_finish'
        ? Math.max(4, baseMinCount - 1)
        : Math.max(2, Math.floor(baseMinCount * 0.5));
      const vars = {
        leftLabel: left.label,
        rightLabel: right.label,
        leftCount: left.initialCount,
        rightCount: right.initialCount,
        totalCount: left.initialCount + right.initialCount,
        leftRadius: left.radius,
        rightRadius: right.radius,
        leftMass: left.mass,
        rightMass: right.mass,
        leftSpeed: left.speedMultiplier,
        rightSpeed: right.speedMultiplier,
        finishTarget,
        duration: Math.round(targetDurationSeconds),
        gravityMode: modeSpec.gravityMode
      };

      // 4. Parameterize premise & curiosityQuestion
      let premise = interpolate(rng.choice(modeSpec.premiseTemplates), vars);
      if (arenaRevision === 4 && modeId === 'comeback_machine') premise = 'Fall 35% behind after the opening to unlock cloning presses, release up to 10 reinforcements and boost existing marbles.';
      const curiosityQuestion = interpolate(rng.choice(modeSpec.curiosityQuestions), vars);

      // 5. Parameterize openingHook (Styles A, B, C)
      const hookStyle = options.hookStyle && ConceptSchema.VALID_HOOK_STYLES.includes(options.hookStyle)
        ? options.hookStyle
        : rng.choice(ConceptSchema.VALID_HOOK_STYLES);

      const firstFrameAction = interpolate(rng.choice(modeSpec.firstFrameActions), vars);
      const openingHook = ConceptGenerator._buildOpeningHook(hookStyle, modeId, left, right, vars, premise, curiosityQuestion, firstFrameAction, rng);
      if (arenaRevision === 4) {
        const counts = left.initialCount + ' vs ' + right.initialCount;
        const prediction = 'CAN ' + left.initialCount + ' BEAT ' + right.initialCount + '?';
        const headlines = {
          multiplication_vs_speed: [counts + ' BALLS', 'CLONE PRESS vs TURBO', prediction],
          giant_vs_swarm: ['1 GIANT vs ' + right.initialCount + ' TINY', 'SMASH THE FORTRESS', prediction],
          split_vs_shield: [counts + ' CLASH', 'SPLIT ON HIT vs SHIELDS', 'SHIELD OR SPLIT?'],
          gravity_vs_chaos: ['NORMAL vs CHAOS GRAVITY', 'GRAVITY SHIFTS LIVE', 'CAN CHAOS BEAT NORMAL?'],
          last_marble_standing: [counts + ' SURVIVORS', 'SHRINKING ARENA', 'WHO SURVIVES?'],
          comeback_machine: [counts + ' BALLS', 'LOCKED CLONERS vs SPEED', prediction],
          impossible_gate: [counts + ' RACERS', '3 SHRINKING GATES', 'FIRST TO ' + vars.finishTarget + '?'],
          one_life_challenge: [counts + ' · 1 LIFE', 'ONE HIT = OUT', 'WHO SURVIVES?']
        };
        const hookIndex = hookStyle === 'simple_competition' ? 0 : hookStyle === 'unexpected_mechanics' ? 1 : 2;
        if (headlines[modeId]) openingHook.headline = headlines[modeId][hookIndex];
      }

      if (experience === 'factory_run') {
        premise = 'Cloning presses compete with turbo motors along a three-stage factory course. Most completed runs before time expires wins.';
        openingHook.headline = hookStyle === 'direct_prediction' ? 'CAN ' + left.initialCount + ' BEAT ' + right.initialCount + '?' :
          hookStyle === 'unexpected_mechanics' ? 'CLONES vs TURBO' : left.initialCount + ' vs ' + right.initialCount;
        openingHook.subline = 'THREE STAGES. MOST RUNS WINS.';
      }

      // 6. Payoff & replay loop
      const payoff = {
        revealStyle: rng.choice(modeSpec.revealStyles),
        replayPrompt: interpolate(rng.choice(modeSpec.replayPrompts), vars),
        loopTransition: rng.choice(modeSpec.loopTransitions)
      };

      const suffix = options.index !== undefined ? `_${String(options.index).padStart(2, '0')}` : '';
      const id = `${modeId}_${rawSeed}${arenaRevision === 4 ? '_v4' : ''}${experience === 'factory_run' ? '_factory' : ''}${suffix}`;

      const finish = options.finishRule === 'target'
        ? targetRule(modeId, experience, durationProfile, targetDurationSeconds, modeSpec.winCondition, competitors)
        : {};
      // The premise must not promise a clock when the round has a finish line.
      if (finish.targetScore) premise = premise
        .replace('Most completed runs before time expires wins.', 'First to ' + finish.targetScore + ' completed runs wins.')
        .replace('in completed laps before time runs out', 'in a race to ' + finish.targetScore + ' laps')
        .replace('before time runs out', 'in a race to ' + finish.targetScore + ' laps');
      const spec = {
        id,
        version: ConceptSchema.VERSION,
        series: seriesId,
        channelIdentity: SeriesCatalog.CHANNEL_IDENTITY,
        mode: modeId,
        premise,
        curiosityQuestion,
        openingHook,
        competitors,
        rules: {
          durationProfile,
          targetDurationSeconds,
          winCondition: modeSpec.winCondition,
          scoringVersion: 2,
          arenaRevision,
          ...(experience === 'factory_run' ? { courseLayout: experience } : {}),
          maxEntities: modeSpec.maxEntities,
          gravityMode: modeSpec.gravityMode,
          gateMode: modeSpec.gateMode,
          comebackThreshold: modeSpec.comebackThreshold,
          // Opt-in finish line, derived without the PRNG so every layout,
          // count and colour matches the timer-only concept for this seed.
          ...finish
        },
        payoff,
        seed: rawSeed
      };

      return ConceptSchema.validateOrThrow(spec);
    }

    static _buildOpeningHook(style, modeId, left, right, vars, premise, curiosityQuestion, firstFrameAction, rng) {
      const modeHeadlines = HOOK_HEADLINES_BY_MODE[modeId] || {};

      if (style === 'simple_competition') {
        const leftUnit = left.initialCount === 1 ? 'BALL' : 'BALLS';
        const rightUnit = right.initialCount === 1 ? 'BALL' : 'BALLS';
        return {
          style,
          headline: `${left.initialCount} ${leftUnit} vs ${right.initialCount} ${rightUnit}`,
          subline: `${left.label} takes on ${right.label}.`,
          firstFrameAction
        };
      }

      if (style === 'unexpected_mechanics') {
        const pool = modeHeadlines.unexpected_mechanics || ['IMPOSSIBLE PHYSICS'];
        return {
          style,
          headline: interpolate(rng.choice(pool), vars),
          subline: premise,
          firstFrameAction
        };
      }

      // direct_prediction
      const pool = modeHeadlines.direct_prediction || ['WHO WINS?'];
      return {
        style: 'direct_prediction',
        headline: interpolate(rng.choice(pool), vars),
        subline: curiosityQuestion,
        firstFrameAction
      };
    }

    /**
     * Generates a deterministic batch of varied ConceptSpecs.
     * By default, cycles through all 8 modes (or modes in options.series) for broad coverage.
     * @param {number} [count=8]
     * @param {Object} [options]
     * @param {number} [options.seed=1000]
     * @param {string} [options.series]
     * @param {string} [options.mode]
     * @param {string} [options.hookStyle]
     * @param {boolean} [options.coverAllModes=true]
     * @returns {Object[]}
     */
    static generateBatch(count = 8, options = {}) {
      const { SeriesCatalog, ConceptSchema } = resolveDependencies();
      const baseSeed = typeof options.seed === 'number' && Number.isFinite(options.seed)
        ? (options.seed >>> 0)
        : 1000;
      const coverAllModes = options.coverAllModes !== false;
      const hookStyles = ConceptSchema.VALID_HOOK_STYLES;

      const modePool = options.series && SeriesCatalog.isValidSeries(options.series)
        ? SeriesCatalog.getSeries(options.series).modes
        : ConceptSchema.VALID_MODES;

      const results = [];
      for (let i = 0; i < count; i++) {
        const itemSeed = (baseSeed + i * 7919) >>> 0;
        const mode = options.mode || (coverAllModes ? modePool[i % modePool.length] : undefined);
        const hookStyle = options.hookStyle || hookStyles[i % hookStyles.length];
        results.push(ConceptGenerator.generate({
          ...options,
          seed: itemSeed,
          mode,
          hookStyle,
          index: i + 1
        }));
      }
      return results;
    }

    /**
     * Generates A/B/C hook variants for the same seed & mode.
     * @param {Object} [options]
     * @returns {Object[]}
     */
    static generateABVariants(options = {}) {
      const { ConceptSchema } = resolveDependencies();
      const seed = typeof options.seed === 'number' ? (options.seed >>> 0) : 1337;
      const mode = options.mode || 'multiplication_vs_speed';

      return ConceptSchema.VALID_HOOK_STYLES.map((hookStyle, idx) => (
        ConceptGenerator.generate({
          ...options,
          seed,
          mode,
          hookStyle,
          index: idx + 1
        })
      ));
    }
  }

  if (typeof window !== 'undefined') {
    window.ConceptGenerator = ConceptGenerator;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { ConceptGenerator };
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
