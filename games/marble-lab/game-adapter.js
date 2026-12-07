// Marble Lab GameAdapter Implementation
// Conforms to core/contracts/game-adapter.js and docs/evolution/INTERFACE_CONTRACTS.md

(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.MarbleLabAdapter = api.MarbleLabAdapter;
  }
})(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';

  const _GameAdapter = typeof GameAdapter !== 'undefined'
    ? GameAdapter
    : (typeof require !== 'undefined' ? require('../../core/contracts/game-adapter').GameAdapter : class {});

  const _Simulation = typeof MarbleLabSimulation !== 'undefined'
    ? MarbleLabSimulation
    : (typeof require !== 'undefined' ? require('./engine/simulation').MarbleLabSimulation : null);

  function resolveRendererClass() {
    if (typeof MarbleLabRenderer !== 'undefined') return MarbleLabRenderer;
    if (root && root.MarbleLabRenderer) return root.MarbleLabRenderer;
    if (typeof require !== 'undefined') {
      try {
        const mod = require('./rendering/renderer');
        return mod.MarbleLabRenderer || mod.default || mod;
      } catch (e) {
        return null;
      }
    }
    return null;
  }

  const DEFAULT_ARENA_WIDTH = 1080;
  const DEFAULT_ARENA_HEIGHT = 1920;
  const FALLBACK_COLORS = Object.freeze({
    background: '#090d16',
    peg: '#475569',
    barrier: '#ef4444',
    ball: '#ffffff'
  });

  const RICH_TO_AUDIO_MAP = {
    barrier_hit: 'bounce',
    shield_block: 'bounce',
    elimination: 'tally',
    comeback_trigger: 'multiplication',
    gravity_shift: 'tension',
    barrier_break: 'gate',
    near_miss: 'tension'
  };

  class MarbleLabAdapter extends _GameAdapter {
    constructor(config = {}, seed = null) {
      super(config, seed);
      this.gameType = 'marble_lab';
      this.type = 'marble_lab';
      if (!this.engine) {
        this.initialize(config || {}, this.seed);
      }
    }

    initialize(config = {}, seed = null) {
      super.initialize(config || {}, seed);
      const SimClass = _Simulation || (typeof MarbleLabSimulation !== 'undefined' ? MarbleLabSimulation : null);
      if (!SimClass) throw new Error('MarbleLabSimulation not found for MarbleLabAdapter');

      // The CLI passes a ConceptSpec inside an adapter envelope; presets pass it flat.
      // Explicit adapter overrides win, including nested rule overrides.
      const concept = config.conceptSpec || config.concept || {};
      const mergedConfig = Object.assign({}, concept, config, {
        rules: Object.assign({}, concept.rules || {}, config.rules || {}),
        seed: this.seed
      });
      this.concept = Object.assign({}, concept, {
        id: mergedConfig.id,
        channelIdentity: mergedConfig.channelIdentity || 'The Marble Lab',
        openingHook: mergedConfig.openingHook,
        curiosityQuestion: mergedConfig.curiosityQuestion,
        premise: mergedConfig.premise,
        competitors: mergedConfig.competitors,
        rules: mergedConfig.rules,
        payoff: mergedConfig.payoff,
        mode: mergedConfig.mode
      });
      this.engine = new SimClass(mergedConfig);
      this.events = this.engine.events;
      this.renderer = null;
      this.finished = this.engine.isFinished;
      this.result = this.engine.result;
    }

    step(deltaTime = 1 / 60) {
      super.step(deltaTime);
      this.engine.step(deltaTime);
      this.finished = this.engine.isFinished;
      this.result = this.engine.result;
      this.events = this.engine.events;
    }

    observe() {
      const state = this.engine.observe();
      // Canonical presentation contract. Never infer the score from a ball count:
      // races, survival and destruction have different scoring rules.
      const competitors = state.teams.map(team => ({
        ...team,
        count: team.metric,
        score: team.metric,
        eliminated: state.winCondition === 'last_standing' && team.activeCount === 0
      }));
      return {
        ...state,
        concept: this.concept,
        competitors,
        finished: state.isFinished,
        winner: state.result ? state.result.winnerId : null
      };
    }

    getEvents() {
      return this.engine.events;
    }

    getAudioEvents() {
      const AUDIO_TYPES = _GameAdapter.AUDIO_EVENT_TYPES || new Set(['bounce', 'gate', 'multiplication', 'tally', 'finish', 'tension', 'intro', 'lead']);
      const evts = this.getEvents() || [];
      const out = [];
      for (let i = 0; i < evts.length; i++) {
        const e = evts[i];
        if (!e) continue;
        if (AUDIO_TYPES.has(e.type)) {
          out.push(e);
        } else if (RICH_TO_AUDIO_MAP[e.type]) {
          out.push(Object.assign({}, e, {
            type: RICH_TO_AUDIO_MAP[e.type],
            originalType: e.type
          }));
        }
      }
      return out;
    }

    isFinished() {
      return this.engine.isFinished;
    }

    getResult() {
      return this.engine.result;
    }

    getReplay() {
      return {
        gameType: 'marble_lab',
        mode: this.engine.mode,
        seed: this.seed,
        config: this.config,
        totalFrames: this.engine.frameIndex,
        durationSeconds: Number(this.engine.simTime.toFixed(4)),
        result: this.getResult(),
        events: this.engine.events
      };
    }

    getRenderDiagnostics() {
      if (!this.renderer) return null;
      if (typeof this.renderer.getDiagnostics === 'function') {
        return this.renderer.getDiagnostics();
      }
      if (typeof this.renderer.getStats === 'function') {
        return this.renderer.getStats();
      }
      return null;
    }

    setTheme(theme) {
      this.theme = theme;
      if (this.config) this.config.theme = theme;
      if (this.renderer && typeof this.renderer.setTheme === 'function') {
        this.renderer.setTheme(theme);
      }
    }

    render(ctx, opts = {}) {
      if (!ctx) return;
      const RendererClass = resolveRendererClass();
      if (RendererClass) {
        if (!this.renderer) {
          this.renderer = new RendererClass(Object.assign({ theme: this.theme, fxSeed: this.seed }, opts));
        }
        const state = this.observe();
        state.events = this.getEvents();
        if (typeof this.renderer.render === 'function') {
          this.renderer.render(ctx, state, opts);
          return;
        }
      }

      if (opts.requirePremium) throw new Error('MarbleLabRenderer is required for production');
      // Minimal deterministic fallback renderer when MarbleLabRenderer is not loaded
      const state = this.observe();
      const w = state.arena ? state.arena.width : DEFAULT_ARENA_WIDTH;
      const h = state.arena ? state.arena.height : DEFAULT_ARENA_HEIGHT;
      ctx.save();
      ctx.fillStyle = FALLBACK_COLORS.background;
      ctx.fillRect(0, 0, w, h);

      if (state.obstacles) {
        for (let i = 0; i < state.obstacles.length; i++) {
          const obs = state.obstacles[i];
          if (obs.kind === 'peg') {
            ctx.fillStyle = FALLBACK_COLORS.peg;
            ctx.beginPath();
            ctx.arc(obs.x, obs.y, obs.radius, 0, Math.PI * 2);
            ctx.fill();
          } else if (obs.kind === 'barrier' && !obs.broken) {
            ctx.fillStyle = FALLBACK_COLORS.barrier;
            ctx.fillRect(obs.x - obs.width * 0.5, obs.y - obs.height * 0.5, obs.width, obs.height);
          }
        }
      }

      if (state.balls) {
        for (let i = 0; i < state.balls.length; i++) {
          const b = state.balls[i];
          ctx.fillStyle = b.color || FALLBACK_COLORS.ball;
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    destroy() {
      super.destroy();
      if (this.renderer && typeof this.renderer.reset === 'function') {
        this.renderer.reset();
      }
      this.renderer = null;
      if (this.engine && this.engine.pool) {
        this.engine.pool.reset();
      }
    }
  }

  return { MarbleLabAdapter };
});
