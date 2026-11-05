// Multiplying Ball Race - Scenario Service & AI Generator Interface
// Prepares the engine for external idea-generation and automated scenario production.
// Implements validation, deterministic headless simulation, structured event extraction,
// and automated renderer handoff.

const { ConfigValidator, DURATION_PROFILES, VALID_THEMES } = require('../../../core/contracts/scenario-schema');
const { SimulationEngine } = require('../engine/simulation');
const { renderVideo } = require('../../../core/production/render-manager');

class ScenarioService {
  /**
   * 1. Validate scenario configuration.
   * Throws Error with array of descriptive messages if invalid.
   */
  static validateScenario(rawConfig) {
    return ConfigValidator.validate(rawConfig);
  }

  /**
   * 2. Run deterministic headless simulation.
   * Executes match at 60 FPS without rendering overhead, returning bit-exact result
   * and clean event telemetry for external AI review and verification.
   * 
   * @param {Object} config - Validated scenario configuration.
   * @param {Object} [options] - Simulation execution options (seed override, maxDuration).
   * @returns {Object} Simulation package with result and event telemetry.
   */
  static async simulateScenario(config, options = {}) {
    // 1. Validate & normalize config
    const validated = ConfigValidator.validate(config);
    const finalConfig = {
      ...validated.config,
      seed: options.seed !== undefined ? options.seed : validated.config.seed
    };

    // 2. Initialize deterministic physics engine
    const engine = new SimulationEngine(finalConfig);

    // 3. Step physics until match decision or time boundary
    const dt = 1 / (finalConfig.fps || 60);
    while (!engine.isFinished) {
      engine.update(dt);
    }

    // 4. Extract authoritative result
    const winner = engine.winner;
    const leftLane = engine.lanes.left;
    const rightLane = engine.lanes.right;

    let result = null;
    if (winner) {
      const isDraw = !!winner.isDraw || winner.side === 'draw';
      let decidingReason = '';
      if (isDraw) {
        decidingReason = 'SIMULTANEOUS FINISH IN RESERVOIR';
      } else if (typeof winner.finishTime === 'number' && !winner.isTimeout) {
        decidingReason = `SMASHED ALL ${engine.numStages} GATES FIRST IN ${winner.finishTime.toFixed(1)}s`;
      } else {
        decidingReason = `MOST MARBLES AT FINISH (${Math.max(leftLane.exactScore, rightLane.exactScore).toLocaleString()} vs ${Math.min(leftLane.exactScore, rightLane.exactScore).toLocaleString()})`;
      }

      result = {
        winner: winner.name,
        winnerSide: winner.side,
        winnerColor: winner.color,
        isDraw,
        winningScore: winner.winningScore ?? Math.max(leftLane.exactScore, rightLane.exactScore),
        losingScore: winner.losingScore ?? Math.min(leftLane.exactScore, rightLane.exactScore),
        finishTime: winner.finishTime ?? Number(engine.simTime.toFixed(3)),
        decidingReason,
        finalPopulations: {
          left: {
            physical: leftLane.balls.filter(b => !b._dead).length,
            mathematical: leftLane.exactScore
          },
          right: {
            physical: rightLane.balls.filter(b => !b._dead).length,
            mathematical: rightLane.exactScore
          }
        }
      };
    }

    // 5. Build clean, structured event summary
    const eventSummary = [];
    for (const ev of engine.events) {
      if (ev.type === 'gate' || ev.type === 'finish' || ev.type === 'multiplier' || ev.type === 'inflection') {
        eventSummary.push({
          time: Number(ev.time.toFixed(3)),
          frame: ev.frame,
          type: ev.type,
          lane: ev.side || ev.lane || 'neutral',
          description: ev.description || `${ev.type.toUpperCase()} on ${ev.side || 'lane'}`,
          details: { ...ev }
        });
      }
    }

    return {
      success: true,
      id: finalConfig.id,
      seed: finalConfig.seed,
      durationProfile: finalConfig.durationProfile || 'CUSTOM',
      durationSeconds: Number(engine.simTime.toFixed(3)),
      totalFrames: engine.frameIndex,
      result,
      eventSummary,
      metrics: engine.getMetrics(),
      config: finalConfig
    };
  }

  /**
   * 3. Pass validated scenario to Universal Video Renderer.
   * Produces final broadcast MP4 video with GPU acceleration and synchronized audio.
   */
  static async renderScenario(configOrSimResult, outputOptions = {}) {
    const config = configOrSimResult.config ? configOrSimResult.config : configOrSimResult;
    const validated = ConfigValidator.validate(config);

    const renderOpts = {
      config: validated.config,
      output: outputOptions.output || `output/${validated.config.id}.mp4`,
      fps: outputOptions.fps || validated.config.fps || 60,
      duration: outputOptions.duration || validated.config.durationSeconds,
      theme: outputOptions.theme || validated.config.theme || 'dark_arcade',
      quality: outputOptions.quality || 0.82
    };

    return await renderVideo(renderOpts);
  }

  /**
   * 4. Helper for AI idea generators: constructs a validated scenario definition.
   */
  static createScenario(spec = {}) {
    const profileKey = (spec.durationProfile || 'STANDARD').toUpperCase();
    const profile = DURATION_PROFILES[profileKey] || DURATION_PROFILES.STANDARD;

    const numGates = spec.gates || profile.recommendedGates;
    const hpTiers = spec.hpTiers || profile.defaultHPTiers.slice(0, numGates);

    const scenario = {
      id: spec.id || `ai_scenario_${Date.now()}`,
      title: spec.title || 'PURPLE VS GREEN',
      subtitle: spec.subtitle || '',
      gameType: 'multi_race',
      durationProfile: profileKey,
      durationSeconds: spec.durationSeconds || profile.defaultDuration,
      fps: spec.fps || 60,
      seed: spec.seed !== undefined ? spec.seed : Math.floor(Math.random() * 1000000),
      theme: spec.theme || 'dark_arcade',
      hpTiers,
      lanes: {
        left: {
          name: spec.leftTeam?.name || 'PURPLE',
          color: spec.leftTeam?.color || '#cb72ff',
          accentColor: spec.leftTeam?.accentColor || '#f59aff',
          startBalls: spec.leftTeam?.startBalls || 1,
          stages: spec.leftTeam?.stages || Array(numGates).fill(0).map((_, i) => ({
            type: 'multiply',
            value: 2,
            targetNumber: hpTiers[i],
            label: String(hpTiers[i])
          }))
        },
        right: {
          name: spec.rightTeam?.name || 'GREEN',
          color: spec.rightTeam?.color || '#79ef43',
          accentColor: spec.rightTeam?.accentColor || '#a2ff75',
          startBalls: spec.rightTeam?.startBalls || 1,
          stages: spec.rightTeam?.stages || Array(numGates).fill(0).map((_, i) => ({
            type: 'multiply',
            value: 2,
            targetNumber: hpTiers[i],
            label: String(hpTiers[i])
          }))
        }
      }
    };

    // Validate generated scenario
    return ConfigValidator.validate(scenario).config;
  }

  static getDurationProfiles() {
    return DURATION_PROFILES;
  }

  static getSupportedThemes() {
    return VALID_THEMES;
  }

  static getSupportedOperations() {
    return ConfigValidator.VALID_OPERATIONS;
  }
}

if (typeof window !== 'undefined') {
  window.ScenarioService = ScenarioService;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { ScenarioService };
}
