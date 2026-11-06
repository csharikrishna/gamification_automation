// Universal GameAdapter for Knife Hit / Spinning Target Pin
// Implements 1080x1920 portrait canvas rendering, deterministic physics,
// rotating target logs with sinusoidal and reversal profiles, precision knife embedding,
// bonus apple slicing, particle explosions, autonomous trick-shot AI, and States A/B/C.

(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define(['../../core/contracts/game-adapter'], factory);
  } else if (typeof module === 'object' && module.exports) {
    const GameAdapter = require('../../core/contracts/game-adapter').GameAdapter;
    module.exports = factory(GameAdapter);
  } else {
    root.KnifeHitBurstGame = factory(root.GameAdapter).KnifeHitBurstGame;
  }
})(typeof self !== 'undefined' ? self : this, function (GameAdapter) {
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
    render(ctx, options = {}) {
      const activeTheme = (options.theme || this.theme || 'dark_arcade').toLowerCase();
      const pal = (activeTheme === 'light' || activeTheme === 'light_clean')
        ? THEME_PALETTES.light_clean
        : THEME_PALETTES.dark_arcade;

      ctx.save();
      ctx.clearRect(0, 0, this.width, this.height);

      // 1. Background Canvas
      this._renderBackground(ctx, pal);

      // 2. HUD Header & Progress
      this._renderHUD(ctx, pal);

      // 3. Rotating Target Log (or Shattered Chunks)
      if (!this.logShattered) {
        this._renderRotatingTarget(ctx, pal);
      } else {
        this._renderShatteredChunks(ctx, pal);
      }

      // 4. In-Flight Active Knife
      if (this.activeKnife) {
        this._renderKnife(ctx, this.activeKnife.x, this.activeKnife.y, 0, pal);
      }

      // 5. Rest Knife Ready at Bottom
      if (this.knivesRemaining > 0 && !this.activeKnife && !this.finished) {
        this._renderKnife(ctx, this.knifeRestX, this.knifeRestY, 0, pal, true);
      }

      // 6. Deflected Knives
      for (const dk of this.deflectedKnives) {
        this._renderKnife(ctx, dk.x, dk.y, dk.rot, pal);
      }

      // 7. Particles & Floating Score Text
      this._renderParticles(ctx);
      this._renderFloatingText(ctx);

      // 8. Presentation Lifecycle Overlays (State A & State C)
      if (this.simTime < this.stateAPeriod) {
        this._renderStateAOverlay(ctx, pal);
      } else if (this.finished) {
        this._renderStateCOverlay(ctx, pal);
      }

      ctx.restore();
    }

    _renderBackground(ctx, pal) {
      // Radial deep gradient
      const bgGrad = ctx.createRadialGradient(540, 960, 200, 540, 960, 1100);
      bgGrad.addColorStop(0, pal.bgGlow);
      bgGrad.addColorStop(1, pal.bg);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, this.width, this.height);

      // Subtle tech background grid dots
      ctx.fillStyle = pal.gridDot;
      const step = 80;
      for (let x = 40; x < this.width; x += step) {
        for (let y = 40; y < this.height; y += step) {
          ctx.beginPath();
          ctx.arc(x, y, 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    _renderHUD(ctx, pal) {
      // Top Navigation Card
      const cardX = 60;
      const cardY = 60;
      const cardW = 960;
      const cardH = 140;

      ctx.fillStyle = pal.cardBg;
      ctx.strokeStyle = pal.cardBorder;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, 20);
      ctx.fill();
      ctx.stroke();

      // Title & Game Identity
      ctx.fillStyle = pal.accentGold;
      ctx.font = '900 24px Inter, system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('🎯 KNIFE HIT · ASMR TRICK SHOT', cardX + 36, cardY + 48);

      // Knife Remaining Count Pills
      ctx.fillStyle = pal.textMuted;
      ctx.font = '700 18px Inter, sans-serif';
      ctx.fillText(`KNIVES: ${this.knivesLanded} / ${this.totalKnives}`, cardX + 36, cardY + 95);

      // Knives remaining visual stack
      const pillStartX = cardX + 240;
      const pillY = cardY + 78;
      for (let i = 0; i < this.totalKnives; i++) {
        const isLanded = i < this.knivesLanded;
        ctx.fillStyle = isLanded ? pal.accentGold : (pal.dark ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.12)');
        ctx.beginPath();
        ctx.roundRect(pillStartX + i * 28, pillY, 18, 22, 4);
        ctx.fill();
      }

      // Live Score on Right
      ctx.textAlign = 'right';
      ctx.fillStyle = pal.textMuted;
      ctx.font = '700 16px Inter, sans-serif';
      ctx.fillText('SCORE', cardX + cardW - 36, cardY + 46);

      ctx.fillStyle = pal.textMain;
      ctx.font = '950 44px Inter, sans-serif';
      ctx.fillText(this.score.toString(), cardX + cardW - 36, cardY + 98);
    }

    _renderRotatingTarget(ctx, pal) {
      const cy = this.targetY + this.targetRecoilY;

      ctx.save();
      ctx.translate(this.targetX, cy);
      ctx.rotate(this.targetAngle);

      // Target Glow Shadow
      ctx.shadowColor = pal.logGlow;
      ctx.shadowBlur = 30;

      // 1. Outer Bark Rim
      ctx.fillStyle = pal.logBark;
      ctx.beginPath();
      ctx.arc(0, 0, this.targetRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      // 2. Main Wood Cross-Section
      ctx.fillStyle = pal.logWood;
      ctx.beginPath();
      ctx.arc(0, 0, this.targetRadius - 16, 0, Math.PI * 2);
      ctx.fill();

      // 3. Concentric Growth Rings
      ctx.strokeStyle = pal.logRings;
      ctx.lineWidth = 4;
      [0.32, 0.55, 0.76].forEach(ratio => {
        ctx.beginPath();
        ctx.arc(0, 0, (this.targetRadius - 16) * ratio, 0, Math.PI * 2);
        ctx.stroke();
      });

      // 4. Center Core Emblem
      ctx.fillStyle = pal.logCore;
      ctx.beginPath();
      ctx.arc(0, 0, 32, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = pal.guard;
      ctx.lineWidth = 3;
      ctx.stroke();

      // 5. Render Embedded Knives (spinning with log)
      for (const k of this.embeddedKnives) {
        ctx.save();
        ctx.rotate(k.relAngle);
        // Knife points outwards from perimeter
        this._renderKnife(ctx, 0, this.targetRadius - k.embedDepth, Math.PI, pal);
        ctx.restore();
      }

      // 6. Render Apples on perimeter
      for (const apple of this.apples) {
        if (!apple.sliced) {
          ctx.save();
          ctx.rotate(apple.relAngle);
          this._renderApple(ctx, 0, this.targetRadius + 18, pal);
          ctx.restore();
        }
      }

      ctx.restore();
    }

    _renderKnife(ctx, x, y, rot = 0, pal, isReady = false) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);

      if (isReady) {
        // Poised pulse glow
        const pulse = Math.sin(this.simTime * 6) * 0.15 + 0.85;
        ctx.shadowColor = pal.accentGold;
        ctx.shadowBlur = 18 * pulse;
      }

      const w = 32;
      const bladeH = 88;
      const guardW = 46;
      const guardH = 10;
      const hiltH = 46;

      // 1. Blade Tip (Triangular steel point)
      ctx.fillStyle = pal.bladeFill;
      ctx.beginPath();
      ctx.moveTo(0, -bladeH);
      ctx.lineTo(w / 2, -guardH);
      ctx.lineTo(-w / 2, -guardH);
      ctx.closePath();
      ctx.fill();

      // Blade Spine Highlight (reflection line)
      ctx.fillStyle = pal.bladeHighlight;
      ctx.beginPath();
      ctx.moveTo(0, -bladeH);
      ctx.lineTo(0, -guardH);
      ctx.lineTo(-w / 2, -guardH);
      ctx.closePath();
      ctx.fill();

      // 2. Crossguard (Gold or brass)
      ctx.fillStyle = pal.guard;
      ctx.beginPath();
      ctx.roundRect(-guardW / 2, -guardH, guardW, guardH, 3);
      ctx.fill();

      // 3. Handle Grip
      ctx.fillStyle = pal.handle;
      ctx.beginPath();
      ctx.roundRect(-w / 3.5, 0, (w * 2) / 3.5, hiltH, 4);
      ctx.fill();

      // Grip wraps / ribbing
      ctx.strokeStyle = pal.guard;
      ctx.lineWidth = 2;
      for (let g = 8; g < hiltH; g += 10) {
        ctx.beginPath();
        ctx.moveTo(-w / 3.5, g);
        ctx.lineTo(w / 3.5, g);
        ctx.stroke();
      }

      // 4. Pommel
      ctx.fillStyle = pal.guard;
      ctx.beginPath();
      ctx.arc(0, hiltH + 4, 7, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    _renderApple(ctx, x, y, pal) {
      ctx.save();
      ctx.translate(x, y);

      // Red Apple Body
      ctx.fillStyle = '#ef4444';
      ctx.shadowColor = 'rgba(239, 68, 68, 0.4)';
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(-8, 0, 14, 0, Math.PI * 2);
      ctx.arc(8, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      // Apple Specular Highlight
      ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
      ctx.beginPath();
      ctx.arc(-6, -6, 4, 0, Math.PI * 2);
      ctx.fill();

      // Green Stem & Leaf
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.quadraticCurveTo(4, -20, 8, -22);
      ctx.stroke();

      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.ellipse(8, -20, 6, 3, Math.PI / 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    _renderShatteredChunks(ctx, pal) {
      for (const c of this.logChunks) {
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(c.rot);
        ctx.fillStyle = c.color;
        ctx.beginPath();
        ctx.arc(0, 0, c.radius, 0, Math.PI * 1.4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    _renderParticles(ctx) {
      for (const p of this.particles) {
        const alpha = Math.max(0, p.life / p.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    _renderFloatingText(ctx) {
      for (const t of this.floatingTexts) {
        const alpha = Math.max(0, t.life / t.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = t.color;
        ctx.font = '900 28px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(t.text, t.x, t.y);
        ctx.restore();
      }
    }

    _renderStateAOverlay(ctx, pal) {
      const cardW = 860;
      const cardH = 240;
      const cardX = (this.width - cardW) / 2;
      const cardY = 1100;

      ctx.save();
      ctx.fillStyle = pal.cardBg;
      ctx.strokeStyle = pal.accentGold;
      ctx.lineWidth = 3;
      ctx.shadowColor = pal.accentGold;
      ctx.shadowBlur = 24;

      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, 20);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = pal.accentGold;
      ctx.font = '900 36px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🎯 TRICK SHOT CHALLENGE 🎯', 540, cardY + 70);

      ctx.fillStyle = pal.textMain;
      ctx.font = '700 24px Inter, sans-serif';
      ctx.fillText(`EMBED ALL ${this.totalKnives} BLADES WITHOUT CLASHING`, 540, cardY + 125);

      ctx.fillStyle = pal.textMuted;
      ctx.font = '600 20px Inter, sans-serif';
      ctx.fillText('PREDICT ROTATION · THREAD THE GAPS · SLICE APPLES', 540, cardY + 180);

      ctx.restore();
    }

    _renderStateCOverlay(ctx, pal) {
      const cardW = 880;
      const cardH = 460;
      const cardX = (this.width - cardW) / 2;
      const cardY = (this.height - cardH) / 2;

      ctx.save();
      ctx.fillStyle = pal.cardBg;
      ctx.strokeStyle = pal.accentGold;
      ctx.lineWidth = 3;
      ctx.shadowColor = pal.accentGold;
      ctx.shadowBlur = 36;

      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, 24);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.font = '90px "Segoe UI Emoji", sans-serif';
      ctx.fillText(this.logShattered ? '🪵💥' : '🏆', 540, cardY + 120);

      ctx.fillStyle = pal.accentGold;
      ctx.font = '950 46px Inter, system-ui, sans-serif';
      ctx.fillText(this.logShattered ? 'TARGET SHATTERED!' : 'MATCH COMPLETE', 540, cardY + 190);

      ctx.fillStyle = pal.textMain;
      ctx.font = '800 26px Inter, sans-serif';
      ctx.fillText(`TOTAL SCORE: ${this.score} PTS · ${this.knivesLanded}/${this.totalKnives} EMBEDDED`, 540, cardY + 245);

      // Stats Pills
      const stats = [
        { label: 'ACCURACY', val: `${((this.knivesLanded / this.totalKnives) * 100).toFixed(0)}%` },
        { label: 'APPLES SLICED', val: this.applesSliced.toString() },
        { label: 'CLEAR TIME', val: `${(this.finishTime || this.simTime).toFixed(1)}s` }
      ];

      stats.forEach((s, idx) => {
        const bx = cardX + 70 + idx * 255;
        const by = cardY + 290;
        ctx.fillStyle = pal.dark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)';
        ctx.beginPath();
        ctx.roundRect(bx, by, 220, 85, 14);
        ctx.fill();

        ctx.fillStyle = pal.textMuted;
        ctx.font = '800 15px Inter, sans-serif';
        ctx.fillText(s.label, bx + 110, by + 30);

        ctx.fillStyle = pal.accentCyan;
        ctx.font = '950 30px Inter, sans-serif';
        ctx.fillText(s.val, bx + 110, by + 66);
      });

      ctx.fillStyle = pal.accentGold;
      ctx.font = '900 22px Inter, sans-serif';
      ctx.fillText('HYPNOTIC CADENCE · PRECISION TIMING ACHIEVED', 540, cardY + 420);

      ctx.restore();
    }
  }

  return { KnifeHitBurstGame, THEME_PALETTES };
});
