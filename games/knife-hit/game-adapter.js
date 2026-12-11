// Universal GameAdapter for Knife Hit / Spinning Target Pin
// Implements 1080x1920 portrait canvas rendering, deterministic physics,
// rotating target logs with sinusoidal and reversal profiles, precision knife embedding,
// bonus apple slicing, particle explosions, autonomous trick-shot AI, and States A/B/C.

(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define(['../../core/contracts/game-adapter','./rendering/game-art'], (adapter, createArt) => factory(adapter.GameAdapter || adapter, createArt));
  } else if (typeof module === 'object' && module.exports) {
    const GameAdapter = require('../../core/contracts/game-adapter').GameAdapter;
    module.exports = factory(GameAdapter, require('./rendering/game-art'));
  } else {
    root.KnifeHitBurstGame = factory(root.GameAdapter, root.createKnifeHitArt).KnifeHitBurstGame;
  }
})(typeof self !== 'undefined' ? self : this, function (GameAdapter, createArt) {
  'use strict';

  // Seeded Linear Congruential PRNG for deterministic simulation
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
      bg: '#0a0d18',
      bgGlow: '#121832',
      gridDot: 'rgba(255, 255, 255, 0.05)',
      logBark: '#3d2514',
      logWood: '#825329',
      logRings: '#5c3a1d',
      logCore: '#2e1c0e',
      logGlow: 'rgba(255, 170, 50, 0.25)',
      bladeFill: '#e2e8f0',
      bladeHighlight: '#ffffff',
      bladeDark: '#94a3b8',
      handle: '#1e293b',
      guard: '#d97706',
      cardBg: 'rgba(16, 22, 42, 0.94)',
      cardBorder: 'rgba(255, 255, 255, 0.12)',
      textMain: '#f8fafc',
      textMuted: '#94a3b8',
      accentCyan: '#00f0ff',
      accentGold: '#f59e0b',
      accentGreen: '#10b981',
      accentRed: '#ef4444'
    },
    light_clean: {
      dark: false,
      bg: '#f8fafc',
      bgGlow: '#e2e8f0',
      gridDot: 'rgba(0, 0, 0, 0.04)',
      logBark: '#573318',
      logWood: '#b47b48',
      logRings: '#8f5d30',
      logCore: '#4a2c14',
      logGlow: 'rgba(180, 123, 72, 0.2)',
      bladeFill: '#f1f5f9',
      bladeHighlight: '#ffffff',
      bladeDark: '#cbd5e1',
      handle: '#334155',
      guard: '#b45309',
      cardBg: '#ffffff',
      cardBorder: 'rgba(0, 0, 0, 0.08)',
      textMain: '#0f172a',
      textMuted: '#64748b',
      accentCyan: '#0284c7',
      accentGold: '#d97706',
      accentGreen: '#16a34a',
      accentRed: '#dc2626'
    }
  };

  if (typeof createArt !== 'function') throw new Error('createKnifeHitArt missing');
  const art = createArt({ THEME_PALETTES });

  class KnifeHitBurstGame extends (GameAdapter || class {}) {
    constructor(config = {}, seed = null) {
      super(config, seed);
      this.gameType = 'knife_hit';
      this.type = 'knife_hit';
      this.initialize(config, seed);
    }

    initialize(config = {}, seed = null) {
      this.config = config || {};
      this.seed = seed ?? (this.config.seed ?? 1337);
      this.rng = new PRNG(this.seed);

      // Simulation clock
      this.simTime = 0;
      this.frameIndex = 0;
      this.matchDuration = this.config.durationSeconds ?? 20.0;
      this.finished = false;
      this.winner = null;
      this.finishTime = null;
      this.finishReason = null;

      // Theme
      const rawTheme = (this.config.theme || 'dark_arcade').toLowerCase();
      this.theme = (rawTheme === 'light' || rawTheme === 'light_clean') ? 'light_clean' : 'dark_arcade';

      // Canvas dimensions (1080x1920 vertical)
      this.width = 1080;
      this.height = 1920;

      // Target Log Geometry & Kinematics
      this.targetX = 540;
      this.targetY = 620;
      this.targetRadius = this.config.targetRadius || 170;
      this.targetAngle = 0;
      this.targetRecoilY = 0;
      this.targetRecoilVel = 0;

      // Spin Kinematics
      const gameSpec = this.config.gameSpecific || {};
      this.spinProfile = gameSpec.spinProfile || this.config.spinProfile || 'wave'; // 'constant', 'wave', 'reversal'
      this.baseSpinSpeed = gameSpec.baseSpinSpeed || this.config.baseSpinSpeed || 1.85; // rad/s
      this.spinAmp = gameSpec.spinAmp || this.config.spinAmp || 1.1; // wave amplitude
      this.spinFreq = gameSpec.spinFreq || this.config.spinFreq || 0.8; // wave frequency
      this.reversalInterval = gameSpec.reversalInterval || this.config.reversalInterval || 4.2; // seconds between direction flip
      this.currentSpinDirection = 1;
      this.lastReversalTime = 0;

      // Knife Throwing & Ammo State
      this.totalKnives = gameSpec.targetKnives || this.config.targetKnives || 12;
      this.knivesRemaining = this.totalKnives;
      this.knivesLanded = 0;
      this.knifeRestX = 540;
      this.knifeRestY = 1600;
      this.knifeSpeed = gameSpec.knifeSpeed || this.config.knifeSpeed || 2800; // px/s
      this.knifeSafetyMargin = gameSpec.safetyMargin || this.config.safetyMargin || 0.22; // radians (~12.6 deg)
      this.throwCadence = gameSpec.throwCadence || this.config.throwCadence || 1.15; // seconds between planned throws

      // Active in-flight knife: null or { x, y, vy, angle }
      this.activeKnife = null;
      this.nextThrowTimer = 0.8; // initial wait before first throw

      // Embedded Knives on Log: array of { relAngle, length, color, isHazard }
      this.embeddedKnives = [];

      // Apples on Log: array of { relAngle, sliced, sliceTimer }
      this.apples = [];

      // Deflected / Bouncing Knives (on collision or miss): array of { x, y, vx, vy, rot, rotSpeed }
      this.deflectedKnives = [];

      // Fractured Log Chunks for State C Shatter: array of { x, y, vx, vy, rot, rotSpeed, poly }
      this.logChunks = [];
      this.logShattered = false;

      // Visual particle effects: splinters, sparks, apple juice
      this.particles = [];
      this.floatingTexts = [];

      // Audio & Event Logging
      this.events = [];
      this.audioEvents = [];
      this.score = 0;
      this.applesSliced = 0;

      // Presentation Lifecycle: State A (0 - 1.2s), State B (1.2s - finish), State C (finish)
      this.stateAPeriod = 1.2;

      // Pre-seed hazard knives and apples from scenario config
      this._setupInitialLogState(gameSpec);
    }

    _setupInitialLogState(gameSpec) {
      const hazardCount = gameSpec.hazardKnives ?? this.config.hazardKnives ?? 0;
      if (hazardCount > 0) {
        const step = (Math.PI * 2) / (hazardCount + 1);
        for (let i = 0; i < hazardCount; i++) {
          const angle = (i * step) + this.rng.range(0.1, 0.4);
          this.embeddedKnives.push({
            relAngle: angle % (Math.PI * 2),
            isHazard: true,
            embedDepth: 22
          });
        }
      }

      const appleCount = gameSpec.appleCount ?? this.config.appleCount ?? 2;
      for (let i = 0; i < appleCount; i++) {
        // Place apples in unoccupied angular sectors
        const appleAngle = this.rng.range(0, Math.PI * 2);
        this.apples.push({
          relAngle: appleAngle,
          sliced: false,
          sliceTimer: 0
        });
      }
    }

    step(dt) {
      this.update(dt);
    }

    update(dt) {
      if (this.finished && this.logShattered) {
        // Let physics settle and particles fade during State C
        this.simTime += dt;
        this.frameIndex++;
        this._updateParticles(dt);
        this._updateChunks(dt);
        return;
      }

      this.simTime += dt;
      this.frameIndex++;

      // 1. Calculate Target Log Angular Velocity
      let omega = this.baseSpinSpeed;
      if (this.spinProfile === 'wave') {
        omega = this.baseSpinSpeed + this.spinAmp * Math.sin(this.spinFreq * this.simTime * Math.PI * 2);
      } else if (this.spinProfile === 'reversal') {
        if (this.simTime - this.lastReversalTime >= this.reversalInterval) {
          this.lastReversalTime = this.simTime;
          this.currentSpinDirection *= -1;
        }
        omega = this.baseSpinSpeed * this.currentSpinDirection;
      }

      this.targetAngle = (this.targetAngle + omega * dt) % (Math.PI * 2);
      if (this.targetAngle < 0) this.targetAngle += Math.PI * 2;

      // Target Recoil spring physics (on knife impact)
      if (this.targetRecoilY !== 0 || this.targetRecoilVel !== 0) {
        const k = 220; // spring stiffness
        const d = 16;  // damping
        const force = -k * this.targetRecoilY - d * this.targetRecoilVel;
        this.targetRecoilVel += force * dt;
        this.targetRecoilY += this.targetRecoilVel * dt;
        if (Math.abs(this.targetRecoilY) < 0.2 && Math.abs(this.targetRecoilVel) < 0.2) {
          this.targetRecoilY = 0;
          this.targetRecoilVel = 0;
        }
      }

      // 2. Autonomous Trick-Shot AI Logic
      if (this.simTime >= this.stateAPeriod && !this.activeKnife && this.knivesRemaining > 0 && !this.finished) {
        this.nextThrowTimer -= dt;
        if (this.nextThrowTimer <= 0) {
          const shouldThrow = this._evaluateAutonomousThrowOpportunity(dt);
          if (shouldThrow) {
            this._launchKnife();
          }
        }
      }

      // 3. Update In-Flight Active Knife
      if (this.activeKnife) {
        this.activeKnife.y -= this.knifeSpeed * dt;

        // Check impact with log perimeter
        // Bottom point of log is at targetY + targetRecoilY + targetRadius
        const targetImpactY = this.targetY + this.targetRecoilY + this.targetRadius;

        if (this.activeKnife.y <= targetImpactY) {
          this._handleKnifeImpact();
        }
      }

      // 4. Update Deflected Knives
      for (let i = this.deflectedKnives.length - 1; i >= 0; i--) {
        const k = this.deflectedKnives[i];
        k.x += k.vx * dt;
        k.y += k.vy * dt;
        k.vy += 1800 * dt; // gravity
        k.rot += k.rotSpeed * dt;
        if (k.y > 2100 || k.x < -200 || k.x > 1280) {
          this.deflectedKnives.splice(i, 1);
        }
      }

      // 5. Update Particles & Floating Text
      this._updateParticles(dt);
      this._updateChunks(dt);

      // 6. Check Match Completion
      if (!this.finished) {
        if (this.knivesLanded >= this.totalKnives) {
          this._triggerShatterVictory();
        } else if (this.simTime >= this.matchDuration) {
          this.finished = true;
          this.finishTime = this.simTime;
          this.finishReason = 'TIME_LIMIT_REACHED';
          this.winner = {
            name: 'CHALLENGER',
            score: this.score,
            knivesLanded: this.knivesLanded,
            applesSliced: this.applesSliced,
            isComplete: false
          };
          this._emitAudio('finish', 1.0, 1.0);
        }
      }
    }

    _evaluateAutonomousThrowOpportunity(dt) {
      // Flight distance from current rest point to log bottom:
      const flightDistance = this.knifeRestY - (this.targetY + this.targetRadius);
      const flightTime = flightDistance / this.knifeSpeed;

      // Predict target angle at estimated arrival time:
      const predictedTargetAngle = (this.targetAngle + (this.baseSpinSpeed * flightTime)) % (Math.PI * 2);

      // The knife always strikes at the bottom vertical position: theta = PI/2 in canvas space
      const impactScreenAngle = Math.PI / 2;

      // Relative angle on log when knife arrives:
      // screenAngle = targetAngle + relAngle => relAngle = screenAngle - targetAngle
      let predictedRelAngle = (impactScreenAngle - predictedTargetAngle) % (Math.PI * 2);
      if (predictedRelAngle < 0) predictedRelAngle += Math.PI * 2;

      // Check clearance with all existing embedded knives
      for (const k of this.embeddedKnives) {
        let diff = Math.abs(predictedRelAngle - k.relAngle);
        if (diff > Math.PI) diff = (Math.PI * 2) - diff;
        if (diff < this.knifeSafetyMargin) {
          // Dangerous collision predicted! Wait for a safe rotation angle
          return false;
        }
      }

      return true;
    }

    _launchKnife() {
      this.activeKnife = {
        x: this.knifeRestX,
        y: this.knifeRestY,
        vy: -this.knifeSpeed
      };
      this.knivesRemaining--;
      this.nextThrowTimer = this.throwCadence;

      this._emitAudio('bounce', 320, 0.08, 0.7); // Knife throw whoosh
    }

    _handleKnifeImpact() {
      const impactScreenAngle = Math.PI / 2;
      let relAngle = (impactScreenAngle - this.targetAngle) % (Math.PI * 2);
      if (relAngle < 0) relAngle += Math.PI * 2;

      // Check collision with existing knives
      let hasClashed = false;
      for (const k of this.embeddedKnives) {
        let diff = Math.abs(relAngle - k.relAngle);
        if (diff > Math.PI) diff = (Math.PI * 2) - diff;
        if (diff < this.knifeSafetyMargin) {
          hasClashed = true;
          break;
        }
      }

      if (hasClashed) {
        // Knife-on-knife deflection!
        const deflectDir = this.rng.random() > 0.5 ? 1 : -1;
        this.deflectedKnives.push({
          x: this.knifeRestX,
          y: this.targetY + this.targetRadius,
          vx: deflectDir * this.rng.range(380, 650),
          vy: this.rng.range(300, 600),
          rot: 0,
          rotSpeed: deflectDir * this.rng.range(12, 24)
        });

        // Deflection sparks
        for (let i = 0; i < 24; i++) {
          this.particles.push({
            x: this.knifeRestX,
            y: this.targetY + this.targetRadius,
            vx: this.rng.range(-400, 400),
            vy: this.rng.range(-200, 500),
            color: this.rng.random() > 0.4 ? '#f59e0b' : '#ffffff',
            radius: this.rng.range(2, 5),
            life: 0.6,
            maxLife: 0.6
          });
        }

        this._emitAudio('tally', 1400, 0.35, 2.0); // Metallic spark clang
        this.activeKnife = null;
        return;
      }

      // Safe embed! Embed knife into log
      this.embeddedKnives.push({
        relAngle: relAngle,
        isHazard: false,
        embedDepth: 24
      });

      this.knivesLanded++;
      this.score += 10;
      this.activeKnife = null;

      // Recoil impulse on target
      this.targetRecoilVel = 140;

      // Wood splinters burst
      for (let i = 0; i < 18; i++) {
        this.particles.push({
          x: this.knifeRestX,
          y: this.targetY + this.targetRadius,
          vx: this.rng.range(-240, 240),
          vy: this.rng.range(50, 400),
          color: this.rng.random() > 0.5 ? '#b47b48' : '#e2e8f0',
          radius: this.rng.range(2, 4.5),
          life: 0.5,
          maxLife: 0.5
        });
      }

      // Check apple slices
      for (const apple of this.apples) {
        if (!apple.sliced) {
          let diff = Math.abs(relAngle - apple.relAngle);
          if (diff > Math.PI) diff = (Math.PI * 2) - diff;
          if (diff < 0.26) {
            apple.sliced = true;
            this.applesSliced++;
            this.score += 25;
            this._spawnAppleSliceEffect(apple.relAngle);
            this._emitAudio('gate', 2, 0.35, 1.2); // Crisp juicy slice
          }
        }
      }

      // Thud embed sound
      this._emitAudio('bounce', 170, 0.22, 2.4);

      // Floating score badge
      this.floatingTexts.push({
        text: '+10',
        x: this.knifeRestX,
        y: this.targetY + this.targetRadius + 60,
        vy: 80,
        color: '#f59e0b',
        life: 0.75,
        maxLife: 0.75
      });
    }

    _spawnAppleSliceEffect(relAngle) {
      const angle = this.targetAngle + relAngle;
      const ax = this.targetX + Math.cos(angle) * (this.targetRadius + 15);
      const ay = this.targetY + Math.sin(angle) * (this.targetRadius + 15);

      // Apple juice droplets
      for (let i = 0; i < 28; i++) {
        this.particles.push({
          x: ax,
          y: ay,
          vx: this.rng.range(-350, 350),
          vy: this.rng.range(-350, 350),
          color: this.rng.random() > 0.3 ? '#ef4444' : '#fecaca',
          radius: this.rng.range(3, 7),
          life: 0.8,
          maxLife: 0.8
        });
      }

      this.floatingTexts.push({
        text: '🍎 +25 JUICY!',
        x: ax,
        y: ay,
        vy: 100,
        color: '#ef4444',
        life: 1.0,
        maxLife: 1.0
      });
    }

    _triggerShatterVictory() {
      this.finished = true;
      this.finishTime = this.simTime;
      this.finishReason = 'TARGET_SHATTERED_VICTORY';
      this.logShattered = true;

      this.winner = {
        name: 'KNIFE MASTER',
        score: this.score,
        knivesLanded: this.knivesLanded,
        totalKnives: this.totalKnives,
        applesSliced: this.applesSliced,
        finishTime: this.simTime,
        isComplete: true
      };

      // Generate 12 radial fractured log chunks
      const chunkCount = 12;
      const angleStep = (Math.PI * 2) / chunkCount;
      for (let i = 0; i < chunkCount; i++) {
        const theta = i * angleStep;
        const blastSpeed = this.rng.range(320, 680);
        this.logChunks.push({
          x: this.targetX + Math.cos(theta) * (this.targetRadius * 0.5),
          y: this.targetY + Math.sin(theta) * (this.targetRadius * 0.5),
          vx: Math.cos(theta) * blastSpeed,
          vy: Math.sin(theta) * blastSpeed - 180,
          rot: theta,
          rotSpeed: this.rng.range(-8, 8),
          radius: this.targetRadius / 3,
          color: i % 2 === 0 ? '#825329' : '#5c3a1d'
        });
      }

      // Convert embedded knives to flying shrapnel
      for (const k of this.embeddedKnives) {
        const kAngle = this.targetAngle + k.relAngle;
        this.deflectedKnives.push({
          x: this.targetX + Math.cos(kAngle) * this.targetRadius,
          y: this.targetY + Math.sin(kAngle) * this.targetRadius,
          vx: Math.cos(kAngle) * this.rng.range(400, 800),
          vy: Math.sin(kAngle) * this.rng.range(400, 800),
          rot: kAngle,
          rotSpeed: this.rng.range(-15, 15)
        });
      }

      this._emitAudio('finish', 1.0, 1.0);
    }

    _updateParticles(dt) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 800 * dt; // gravity
        p.life -= dt;
        if (p.life <= 0) {
          this.particles.splice(i, 1);
        }
      }

      for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
        const t = this.floatingTexts[i];
        t.y -= t.vy * dt;
        t.life -= dt;
        if (t.life <= 0) {
          this.floatingTexts.splice(i, 1);
        }
      }
    }

    _updateChunks(dt) {
      for (let i = this.logChunks.length - 1; i >= 0; i--) {
        const c = this.logChunks[i];
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.vy += 1200 * dt; // gravity
        c.rot += c.rotSpeed * dt;
        if (c.y > 2100) {
          this.logChunks.splice(i, 1);
        }
      }
    }

    _emitAudio(type, pitch = 440, volume = 0.1, force = 1.0) {
      const ev = {
        type,
        time: this.simTime,
        pitch,
        volume,
        impactForce: force
      };
      this.events.push(ev);
      this.audioEvents.push(ev);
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
        knivesRemaining: this.knivesRemaining,
        knivesLanded: this.knivesLanded,
        totalKnives: this.totalKnives,
        targetAngle: this.targetAngle,
        applesSliced: this.applesSliced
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
        knivesLanded: this.knivesLanded,
        totalKnives: this.totalKnives,
        applesSliced: this.applesSliced,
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
        knivesLanded: this.knivesLanded,
        totalKnives: this.totalKnives,
        accuracy: this.totalKnives > 0 ? `${((this.knivesLanded / this.totalKnives) * 100).toFixed(0)}%` : '0%',
        applesSliced: this.applesSliced,
        simTime: this.simTime
      };
    }

    getEvents() {
      return this.events;
    }

    getResult() {
      return {
        gameType: 'knife_hit',
        winner: this.winner?.name || 'COMPLETE',
        winningScore: this.score,
        knivesLanded: this.knivesLanded,
        totalKnives: this.totalKnives,
        finishTime: this.finishTime || this.simTime,
        isFinished: this.finished
      };
    }

    getAudioEvents() {
      return this.audioEvents;
    }

    destroy() {
      this.particles = [];
      this.embeddedKnives = [];
      this.deflectedKnives = [];
      this.logChunks = [];
    }

    // =========================================================================
    // Rendering Engine (1080x1920 Vertical Canvas)
    // =========================================================================
    render(ctx, options = {}) { return art.render(this, ctx, options); }
    _renderBackground(ctx, pal) { return art._renderBackground(this, ctx, pal); }
    _renderHUD(ctx, pal) { return art._renderHUD(this, ctx, pal); }
    _renderRotatingTarget(ctx, pal) { return art._renderRotatingTarget(this, ctx, pal); }
    _renderKnife(ctx, x, y, rot = 0, pal, isReady = false) { return art._renderKnife(this, ctx, x, y, rot, pal, isReady); }
    _renderApple(ctx, x, y, pal) { return art._renderApple(this, ctx, x, y, pal); }
    _renderShatteredChunks(ctx, pal) { return art._renderShatteredChunks(this, ctx, pal); }
    _renderParticles(ctx) { return art._renderParticles(this, ctx); }
    _renderFloatingText(ctx) { return art._renderFloatingText(this, ctx); }
    _renderStateAOverlay(ctx, pal) { return art._renderStateAOverlay(this, ctx, pal); }
    _renderStateCOverlay(ctx, pal) { return art._renderStateCOverlay(this, ctx, pal); }

  }

  return { KnifeHitBurstGame, THEME_PALETTES };
});
