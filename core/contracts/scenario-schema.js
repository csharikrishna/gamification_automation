// Core Scenario Configuration Schema Validator
// Enforces structural integrity, parameter boundaries, duration profiles, and theme presets.

const DURATION_PROFILES = {
  QUICK: {
    id: 'QUICK',
    name: 'Quick Match',
    minDuration: 12,
    maxDuration: 15,
    defaultDuration: 13.5,
    recommendedGates: 6,
    defaultHPTiers: [5, 15, 45, 120, 300, 750],
    description: 'Fast-paced sprint optimized for mobile shorts and viral clips (12–15s).'
  },
  STANDARD: {
    id: 'STANDARD',
    name: 'Standard Championship',
    minDuration: 20,
    maxDuration: 30,
    defaultDuration: 22.0,
    recommendedGates: 6,
    defaultHPTiers: [16, 40, 95, 220, 480, 980],
    description: 'Tension-building duel with strategic comeback arcs (20–30s).'
  },
  EXTENDED: {
    id: 'EXTENDED',
    name: 'Extended Marathon',
    minDuration: 45,
    maxDuration: 60,
    defaultDuration: 48.0,
    recommendedGates: 8,
    defaultHPTiers: [20, 50, 120, 280, 650, 1500, 3500, 8000],
    description: 'High-stakes multi-tier endurance race with 8 barrier gates (45–60s).'
  }
};

const VALID_THEMES = ['dark_arcade', 'light_clean', 'dark', 'light', 'dark_midnight', 'dark_carbon', 'light_warm', 'light_mist'];

class ConfigValidator {
  static VALID_OPERATIONS = ['multiply', 'add', 'subtract', 'divide', 'fibonacci', 'factorial', 'power'];
  static DURATION_PROFILES = DURATION_PROFILES;
  static VALID_THEMES = VALID_THEMES;

  static validate(config) {
    const errors = [];
    const warnings = [];

    if (!config || typeof config !== 'object') {
      throw new Error('Config must be a valid JSON object');
    }

    if (!config.id) {
      config.id = 'simulation';
      warnings.push('Missing config.id; defaulting to "simulation"');
    } else if (typeof config.id !== 'string') {
      errors.push('Config validation failed: "id" must be a string identifier.');
    }

    // 1. Duration Profile Validation & Normalization
    if (config.durationProfile) {
      const profileKey = String(config.durationProfile).toUpperCase();
      const profile = DURATION_PROFILES[profileKey];
      if (!profile) {
        errors.push(`Invalid durationProfile "${config.durationProfile}". Supported: QUICK (12-15s), STANDARD (20-30s), EXTENDED (45-60s).`);
      } else {
        config.durationProfile = profileKey;
        if (config.durationSeconds === undefined) {
          config.durationSeconds = profile.defaultDuration;
        } else if (typeof config.durationSeconds === 'number') {
          if (config.durationSeconds < profile.minDuration || config.durationSeconds > profile.maxDuration) {
            errors.push(`durationSeconds (${config.durationSeconds}) out of range for ${profileKey} profile [${profile.minDuration}s - ${profile.maxDuration}s].`);
          }
        }
      }
    }

    const duration = config.durationSeconds ?? 16;
    if (typeof duration !== 'number' || duration <= 0) {
      errors.push(`Invalid durationSeconds: ${duration}. Must be positive number.`);
    }

    if (config.fps !== undefined && (typeof config.fps !== 'number' || config.fps <= 0)) {
      errors.push(`Invalid fps: ${config.fps}. Must be positive number.`);
    }

    // 2. Theme Preset Validation & Normalization
    if (config.theme !== undefined) {
      if (typeof config.theme !== 'string' || !(VALID_THEMES.includes(config.theme) || /^(dark|light)_h\d{1,3}$/.test(config.theme))) {
        errors.push(`Invalid theme: "${config.theme}". Supported: ${VALID_THEMES.join(', ')}.`);
      } else {
        // Normalize alias names
        if (config.theme === 'dark') config.theme = 'dark_arcade';
        if (config.theme === 'light') config.theme = 'light_clean';
      }
    }

    // 3. Random Seed Validation
    if (config.seed !== undefined && config.seed !== null) {
      if (typeof config.seed !== 'number' && typeof config.seed !== 'string') {
        errors.push(`Invalid seed: "${config.seed}". Must be a number or string.`);
      }
    }

    // 4. Game Type Validation
    const rawType = config.gameType || config.type || 'multi_race';
    let gameType = rawType;
    if (rawType === 'suika' || rawType === 'fruits_maker' || rawType === 'fruit_merge' || rawType === 'watermelon') gameType = 'suika_game';
    if (rawType === 'knife' || rawType === 'knifehit' || rawType === 'knife_hit_replica') gameType = 'knife_hit';
    if (rawType === 'mob' || rawType === 'mob_rush' || rawType === 'mob_control' || rawType === 'mob_multiplier_rush') gameType = 'mob_multiplier_rush';
    const supportedTypes = ['multi_race', 'multi_race_premium', 'mega_plinko', 'sumo_arena', 'brick_breaker', 'marble_run', 'canvas_tetris', 'suika_game', 'knife_hit', 'mob_multiplier_rush'];
    if (!supportedTypes.includes(gameType)) {
      errors.push(`Unsupported gameType "${rawType}". Supported: ${supportedTypes.join(', ')}.`);
    }

    if (gameType === 'multi_race' || gameType === 'multi_race_premium') {   // premium: same race format
      this._validateMultiRace(config, errors, warnings);
    } else if (gameType === 'canvas_tetris') {
      this._validateTetris(config, errors, warnings);
    } else if (gameType === 'suika_game') {
      this._validateSuika(config, errors, warnings);
    } else if (gameType === 'knife_hit') {
      this._validateKnifeHit(config, errors, warnings);
    } else if (gameType === 'mob_multiplier_rush') {
      this._validateMobMultiplierRush(config, errors, warnings);
    }

    // 5. Physics Profile Validation (Optional Overrides)
    if (config.physics && typeof config.physics === 'object') {
      const p = config.physics;
      if (p.gravity !== undefined && (typeof p.gravity !== 'number' || p.gravity <= 0)) {
        errors.push(`Invalid physics.gravity: ${p.gravity}. Must be a positive number.`);
      }
      if (p.restitution !== undefined && (typeof p.restitution !== 'number' || p.restitution < 0 || p.restitution > 1)) {
        errors.push(`Invalid physics.restitution: ${p.restitution}. Must be between 0.0 and 1.0.`);
      }
      if (p.friction !== undefined && (typeof p.friction !== 'number' || p.friction < 0 || p.friction > 1)) {
        errors.push(`Invalid physics.friction: ${p.friction}. Must be between 0.0 and 1.0.`);
      }
      if (p.substeps !== undefined && (typeof p.substeps !== 'number' || p.substeps < 1)) {
        errors.push(`Invalid physics.substeps: ${p.substeps}. Must be positive integer.`);
      }
    }

    // 6. Arena Geometry Validation (Optional Overrides)
    if (config.arena && typeof config.arena === 'object') {
      const a = config.arena;
      if (a.width !== undefined && (typeof a.width !== 'number' || a.width <= 0)) {
        errors.push(`Invalid arena.width: ${a.width}. Must be positive number.`);
      }
      if (a.height !== undefined && (typeof a.height !== 'number' || a.height <= 0)) {
        errors.push(`Invalid arena.height: ${a.height}. Must be positive number.`);
      }
    }

    if (errors.length > 0) {
      const err = new Error(`Configuration Validation Failed:\n- ${errors.join('\n- ')}`);
      err.errors = errors;
      err.warnings = warnings;
      throw err;
    }

    return {
      valid: true,
      config,
      warnings
    };
  }

