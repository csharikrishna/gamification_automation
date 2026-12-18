// ConceptSpec Schema Validator & Normalizer
// Enforces the frozen ConceptSpec contract in docs/evolution/INTERFACE_CONTRACTS.md.
// UMD export: works in both Node.js (module.exports) and Browser (window.ConceptSchema).

(function (root) {
  'use strict';

  const VERSION = '1.0.0';
  const CHANNEL_IDENTITY = 'The Marble Lab';

  const VALID_SERIES = Object.freeze([
    'impossible_races',
    'physics_experiments',
    'last_one_standing'
  ]);

  const VALID_MODES = Object.freeze([
    'multiplication_vs_speed',
    'giant_vs_swarm',
    'split_vs_shield',
    'gravity_vs_chaos',
    'last_marble_standing',
    'comeback_machine',
    'impossible_gate',
    'one_life_challenge'
  ]);

  const VALID_HOOK_STYLES = Object.freeze([
    'simple_competition',
    'unexpected_mechanics',
    'direct_prediction'
  ]);

  const DURATION_PROFILES = Object.freeze({
    QUICK: { min: 12, max: 15, default: 14 },
    STANDARD: { min: 20, max: 30, default: 24 },
    EXTENDED: { min: 45, max: 60, default: 48 }
  });

  const VALID_WIN_CONDITIONS = Object.freeze([
    'highest_count',
    'first_to_finish',
    'last_standing',
    'score_threshold',
    'most_laps',
    'barrier_damage'
  ]);

  const VALID_GRAVITY_MODES = Object.freeze([
    'normal',
    'alternating',
    'chaos'
  ]);

  const VALID_GATE_MODES = Object.freeze([
    'standard',
    'narrowing',
    'breakable'
  ]);

  const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

  function isNonEmptyString(val) {
    return typeof val === 'string' && val.trim().length > 0;
  }

  function cloneValue(obj) {
    if (obj === null || typeof obj !== 'object') return obj;
    if (Array.isArray(obj)) return obj.map(cloneValue);
    const out = {};
    for (const key of Object.keys(obj)) {
      out[key] = cloneValue(obj[key]);
    }
    return out;
  }

  class ConceptSchema {
    static get VERSION() { return VERSION; }
    static get CHANNEL_IDENTITY() { return CHANNEL_IDENTITY; }
    static get VALID_SERIES() { return VALID_SERIES; }
    static get VALID_MODES() { return VALID_MODES; }
    static get VALID_HOOK_STYLES() { return VALID_HOOK_STYLES; }
    static get DURATION_PROFILES() { return DURATION_PROFILES; }
    static get VALID_WIN_CONDITIONS() { return VALID_WIN_CONDITIONS; }
    static get VALID_GRAVITY_MODES() { return VALID_GRAVITY_MODES; }
    static get VALID_GATE_MODES() { return VALID_GATE_MODES; }

    /**
     * Normalizes a raw ConceptSpec object, applying safe defaults without mutating input.
     * @param {Object} raw
     * @returns {Object}
     */
    static normalize(raw) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return raw;
      }

      const spec = cloneValue(raw);

      if (spec.version === undefined) spec.version = VERSION;
      if (spec.channelIdentity === undefined) spec.channelIdentity = CHANNEL_IDENTITY;

      if (spec.seed === undefined) {
        spec.seed = 1337;
      } else if (typeof spec.seed === 'number' && Number.isFinite(spec.seed)) {
        spec.seed = spec.seed >>> 0;
      }

      if (Array.isArray(spec.competitors)) {
        spec.competitors = spec.competitors.map((comp) => {
          if (!comp || typeof comp !== 'object') return comp;
          const c = cloneValue(comp);
          if (c.abilities === undefined) c.abilities = [];
          return c;
        });
      }

      if (spec.rules && typeof spec.rules === 'object' && !Array.isArray(spec.rules)) {
        const rules = cloneValue(spec.rules);
        if (rules.durationProfile !== undefined && typeof rules.durationProfile === 'string') {
          rules.durationProfile = rules.durationProfile.toUpperCase();
        } else if (rules.durationProfile === undefined) {
          rules.durationProfile = 'STANDARD';
        }
        const profile = DURATION_PROFILES[rules.durationProfile];
        if (rules.targetDurationSeconds === undefined && profile) {
          rules.targetDurationSeconds = profile.default;
        }
        if (rules.maxEntities === undefined) rules.maxEntities = 240;
        if (rules.gravityMode === undefined) rules.gravityMode = 'normal';
        if (rules.gateMode === undefined) rules.gateMode = 'standard';
        if (rules.comebackThreshold === undefined) rules.comebackThreshold = null;
        spec.rules = rules;
      }

      return spec;
    }

    /**
     * Validates and normalizes a ConceptSpec object.
     * @param {Object} rawConcept
     * @param {Object} [options]
     * @param {boolean} [options.throwOnError=false]
     * @returns {{ valid: boolean, errors: string[], warnings: string[], concept: Object }}
     */
    static validate(rawConcept, options = {}) {
      const errors = [];
      const warnings = [];

      if (!rawConcept || typeof rawConcept !== 'object' || Array.isArray(rawConcept)) {
        const err = ['ConceptSpec must be a non-null plain object.'];
        if (options.throwOnError) {
          throw new Error(err[0]);
        }
        return { valid: false, errors: err, warnings, concept: rawConcept };
      }

      const concept = ConceptSchema.normalize(rawConcept);

      if (!isNonEmptyString(concept.id)) {
        errors.push('id must be a non-empty string.');
      }

      if (concept.version !== VERSION) {
        errors.push(`version must be "${VERSION}".`);
      }

      if (!VALID_SERIES.includes(concept.series)) {
        errors.push(`series must be one of: ${VALID_SERIES.join(', ')}.`);
      }

      if (concept.channelIdentity !== CHANNEL_IDENTITY) {
        errors.push(`channelIdentity must be "${CHANNEL_IDENTITY}".`);
      }

      if (!VALID_MODES.includes(concept.mode)) {
        errors.push(`mode must be one of: ${VALID_MODES.join(', ')}.`);
      }

      if (!isNonEmptyString(concept.premise)) {
        errors.push('premise must be a non-empty string.');
      }

      if (!isNonEmptyString(concept.curiosityQuestion)) {
        errors.push('curiosityQuestion must be a non-empty string.');
      }

      // openingHook
      if (!concept.openingHook || typeof concept.openingHook !== 'object' || Array.isArray(concept.openingHook)) {
        errors.push('openingHook must be an object.');
      } else {
        if (!VALID_HOOK_STYLES.includes(concept.openingHook.style)) {
          errors.push(`openingHook.style must be one of: ${VALID_HOOK_STYLES.join(', ')}.`);
        }
        if (!isNonEmptyString(concept.openingHook.headline)) {
          errors.push('openingHook.headline must be a non-empty string.');
        }
        if (!isNonEmptyString(concept.openingHook.subline)) {
          errors.push('openingHook.subline must be a non-empty string.');
        }
        if (!isNonEmptyString(concept.openingHook.firstFrameAction)) {
          errors.push('openingHook.firstFrameAction must be a non-empty string.');
        }
      }

      // competitors
      if (!Array.isArray(concept.competitors) || concept.competitors.length !== 2) {
        errors.push('competitors must be an array with exactly 2 entries.');
      } else {
        const seenIds = new Set();
        concept.competitors.forEach((comp, idx) => {
          const prefix = `competitors[${idx}]`;
          if (!comp || typeof comp !== 'object' || Array.isArray(comp)) {
            errors.push(`${prefix} must be an object.`);
            return;
          }
          if (!isNonEmptyString(comp.id)) {
            errors.push(`${prefix}.id must be a non-empty string.`);
          } else if (seenIds.has(comp.id)) {
            errors.push(`${prefix}.id "${comp.id}" is duplicated.`);
          } else {
            seenIds.add(comp.id);
          }

          if (!isNonEmptyString(comp.label)) {
            errors.push(`${prefix}.label must be a non-empty string.`);
          }
          if (typeof comp.color !== 'string' || !HEX_COLOR_RE.test(comp.color)) {
            errors.push(`${prefix}.color must be a 6-digit hex color (e.g. "#f87171").`);
          }
          if (!Number.isInteger(comp.initialCount) || comp.initialCount < 1) {
            errors.push(`${prefix}.initialCount must be an integer >= 1.`);
          }
          if (typeof comp.radius !== 'number' || !Number.isFinite(comp.radius) || comp.radius < 6 || comp.radius > 48) {
            errors.push(`${prefix}.radius must be between 6 and 48.`);
          }
          if (typeof comp.mass !== 'number' || !Number.isFinite(comp.mass) || comp.mass <= 0) {
            errors.push(`${prefix}.mass must be a positive number.`);
          }
          if (typeof comp.speedMultiplier !== 'number' || !Number.isFinite(comp.speedMultiplier) || comp.speedMultiplier <= 0 || comp.speedMultiplier > 3) {
            errors.push(`${prefix}.speedMultiplier must be greater than 0 and at most 3.`);
          }
          if (!Array.isArray(comp.abilities) || comp.abilities.some((a) => !isNonEmptyString(a))) {
            errors.push(`${prefix}.abilities must be an array of non-empty strings.`);
          }
        });
      }

      // rules
      if (!concept.rules || typeof concept.rules !== 'object' || Array.isArray(concept.rules)) {
        errors.push('rules must be an object.');
      } else {
        const profile = DURATION_PROFILES[concept.rules.durationProfile];
        if (!profile) {
          errors.push(`rules.durationProfile must be one of: ${Object.keys(DURATION_PROFILES).join(', ')}.`);
        }

        const dur = concept.rules.targetDurationSeconds;
        if (typeof dur !== 'number' || !Number.isFinite(dur) || dur <= 0) {
          errors.push('rules.targetDurationSeconds must be a positive number.');
        } else if (profile && (dur < profile.min || dur > profile.max)) {
          errors.push(`rules.targetDurationSeconds (${dur}) out of range for ${concept.rules.durationProfile} [${profile.min}..${profile.max}].`);
        }

        if (Array.isArray(concept.competitors) && concept.competitors.reduce((n, c) => n + (c?.initialCount || 0), 0) > concept.rules.maxEntities) {
          errors.push('rules.maxEntities cannot accommodate the declared initial matchup.');
        }
        if (concept.rules.scoringVersion !== undefined && ![1,2].includes(concept.rules.scoringVersion) ||
            concept.rules.arenaRevision === 4 && concept.rules.scoringVersion === 1) {
          errors.push('V4 requires scoringVersion 2; legacy scoring is limited to pre-V4.');
        }
        if (concept.rules.arenaRevision !== undefined && ![2, 3, 4].includes(concept.rules.arenaRevision)) {
          errors.push('rules.arenaRevision must be 2, 3 or 4 when supplied.');
        }
        if (concept.rules.courseLayout !== undefined &&
            (concept.rules.courseLayout !== 'factory_run' || concept.mode !== 'multiplication_vs_speed' ||
             concept.rules.arenaRevision !== 4 || concept.rules.winCondition !== 'most_laps')) {
          errors.push('factory_run requires V4 multiplication_vs_speed with most_laps scoring.');
        }
        if (!VALID_WIN_CONDITIONS.includes(concept.rules.winCondition)) {
          errors.push(`rules.winCondition must be one of: ${VALID_WIN_CONDITIONS.join(', ')}.`);
        }

        if (!Number.isInteger(concept.rules.maxEntities) || concept.rules.maxEntities < 10 || concept.rules.maxEntities > 2000) {
          errors.push('rules.maxEntities must be an integer between 10 and 2000.');
        }

        if (!VALID_GRAVITY_MODES.includes(concept.rules.gravityMode)) {
          errors.push(`rules.gravityMode must be one of: ${VALID_GRAVITY_MODES.join(', ')}.`);
        }

        if (!VALID_GATE_MODES.includes(concept.rules.gateMode)) {
          errors.push(`rules.gateMode must be one of: ${VALID_GATE_MODES.join(', ')}.`);
        }

        const ct = concept.rules.comebackThreshold;
        if (ct !== null && (typeof ct !== 'number' || !Number.isFinite(ct) || ct <= 0 || ct > 1)) {
          errors.push('rules.comebackThreshold must be null or a number in (0, 1].');
        }
      }

      // payoff
      if (!concept.payoff || typeof concept.payoff !== 'object' || Array.isArray(concept.payoff)) {
        errors.push('payoff must be an object.');
      } else {
        if (!isNonEmptyString(concept.payoff.revealStyle)) {
          errors.push('payoff.revealStyle must be a non-empty string.');
        }
        if (!isNonEmptyString(concept.payoff.replayPrompt)) {
          errors.push('payoff.replayPrompt must be a non-empty string.');
        }
        if (!isNonEmptyString(concept.payoff.loopTransition)) {
          errors.push('payoff.loopTransition must be a non-empty string.');
        }
      }

      // seed
      if (typeof concept.seed !== 'number' || !Number.isInteger(concept.seed) || concept.seed < 0) {
        errors.push('seed must be a non-negative integer.');
      }

      const valid = errors.length === 0;
      if (!valid && options.throwOnError) {
        throw new Error(`ConceptSpec validation failed:\n- ${errors.join('\n- ')}`);
      }

      return { valid, errors, warnings, concept };
    }

    static validateOrThrow(rawConcept) {
      return ConceptSchema.validate(rawConcept, { throwOnError: true }).concept;
    }
  }

  if (typeof window !== 'undefined') {
    window.ConceptSchema = ConceptSchema;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { ConceptSchema };
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
