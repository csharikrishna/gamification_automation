// Mob Multiplier Rush — public GameAdapter entry point.
// Modes: "Can 1 Ball Beat 10,000?" VS Showdown (vs-mode.js) and "Pick the Right Gate" classic (classic-mode.js).
//
// This file holds the shared core: deterministic PRNG, theme palettes, lifecycle/contract methods and the
// render dispatcher. Mode logic, effects, audio mapping and renderers are prototype mix-ins in sibling files:
//   effects.js, audio-profile.js, vs-mode.js, classic-mode.js, renderers/{shared,vs,classic}-renderer.js
// Node requires and applies them below; the browser loads them as scripts after this one (see manifest.js).

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    const GameAdapter = require('../../core/contracts/game-adapter').GameAdapter;
    const api = factory(GameAdapter);
    const mixins = [
      './effects', './audio-profile', './vs-mode', './classic-mode',
      './renderers/shared-renderer', './renderers/vs-renderer', './renderers/classic-renderer'
    ];
    for (const m of mixins) api.MobMultiplierRushGame.mixin(require(m));
    module.exports = api;
  } else {
    root.MobMultiplierRushGame = factory(root.GameAdapter).MobMultiplierRushGame;
  }
})(typeof self !== 'undefined' ? self : this, function (GameAdapter) {
  'use strict';

  // Seeded Linear Congruential PRNG for 100% deterministic simulation
  class PRNG {
    constructor(seed = 1337) {
      this.s = (typeof seed === 'string') ? this._hashStr(seed) : (seed || 1337);
    }
    _hashStr(str) {
      let h = 0;
      for (let i = 0; i < str.length; i++) {
        h = ((h << 5) - h) + str.charCodeAt(i);
        h |= 0;
      }
      return Math.abs(h) || 1337;
    }
    random() {
      this.s = (this.s * 1664525 + 1013904223) % 4294967296;
      return this.s / 4294967296;
    }
    range(min, max) {
      return min + this.random() * (max - min);
    }
    rangeInt(min, max) {
      return Math.floor(this.range(min, max + 1));
    }
  }

  const THEME_PALETTES = {
    dark_arcade: {
      dark: true,
      bg: '#040711',
      bgGlow: '#0a1024',
      gridDot: 'rgba(255, 255, 255, 0.05)',
      trackBed: 'rgba(12, 18, 36, 0.78)',
      railBorder: '#00f0ff',
      railGlow: 'rgba(0, 240, 255, 0.40)',
      railInner: '#0284c7',
      cannonBody: '#1e293b',
      cannonBarrel: '#00f0ff',
      playerBall: '#00f0ff',
      playerBallGlow: 'rgba(0, 240, 255, 0.55)',
      playerBallSpec: '#ffffff',
      enemyBall: '#ef4444',
      enemyBallGlow: 'rgba(239, 68, 68, 0.55)',
      gateGoodBg: 'rgba(0, 240, 255, 0.18)',
      gateGoodBorder: '#00f0ff',
      gateBadBg: 'rgba(239, 68, 68, 0.22)',
      gateBadBorder: '#ef4444',
      vaultBg: 'rgba(24, 16, 36, 0.92)',
      vaultBorder: '#f59e0b',
      vaultGlow: 'rgba(245, 158, 11, 0.4)',
      cardBg: 'rgba(10, 14, 28, 0.94)',
      cardBorder: 'rgba(255, 255, 255, 0.14)',
      textMain: '#f8fafc',
      textMuted: '#94a3b8',
      accentCyan: '#00f0ff',
      accentPink: '#ff2a85',
      accentGold: '#f59e0b',
      accentGreen: '#10b981',
      accentRed: '#ef4444'
    },
    light_clean: {
      dark: false,
      bg: '#f4f7fb',
      bgGlow: '#e0e7ff',
      gridDot: 'rgba(0, 0, 0, 0.04)',
      trackBed: 'rgba(255, 255, 255, 0.88)',
      railBorder: '#0284c7',
      railGlow: 'rgba(2, 132, 199, 0.25)',
      railInner: '#38bdf8',
      cannonBody: '#334155',
      cannonBarrel: '#0284c7',
      playerBall: '#0284c7',
      playerBallGlow: 'rgba(2, 132, 199, 0.35)',
      playerBallSpec: '#ffffff',
      enemyBall: '#dc2626',
      enemyBallGlow: 'rgba(220, 38, 38, 0.35)',
      gateGoodBg: 'rgba(2, 132, 199, 0.15)',
      gateGoodBorder: '#0284c7',
      gateBadBg: 'rgba(220, 38, 38, 0.15)',
      gateBadBorder: '#dc2626',
      vaultBg: 'rgba(255, 255, 255, 0.96)',
      vaultBorder: '#d97706',
      vaultGlow: 'rgba(217, 119, 6, 0.25)',
      cardBg: '#ffffff',
      cardBorder: 'rgba(0, 0, 0, 0.09)',
      textMain: '#0f172a',
      textMuted: '#64748b',
      accentCyan: '#0284c7',
      accentPink: '#e11d48',
      accentGold: '#d97706',
      accentGreen: '#16a34a',
      accentRed: '#dc2626'
    }
  };

  class MobMultiplierRushGame extends (GameAdapter || class {}) {
    constructor(config = {}, seed = null) {
      super(config, seed);
      this.gameType = 'mob_multiplier_rush';
      this.type = 'mob_multiplier_rush';
      this.initialize(config, seed);
    }

    // Installs a mix-in's methods as non-enumerable prototype methods (same shape as class methods).
    static mixin(methods) {
      for (const [name, fn] of Object.entries(methods)) {
        Object.defineProperty(this.prototype, name, { value: fn, writable: true, configurable: true, enumerable: false });
      }
      return this;
    }

    initialize(config = {}, seed = null) {
      this.config = config || {};
      this.seed = seed ?? (this.config.seed ?? 1337);
      this.rng = new PRNG(this.seed);
      // Render-only RNG (screen shake). Kept separate so rendering never advances the simulation RNG:
      // a headless run and a rendered video of the same seed play out identically.
      this.fxRng = new PRNG((this.rng.s ^ 0x9e3779b9) >>> 0 || 7919);

      // Simulation clock
      this.simTime = 0;
      this.frameIndex = 0;
      this.matchDuration = this.config.durationSeconds ?? 16.0;
      this.finished = false;
      this.winner = null;
      this.finishTime = null;
      this.finishReason = null;

      // Mode: 'vs_race' (Dual Track Exponential vs Linear) vs 'classic' (Single Track Mob Control)
      const spec = this.config.gameSpecific || {};
      this.isVs = (
        this.config.mode === 'vs_race' ||
        this.config.mode === 'vs' ||
        this.config.isVs === true ||
        spec.mode === 'vs_race' ||
        spec.mode === 'vs'
      );

      // Theme
      const rawTheme = (this.config.theme || 'dark_arcade').toLowerCase();
      this.theme = (rawTheme === 'light' || rawTheme === 'light_clean') ? 'light_clean' : 'dark_arcade';

      // Canvas dimensions (1080x1920 portrait)
      this.width = 1080;
      this.height = 1920;

      // Screen Juice & Visual FX
      this.screenShake = 0;
      this.screenFlash = 0;
      this.confetti = [];
      this.particles = [];
      this.floatingTexts = [];

      // Metrics & Events
      this.events = [];
      this.audioEvents = [];
      this.score = 0;
      this.maxSwarmSize = 0;
      this.gatesCrossed = 0;
      this.enemiesDefeated = 0;

      // Lifecycle Timing
      this.stateAPeriod = 1.2;

      if (this.isVs) {
        this._initVsMode(spec);
      } else {
        this._initClassicMode(spec);
      }
    }

    step(dt) {
      this.update(dt);
    }

    update(dt) {
      this.simTime += dt;
      this.frameIndex++;

      // Decay screen shake & screen flash
      if (this.screenShake > 0) {
        this.screenShake = Math.max(0, this.screenShake - dt * 24);
      }
      if (this.screenFlash > 0) {
        this.screenFlash = Math.max(0, this.screenFlash - dt * 2.2);
      }

      // Update shared particles & confetti
      this._updateParticles(dt);
      this._updateConfetti(dt);

      if (this.isVs) {
        this._updateVsMode(dt);
      } else {
        this._updateClassicMode(dt);
      }
    }

    // =========================================================================
    // Universal GameAdapter Contract Methods
    // =========================================================================
    init(config) {
      this.initialize(config, this.seed);
    }

    reset() {
      this.initialize(this.config, this.seed);
    }

    getState() {
      return {
        simTime: this.simTime,
        frameIndex: this.frameIndex,
        isFinished: this.finished,
        finished: this.finished,
        winner: this.winner,
        score: this.score,
        swarmSize: this.isVs ? this.leftTrack.ballCount : this.playerBalls.length,
        maxSwarmSize: this.maxSwarmSize,
        vaultHp: this.isVs ? 0 : this.vaultHp,
        vaultMaxHp: this.isVs ? 0 : this.vaultMaxHp,
        gatesCrossed: this.gatesCrossed
      };
    }

    isGameOver() {
      return this.finished;
    }

    isFinished() {
      return this.finished;
    }

    observe() {
      return {
        simTime: this.simTime,
        frameIndex: this.frameIndex,
        isFinished: this.finished,
        finished: this.finished,
        score: this.score,
        swarmSize: this.isVs ? this.leftTrack.ballCount : this.playerBalls.length,
        vaultHp: this.isVs ? 0 : this.vaultHp,
        winner: this.winner,
        result: this.getResult()
      };
    }

    getScore() {
      return this.score;
    }

    getStats() {
      return {
        score: this.score,
        swarmSize: this.isVs ? this.leftTrack.ballCount : this.playerBalls.length,
        maxSwarmSize: this.maxSwarmSize,
        vaultHpRemaining: this.isVs ? 0 : this.vaultHp,
        gatesCrossed: this.gatesCrossed,
        enemiesDefeated: this.enemiesDefeated,
        simTime: this.simTime
      };
    }

    getEvents() {
      return this.events;
    }

    getResult() {
      if (this.isVs) {
        const left = this.winner?.leftFinal ?? this.leftTrack.ballCount;
        const right = this.winner?.rightFinal ?? this.rightTrack.ballCount;
        const side = this.winner?.side ?? (left === right ? 'draw' : left > right ? 'left' : 'right');
        return {
          gameType: 'mob_multiplier_rush',
          winner: side === 'draw' ? null : this.winner?.name ?? (side === 'left' ? 'EXPONENTIAL 1 BALL' : 'LINEAR 10,000'),
          winnerSide: side === 'draw' ? null : side,
          isDraw: side === 'draw',
          winningScore: Math.max(left, right), losingScore: Math.min(left, right),
          swarmSize: Math.max(left, right), leftFinal: left, rightFinal: right,
          maxSwarmSize: this.maxSwarmSize,
          finishTime: this.finishTime ?? this.simTime, isFinished: this.finished
        };
      }
      const winnerName = this.winner?.name || (this.vaultDestroyed ? 'SWARM VICTORY' : 'COMPLETED');
      return {
        gameType: 'mob_multiplier_rush',
        winner: winnerName,
        winningScore: this.score,
        swarmSize: this.playerBalls.length,
        maxSwarmSize: this.maxSwarmSize,
        finishTime: this.finishTime || this.simTime,
        isFinished: this.finished
      };
    }

    getAudioEvents() {
      return this.audioEvents;
    }

    destroy() {
      this.playerBalls = [];
      this.enemyBalls = [];
      this.vsBalls = [];
      this.particles = [];
      this.confetti = [];
      this.vaultChunks = [];
    }

    // =========================================================================
    // Rendering Engine (1080x1920 Vertical Canvas)
    // =========================================================================
    render(ctx, options = {}) {
      const activeTheme = (options.theme || this.theme || 'dark_arcade').toLowerCase();
      const pal = (activeTheme === 'light' || activeTheme === 'light_clean')
        ? THEME_PALETTES.light_clean
        : THEME_PALETTES.dark_arcade;

      ctx.save();
      ctx.clearRect(0, 0, this.width, this.height);

      // VS race draws its own minimal scene (renderers/vs-renderer.js): no shake, flash or overlay cards.
      if (this.isVs) {
        this._renderVs(ctx, pal);
        ctx.restore();
        return;
      }

      // Apply screen shake
      if (this.screenShake > 0) {
        const sx = (this.fxRng.random() - 0.5) * this.screenShake;
        const sy = (this.fxRng.random() - 0.5) * this.screenShake;
        ctx.translate(sx, sy);
      }

      // 1. Background
      this._renderBackground(ctx, pal);

      if (this.isVs) {
        this._renderVsScene(ctx, pal);
      } else {
        this._renderClassicScene(ctx, pal);
      }

      // Shared: Particles, Confetti, and Screen Flash
      this._renderParticles(ctx);
      this._renderConfetti(ctx);
      this._renderFloatingText(ctx);

      // Climax Flash
      if (this.screenFlash > 0) {
        ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(1.0, this.screenFlash)})`;
        ctx.fillRect(0, 0, this.width, this.height);
      }

      // Lifecycle Presentation Overlays
      if (this.simTime < this.stateAPeriod) {
        if (!this.isVs) {
          this._renderStateAOverlay(ctx, pal);
        } else {
          this._renderVsStateAOverlay(ctx, pal);
        }
      } else if (this.finished) {
        if (!this.isVs || this.simTime >= 14.5) {
          this._renderStateCOverlay(ctx, pal);
        }
      }

      ctx.restore();
    }
  }

  return { MobMultiplierRushGame, THEME_PALETTES };
});