  static _validateMultiRace(config, errors, warnings) {
    if (!config.lanes || typeof config.lanes !== 'object') {
      errors.push('Missing config.lanes object');
      return;
    }

    for (const side of ['left', 'right']) {
      const lane = config.lanes[side];
      if (!lane) {
        errors.push(`Missing lane configuration for side: ${side}`);
        continue;
      }

      // Team identity
      if (lane.name !== undefined && typeof lane.name !== 'string') {
        errors.push(`Invalid lane name for side ${side}. Must be a string.`);
      }

      if (lane.color !== undefined && (typeof lane.color !== 'string' || !lane.color.trim())) {
        errors.push(`Invalid lane color for side ${side}. Must be a non-empty color string.`);
      }

      const startBalls = lane.startBalls ?? (side === 'left' ? 1 : 12);
      if (typeof startBalls !== 'number' || startBalls <= 0) {
        errors.push(`Invalid startBalls (${startBalls}) for lane ${side}. Must be positive integer.`);
      }

      if (lane.stages && Array.isArray(lane.stages)) {
        for (let i = 0; i < lane.stages.length; i++) {
          const stage = lane.stages[i];
          const op = stage.type || 'multiply';
          if (!this.VALID_OPERATIONS.includes(op)) {
            errors.push(`Lane ${side} stage ${i} has unsupported operation: "${op}". Valid: ${this.VALID_OPERATIONS.join(', ')}`);
          }
          if (stage.value !== undefined && (typeof stage.value !== 'number' || isNaN(stage.value))) {
            errors.push(`Lane ${side} stage ${i} has invalid numeric value: ${stage.value}`);
          }
        }
      }
    }

    if (config.hpTiers) {
      if (!Array.isArray(config.hpTiers)) {
        errors.push('config.hpTiers must be an array of positive numbers');
      } else {
        config.hpTiers.forEach((hp, idx) => {
          if (typeof hp !== 'number' || hp <= 0 || isNaN(hp)) {
            errors.push(`Invalid hpTier at index ${idx}: ${hp}. Must be positive number.`);
          }
        });
      }
    }
  }

  static _validateTetris(config, errors, warnings) {
    if (config.targetLines !== undefined) {
      if (typeof config.targetLines !== 'number' || config.targetLines < 1 || config.targetLines > 100) {
        errors.push(`Invalid targetLines (${config.targetLines}). Must be an integer between 1 and 100.`);
      }
    }
    if (config.startingLevel !== undefined) {
      if (typeof config.startingLevel !== 'number' || config.startingLevel < 1 || config.startingLevel > 15) {
        errors.push(`Invalid startingLevel (${config.startingLevel}). Must be an integer between 1 and 15.`);
      }
    }
    if (config.garbageRows !== undefined) {
      if (typeof config.garbageRows !== 'number' || config.garbageRows < 0 || config.garbageRows > 12) {
        errors.push(`Invalid garbageRows (${config.garbageRows}). Must be an integer between 0 and 12.`);
      }
    }
    if (config.pace !== undefined) {
      if (typeof config.pace !== 'number' || config.pace < 1 || config.pace > 10) {
        errors.push(`Invalid pace (${config.pace}). Must be an integer between 1 and 10.`);
      }
    }
  }

  static _validateSuika(config, errors, warnings) {
    if (config.targetTier !== undefined) {
      const validTiers = ['cherry', 'strawberry', 'grape', 'orange', 'lemon', 'apple', 'pear', 'peach', 'pineapple', 'melon', 'watermelon'];
      if (typeof config.targetTier === 'number') {
        if (config.targetTier < 0 || config.targetTier > 10) {
          errors.push(`Invalid targetTier (${config.targetTier}). Must be an integer between 0 and 10.`);
        }
      } else if (typeof config.targetTier === 'string') {
        if (!validTiers.includes(config.targetTier.toLowerCase())) {
          errors.push(`Invalid targetTier ("${config.targetTier}"). Must be one of: ${validTiers.join(', ')}.`);
        }
      } else {
        errors.push('config.targetTier must be a number or string identifier.');
      }
    }

    if (config.targetScore !== undefined) {
      if (typeof config.targetScore !== 'number' || config.targetScore <= 0) {
        errors.push(`Invalid targetScore (${config.targetScore}). Must be a positive number.`);
      }
    }

    if (config.handicapFruits !== undefined) {
      if (typeof config.handicapFruits !== 'number' || config.handicapFruits < 0 || config.handicapFruits > 20) {
        errors.push(`Invalid handicapFruits (${config.handicapFruits}). Must be between 0 and 20.`);
      }
    }

    if (config.pace !== undefined) {
      if (typeof config.pace !== 'number' || config.pace < 1 || config.pace > 10) {
        errors.push(`Invalid pace (${config.pace}). Must be between 1 and 10.`);
      }
    }
  }

  static _validateKnifeHit(config, errors, warnings) {
    const spec = config.gameSpecific || {};

    const targetKnives = spec.targetKnives ?? config.targetKnives;
    if (targetKnives !== undefined) {
      if (typeof targetKnives !== 'number' || targetKnives < 1 || targetKnives > 40) {
        errors.push(`Invalid targetKnives (${targetKnives}). Must be an integer between 1 and 40.`);
      }
    }

    const hazardKnives = spec.hazardKnives ?? config.hazardKnives;
    if (hazardKnives !== undefined) {
      if (typeof hazardKnives !== 'number' || hazardKnives < 0 || hazardKnives > 10) {
        errors.push(`Invalid hazardKnives (${hazardKnives}). Must be between 0 and 10.`);
      }
    }

    const spinProfile = spec.spinProfile ?? config.spinProfile;
    if (spinProfile !== undefined) {
      const validProfiles = ['constant', 'wave', 'reversal'];
      if (!validProfiles.includes(spinProfile)) {
        errors.push(`Invalid spinProfile "${spinProfile}". Supported: ${validProfiles.join(', ')}.`);
      }
    }

    const baseSpinSpeed = spec.baseSpinSpeed ?? config.baseSpinSpeed;
    if (baseSpinSpeed !== undefined) {
      if (typeof baseSpinSpeed !== 'number' || baseSpinSpeed <= 0 || baseSpinSpeed > 10) {
        errors.push(`Invalid baseSpinSpeed (${baseSpinSpeed}). Must be between 0.1 and 10.0 rad/s.`);
      }
    }
  }

  static _validateMobMultiplierRush(config, errors, warnings) {
    const spec = config.gameSpecific || {};

    const vaultHp = spec.vaultHp ?? config.vaultHp;
    if (vaultHp !== undefined) {
      if (typeof vaultHp !== 'number' || vaultHp < 10 || vaultHp > 5000) {
        errors.push(`Invalid vaultHp (${vaultHp}). Must be an integer between 10 and 5000.`);
      }
    }

    const fireInterval = spec.fireInterval ?? config.fireInterval;
    if (fireInterval !== undefined) {
      if (typeof fireInterval !== 'number' || fireInterval < 0.02 || fireInterval > 1.0) {
        errors.push(`Invalid fireInterval (${fireInterval}). Must be between 0.02s and 1.0s.`);
      }
    }
  }
}

if (typeof window !== 'undefined') {
  window.ConfigValidator = ConfigValidator;
  window.DURATION_PROFILES = DURATION_PROFILES;
  window.VALID_THEMES = VALID_THEMES;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    ConfigValidator,
    DURATION_PROFILES,
    VALID_THEMES
  };
}
