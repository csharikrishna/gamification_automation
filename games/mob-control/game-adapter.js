// Universal GameAdapter for Mob Multiplier Rush ("Pick the Right Gate" & "Can 1 Ball Beat 10,000? VS Showdown")
// Reuses the S-Tier visual components from Multiplying Ball Race:
// 3D specular glowing spheres, neon glass tube rails, glowing math gates,
// animated recoil turret, mid-track enemy clashes, dynamic ball flood scaling,
// screen shake, confetti celebration, and dual-track exponential vs linear showdown.

(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define(['../../core/contracts/game-adapter'], factory);
  } else if (typeof module === 'object' && module.exports) {
    const GameAdapter = require('../../core/contracts/game-adapter').GameAdapter;
    module.exports = factory(GameAdapter);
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

    initialize(config = {}, seed = null) {
      this.config = config || {};
      this.seed = seed ?? (this.config.seed ?? 1337);
      this.rng = new PRNG(this.seed);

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

    // =========================================================================
    // Mode 1: Dual Track VS Showdown ("Can 1 Ball Beat 10,000?")
    // =========================================================================
    _initVsMode(spec) {
      this.floorCount = spec.floors || 10;
      this.leftMultiplier = spec.leftMultiplier || 4;
      this.rightInitial = spec.rightInitial || 10000;
      this.rightPerFloor = spec.rightPerFloor || 1000;

      // Track Layout: Left Tower (Cyan) & Right Tower (Magenta)
      this.leftTrack = {
        x: 40,
        y: 290,
        w: 475,
        h: 1470,
        color: '#00f0ff',
        colorGlow: 'rgba(0, 240, 255, 0.45)',
        name: '1 BALL',
        rule: `×${this.leftMultiplier} EVERY FLOOR`,
        ballCount: 1,
        displayCount: 1,
        currentFloor: 1,
        progress: 0
      };

      this.rightTrack = {
        x: 565,
        y: 290,
        w: 475,
        h: 1470,
        color: '#ff2a85',
        colorGlow: 'rgba(255, 42, 133, 0.45)',
        name: `${this.rightInitial.toLocaleString()} BALLS`,
        rule: `+${this.rightPerFloor.toLocaleString()} EVERY FLOOR`,
        ballCount: this.rightInitial,
        displayCount: this.rightInitial,
        currentFloor: 1,
        progress: 0
      };

      // 10 Evenly Spaced Floor Gate Rungs
      this.floorY = [];
      const startY = 410;
      const endY = 1620;
      const stepY = (endY - startY) / (this.floorCount - 1);
      for (let i = 0; i < this.floorCount; i++) {
        this.floorY.push(startY + i * stepY);
      }

      // Expected milestone target counts for each floor
      // Left: 1 -> 4 -> 16 -> 64 -> 256 -> 1,024 -> 4,096 -> 16,384 -> 65,536 -> 262,144 -> 1,048,576
      this.leftMilestones = [];
      let lVal = 1;
      for (let i = 0; i < this.floorCount; i++) {
        lVal *= this.leftMultiplier;
        this.leftMilestones.push(lVal);
      }

      // Right: 10,000 + (floor * 1,000)
      this.rightMilestones = [];
      for (let i = 0; i < this.floorCount; i++) {
        this.rightMilestones.push(this.rightInitial + (i + 1) * this.rightPerFloor);
      }

      // Floor Punch scale state
      this.leftFloorScale = new Array(this.floorCount).fill(1.0);
      this.rightFloorScale = new Array(this.floorCount).fill(1.0);
      this.leftFloorBreached = new Array(this.floorCount).fill(false);
      this.rightFloorBreached = new Array(this.floorCount).fill(false);

      // Active Simulated Balls on Left (for high fidelity visual render)
      this.vsBalls = [];
      this.nextBallId = 1;

      // Right Wavefront State (fluid particle avalanche)
      this.rightWaveY = this.leftTrack.y + 10;
      this.rightWaveSpeed = 95; // px/s steady downward advance

      // Left Lead Wavefront Y
      this.leftLeadY = this.leftTrack.y + 10;

      // Overtake Event Flag (when Left Count > Right Count)
      this.overtakeTriggered = false;

      // Climax Finish Flag
      this.climaxTriggered = false;
    }

    // =========================================================================
    // Mode 2: Classic Single Track ("Pick the Right Gate")
    // =========================================================================
    _initClassicMode(spec) {
      this.trackX = 140;
      this.trackW = 800;
      this.trackTopY = 300;
      this.trackBottomY = 1720;
      this.trackH = this.trackBottomY - this.trackTopY;

      // Turret Cannon at Bottom
      this.cannonX = 540;
      this.cannonY = 1660;
      this.cannonTargetX = 540;
      this.cannonAngle = 0;
      this.cannonRecoil = 0;
      this.cannonRecoilVel = 0;
      this.muzzleFlashT = 0;
      this.fireInterval = spec.fireInterval || 0.08; // High-density machine gun stream
      this.fireTimer = 0;
      this.totalFired = 0;
      this.ballSpeed = spec.ballSpeed || 920;

      // Shell casings
      this.shellCasings = [];

      // Active player balls
      this.playerBalls = [];
      this.nextBallId = 1;

      // Enemy Mobs state
      this.enemyBalls = [];
      this.enemySpawnTimer = 0;
      this.enemySpawnInterval = spec.enemySpawnInterval || 1.1;

      // Multiplier Gates
      this.gateRows = [];
      this._setupGates(spec);

      // Boss Vault at Top of Track
      this.vaultMaxHp = spec.vaultHp || this.config.vaultHp || 500;
      this.vaultHp = this.vaultMaxHp;
      this.vaultX = 540;
      this.vaultY = this.trackTopY + 40;
      this.vaultW = 440;
      this.vaultH = 120;
      this.vaultRecoil = 0;
      this.vaultRecoilVel = 0;
      this.vaultDestroyed = false;

      // Debris / Shatter Chunks
      this.vaultChunks = [];
    }

    _setupGates(gameSpec) {
      const rowsConfig = gameSpec.gateRows || [
        { y: 1320, left: { op: '+', val: 20 }, right: { op: '×', val: 3 } },
        { y: 980,  left: { op: '×', val: 4 }, right: { op: '−', val: 15 } },
        { y: 640,  left: { op: '+', val: 50 }, right: { op: '×', val: 5 } }
      ];

      const halfW = (this.trackW - 40) / 2;

      this.gateRows = rowsConfig.map((r, rowIdx) => {
        return {
          rowIdx,
          y: r.y,
          h: 48,
          left: {
            x: this.trackX + 20,
            w: halfW - 10,
            op: r.left.op,
            val: r.left.val,
            isBad: r.left.op === '−' || r.left.op === '÷' || r.left.op === '✕',
            punchScale: 1.0,
            flashT: 0
          },
          right: {
            x: this.trackX + 30 + halfW,
            w: halfW - 10,
            op: r.right.op,
            val: r.right.val,
            isBad: r.right.op === '−' || r.right.op === '÷' || r.right.op === '✕',
            punchScale: 1.0,
            flashT: 0
          }
        };
      });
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
    // VS Mode Update Loop
    // =========================================================================
    _updateVsMode(dt) {
      // 1. Floor scale recovery
      for (let i = 0; i < this.floorCount; i++) {
        if (this.leftFloorScale[i] > 1.0) {
          this.leftFloorScale[i] = Math.max(1.0, this.leftFloorScale[i] - dt * 3.5);
        }
        if (this.rightFloorScale[i] > 1.0) {
          this.rightFloorScale[i] = Math.max(1.0, this.rightFloorScale[i] - dt * 3.5);
        }
      }

      if (this.simTime < this.stateAPeriod) {
        return; // State A Presentation
      }

      if (this.finished) {
        return;
      }

      // 2. Advance Right Avalanche (Linear Wave)
      // Advances steadily downwards through the 10 floors (~104 px/s)
      if (this.rightWaveY < this.floorY[this.floorCount - 1] + 60) {
        this.rightWaveY += 104 * dt;

        // Check floor crossing on Right
        for (let i = 0; i < this.floorCount; i++) {
          if (!this.rightFloorBreached[i] && this.rightWaveY >= this.floorY[i]) {
            this.rightFloorBreached[i] = true;
            this.rightTrack.currentFloor = i + 1;
            this.rightTrack.ballCount = this.rightMilestones[i];
            this.rightFloorScale[i] = 1.35;
            this._spawnGateRingParticles(this.rightTrack.x + this.rightTrack.w * 0.5, this.floorY[i], '#ff2a85');
            this._emitAudio('bounce', 360 + i * 25, 0.08, 0.9);
          }
        }
      }

      // Smooth display count interpolation on right
      const rDiff = this.rightTrack.ballCount - this.rightTrack.displayCount;
      this.rightTrack.displayCount += Math.round(rDiff * Math.min(1.0, dt * 10));
      if (Math.abs(rDiff) < 5) this.rightTrack.displayCount = this.rightTrack.ballCount;

      // 3. Drop & Multiply Left Swarm (Exponential Wave)
      // First ball drops at t = stateAPeriod
      if (this.vsBalls.length === 0 && this.simTime >= this.stateAPeriod) {
        this.vsBalls.push({
          id: this.nextBallId++,
          x: this.leftTrack.x + this.leftTrack.w * 0.5,
          y: this.leftTrack.y + 15,
          vx: 0,
          vy: 75,
          radius: 8.5,
          tier: 0,
          crossedFloors: new Set()
        });
        this._emitAudio('bounce', 520, 0.12, 1.0);
      }

      // Update Left Balls physics with controlled descent (~104 px/s)
      let maxBallY = this.leftTrack.y;
      const minX = this.leftTrack.x + 18;
      const maxX = this.leftTrack.x + this.leftTrack.w - 18;
      const targetVy = 104;

      for (let i = this.vsBalls.length - 1; i >= 0; i--) {
        const b = this.vsBalls[i];

        // Smooth velocity regulation towards targetVy
        b.vy += (targetVy - b.vy) * Math.min(1.0, dt * 5.0);
        b.x += b.vx * dt;
        b.y += b.vy * dt;

        // Subtle lateral crowd spreading
        b.x += Math.sin(this.simTime * 6 + b.id) * 14 * dt;

        // Rail bouncing
        if (b.x < minX) {
          b.x = minX;
          b.vx = Math.abs(b.vx) * 0.7;
        } else if (b.x > maxX) {
          b.x = maxX;
          b.vx = -Math.abs(b.vx) * 0.7;
        }

        if (b.y > maxBallY) {
          maxBallY = b.y;
        }

        // Check floor crossing on Left
        for (let f = 0; f < this.floorCount; f++) {
          const fy = this.floorY[f];
          if (!b.crossedFloors.has(f) && b.y >= fy) {
            b.crossedFloors.add(f);
            b.vy = 36; // Gate impact resistance slows ball momentarily

            // Trigger floor breach event
            if (!this.leftFloorBreached[f]) {
              this.leftFloorBreached[f] = true;
              this.leftTrack.currentFloor = f + 1;
              this.leftTrack.ballCount = this.leftMilestones[f];
              this.leftFloorScale[f] = 1.45;
              this.gatesCrossed++;

              this._emitAudio('gate', f, 0.35, 1.4);
              this._emitAudio('multiplication', this.leftMultiplier, 0.3, 1.2);

              // Screen shake on higher floors
              if (f >= 5) {
                this.screenShake = Math.min(18, 4 + (f - 4) * 3);
              }

              this._spawnGateRingParticles(this.leftTrack.x + this.leftTrack.w * 0.5, fy, '#00f0ff');
              this._spawnFloatingText(`FLOOR ${f + 1} CLEARED!`, this.leftTrack.x + this.leftTrack.w * 0.5, fy - 30, '#00f0ff');

              // Check if Left overtakes Right! (At Floor 7: 16,384 vs ~16,000)
              if (!this.overtakeTriggered && this.leftTrack.ballCount >= this.rightTrack.ballCount) {
                this.overtakeTriggered = true;
                this.screenShake = 14;
                this._spawnFloatingText('⚡ 1 BALL OVERTAKES 10,000! ⚡', 540, 720, '#ffd700');
                this._emitAudio('gate', 4, 0.5, 2.0);
              }
            }

            // Spawn multiplied cloned balls (up to performance visual cap)
            const clonesToSpawn = Math.min(this.leftMultiplier - 1, 3);
            if (this.vsBalls.length < 500) {
              for (let c = 0; c < clonesToSpawn; c++) {
                this.vsBalls.push({
                  id: this.nextBallId++,
                  x: b.x + this.rng.range(-18, 18),
                  y: b.y - this.rng.range(4, 16),
                  vx: this.rng.range(-90, 90),
                  vy: 42 + this.rng.range(-10, 15),
                  radius: Math.max(2.4, b.radius * 0.88),
                  tier: f + 1,
                  crossedFloors: new Set(b.crossedFloors)
                });
              }
            }
          }
        }
      }

      this.leftLeadY = maxBallY;

      // Smooth display count interpolation on Left
      const lDiff = this.leftTrack.ballCount - this.leftTrack.displayCount;
      this.leftTrack.displayCount += Math.round(lDiff * Math.min(1.0, dt * 10));
      if (Math.abs(lDiff) < 5) this.leftTrack.displayCount = this.leftTrack.ballCount;

      // Track max swarm size
      if (this.leftTrack.ballCount > this.maxSwarmSize) {
        this.maxSwarmSize = this.leftTrack.ballCount;
      }
      this.score = this.leftTrack.ballCount;

      // 4. Climax Check (Floor 10 Breached!)
      if (!this.climaxTriggered && this.leftFloorBreached[this.floorCount - 1]) {
        this.climaxTriggered = true;
        this.finished = true;
        this.finishTime = this.simTime;
        this.finishReason = 'EXPONENTIAL_VICTORY';
        this.screenShake = 22;
        this.screenFlash = 0.9;

        this.winner = {
          name: 'EXPONENTIAL 1 BALL',
          score: this.leftTrack.ballCount,
          maxSwarmSize: this.leftTrack.ballCount,
          leftFinal: this.leftTrack.ballCount,
          rightFinal: this.rightTrack.ballCount,
          finishTime: this.simTime,
          isComplete: true
        };

        this._spawnVictoryConfetti();
        this._emitAudio('finish', 1.0, 1.0);
      } else if (this.simTime >= this.matchDuration && !this.finished) {
        this.finished = true;
        this.finishTime = this.simTime;
        this.finishReason = 'TIME_LIMIT_REACHED';
        this.winner = {
          name: this.leftTrack.ballCount > this.rightTrack.ballCount ? 'EXPONENTIAL 1 BALL' : 'LINEAR 10,000',
          score: this.leftTrack.ballCount,
          isComplete: false
        };
        this._emitAudio('finish', 1.0, 1.0);
      }
    }

    // =========================================================================
    // Classic Mode Update Loop
    // =========================================================================
    _updateClassicMode(dt) {
      if (this.finished && this.vaultDestroyed) {
        this._updateVaultChunks(dt);
        return;
      }

      // 1. Autonomous AI Cannon Weaving & Aiming
      this._updateAutonomousAim(dt);

      // 2. Cannon Fire Spawner
      if (this.simTime >= this.stateAPeriod && !this.finished) {
        this.fireTimer -= dt;
        if (this.fireTimer <= 0) {
          this.fireTimer = this.fireInterval;
          this._spawnPlayerBall();
        }
      }

      // 3. Cannon Recoil Spring Physics & Muzzle flash
      if (this.cannonRecoil !== 0 || this.cannonRecoilVel !== 0) {
        const k = 280, d = 20;
        const force = -k * this.cannonRecoil - d * this.cannonRecoilVel;
        this.cannonRecoilVel += force * dt;
        this.cannonRecoil += this.cannonRecoilVel * dt;
        if (Math.abs(this.cannonRecoil) < 0.1 && Math.abs(this.cannonRecoilVel) < 0.1) {
          this.cannonRecoil = 0;
          this.cannonRecoilVel = 0;
        }
      }
      if (this.muzzleFlashT > 0) {
        this.muzzleFlashT = Math.max(0, this.muzzleFlashT - dt);
      }

      // 4. Update Shell Casings
      for (let i = this.shellCasings.length - 1; i >= 0; i--) {
        const s = this.shellCasings[i];
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.vy += 800 * dt;
        s.rot += s.rotSpeed * dt;
        s.life -= dt;
        if (s.life <= 0) this.shellCasings.splice(i, 1);
      }

      // 5. Update Player Swarm Physics
      this._updatePlayerBalls(dt);

      // 6. Update & Spawn Enemy Waves
      if (this.simTime >= this.stateAPeriod + 0.8 && !this.finished) {
        this._updateEnemyWaves(dt);
      }

      // 7. Multiplier Gate Trigger & Crossing Detection
      this._updateGateCollisions(dt);

      // 8. Swarm vs Enemy Clash Collisions
      this._updateCombatClashes(dt);

      // 9. Swarm vs Boss Vault Siege
      this._updateVaultSiege(dt);

      // 10. Debris
      this._updateVaultChunks(dt);

      // Track Max Swarm Size
      if (this.playerBalls.length > this.maxSwarmSize) {
        this.maxSwarmSize = this.playerBalls.length;
      }

      // 11. Match Completion Check
      if (!this.finished) {
        if (this.vaultHp <= 0) {
          this._triggerVaultDemolitionVictory();
        } else if (this.simTime >= this.matchDuration) {
          this.finished = true;
          this.finishTime = this.simTime;
          this.finishReason = 'TIME_LIMIT_REACHED';
          this.winner = {
            name: 'SWARM COMMANDER',
            score: this.score,
            vaultHpRemaining: this.vaultHp,
            swarmSize: this.playerBalls.length,
            isComplete: false
          };
          this._emitAudio('finish', 1.0, 1.0);
        }
      }
    }

    _updateAutonomousAim(dt) {
      let targetX = 540;
      const nextGate = this.gateRows.find(r => r.y > 600);
      if (nextGate) {
        const leftVal = nextGate.left.isBad ? -100 : (nextGate.left.op === '×' ? nextGate.left.val * 20 : nextGate.left.val);
        const rightVal = nextGate.right.isBad ? -100 : (nextGate.right.op === '×' ? nextGate.right.val * 20 : nextGate.right.val);
        const sweep = Math.sin(this.simTime * 2.2) * 110;
        if (rightVal >= leftVal) {
          targetX = nextGate.right.x + nextGate.right.w * 0.5 + sweep;
        } else {
          targetX = nextGate.left.x + nextGate.left.w * 0.5 + sweep;
        }
      }

      const minX = this.trackX + 60;
      const maxX = this.trackX + this.trackW - 60;
      targetX = Math.max(minX, Math.min(maxX, targetX));

      this.cannonX += (targetX - this.cannonX) * Math.min(1.0, dt * 6.5);
      this.cannonAngle = (targetX - this.cannonX) * 0.0018;
    }

    _spawnPlayerBall(x = null, y = null, vx = 0, vy = null, crossedRows = null) {
      const spawnX = x ?? (this.cannonX + this.rng.range(-12, 12));
      const spawnY = y ?? (this.cannonY - 30);
      const spawnVy = vy ?? (-this.ballSpeed + this.rng.range(-40, 40));
      const spawnVx = vx || (Math.sin(this.cannonAngle) * 200 + this.rng.range(-35, 35));

      const ballCrossed = new Set(crossedRows || []);

      // Dynamic Ball Radius Scaling: shrinks as count grows
      const count = this.playerBalls.length;
      let radius = 8.5;
      if (count > 200) radius = 4.5;
      else if (count > 60) radius = 6.5;

      this.playerBalls.push({
        id: this.nextBallId++,
        x: spawnX,
        y: spawnY,
        vx: spawnVx,
        vy: spawnVy,
        radius,
        wobblePhase: this.rng.range(0, Math.PI * 2),
        crossedRows: ballCrossed,
        trail: []
      });

      this.totalFired++;
      this.cannonRecoil = 12;
      this.muzzleFlashT = 0.06;

      // Eject shell casing
      if (this.totalFired % 2 === 0) {
        this.shellCasings.push({
          x: this.cannonX + 16,
          y: this.cannonY,
          vx: this.rng.range(140, 240),
          vy: this.rng.range(-120, -60),
          rot: 0,
          rotSpeed: this.rng.range(10, 25),
          life: 0.6
        });
      }

      if (this.totalFired % 3 === 0) {
        this._emitAudio('bounce', 480, 0.04, 0.6);
      }
    }

    _updatePlayerBalls(dt) {
      const minX = this.trackX + 16;
      const maxX = this.trackX + this.trackW - 16;

      // Dynamic radius scaling
      const count = this.playerBalls.length;
      let targetRadius = 8.5;
      if (count > 250) targetRadius = 4.2;
      else if (count > 80) targetRadius = 6.2;

      for (let i = this.playerBalls.length - 1; i >= 0; i--) {
        const b = this.playerBalls[i];
        b.radius += (targetRadius - b.radius) * Math.min(1.0, dt * 5);

        // Motion physics
        b.x += b.vx * dt;
        b.y += b.vy * dt;

        // Crowd sway
        b.x += Math.sin(this.simTime * 8 + b.wobblePhase) * 16 * dt;

        // Lateral rail bouncing
        if (b.x - b.radius < minX) {
          b.x = minX + b.radius;
          b.vx = Math.abs(b.vx) * 0.7;
        } else if (b.x + b.radius > maxX) {
          b.x = maxX - b.radius;
          b.vx = -Math.abs(b.vx) * 0.7;
        }

        // Remove if off screen
        if (b.y < this.trackTopY - 40) {
          this.playerBalls.splice(i, 1);
        }
      }
    }

    _updateEnemyWaves(dt) {
      this.enemySpawnTimer -= dt;
      if (this.enemySpawnTimer <= 0) {
        this.enemySpawnTimer = this.enemySpawnInterval;

        const waveCount = this.rng.rangeInt(3, 5);
        const colWidth = (this.trackW - 80) / waveCount;
        for (let c = 0; c < waveCount; c++) {
          const ex = this.trackX + 40 + c * colWidth + this.rng.range(-15, 15);
          const ey = this.trackTopY + 180 + this.rng.range(-20, 20);
          this.enemyBalls.push({
            x: ex,
            y: ey,
            vx: this.rng.range(-20, 20),
            vy: 220 + this.rng.range(-30, 30),
            radius: 12,
            hp: 1
          });
        }
      }

      for (let i = this.enemyBalls.length - 1; i >= 0; i--) {
        const eb = this.enemyBalls[i];
        eb.x += eb.vx * dt;
        eb.y += eb.vy * dt;

        if (eb.y > this.trackBottomY - 100) {
          this.enemyBalls.splice(i, 1);
        }
      }
    }

    _updateGateCollisions(dt) {
      for (const row of this.gateRows) {
        for (const gate of [row.left, row.right]) {
          if (gate.flashT > 0) gate.flashT = Math.max(0, gate.flashT - dt);
          if (gate.punchScale > 1.0) {
            gate.punchScale = Math.max(1.0, gate.punchScale - dt * 3.5);
          }
        }

        for (let i = this.playerBalls.length - 1; i >= 0; i--) {
          const b = this.playerBalls[i];
          if (!b) continue;

          b.crossedRows = b.crossedRows || new Set();
          if (b.crossedRows.has(row.rowIdx)) continue;

          const prevY = b.y - b.vy * dt;
          if (prevY >= row.y && b.y < row.y) {
            let hitGate = null;
            if (b.x >= row.left.x && b.x <= row.left.x + row.left.w) {
              hitGate = row.left;
            } else if (b.x >= row.right.x && b.x <= row.right.x + row.right.w) {
              hitGate = row.right;
            }

            if (hitGate) {
              b.crossedRows.add(row.rowIdx);
              this._triggerGateEffect(hitGate, b, i);
            }
          }
        }
      }
    }

    _triggerGateEffect(gate, ball, ballIdx) {
      gate.punchScale = 1.35;
      gate.flashT = 0.2;
      this.gatesCrossed++;

      if (gate.isBad) {
        const killCount = Math.min(gate.val, this.playerBalls.length);
        for (let k = 0; k < killCount; k++) {
          if (this.playerBalls.length > 0) {
            const victim = this.playerBalls.pop();
            this._spawnPoofParticles(victim.x, victim.y, '#ef4444');
          }
        }
        this._emitAudio('tally', 880, 0.25, 1.4);
        this._spawnFloatingText(`−${gate.val} HAZARD!`, gate.x + gate.w * 0.5, gate.y - 30, '#ef4444');
        return;
      }

      let newCount = 0;
      if (gate.op === '×') {
        newCount = Math.max(1, (gate.val - 1) * 2);
      } else if (gate.op === '+') {
        newCount = Math.max(1, Math.min(gate.val, 15));
      }

      for (let c = 0; c < newCount; c++) {
        if (this.playerBalls.length >= 700) break;
        this._spawnPlayerBall(
          ball.x + this.rng.range(-30, 30),
          ball.y - this.rng.range(5, 30),
          this.rng.range(-140, 140),
          ball.vy + this.rng.range(-50, 50),
          ball.crossedRows
        );
      }

      this.score += newCount * 5;
      this.screenShake = Math.max(this.screenShake, 4);

      this._emitAudio('gate', rowTierFromVal(gate.val), 0.35, 1.5);
      this._emitAudio('multiplication', newCount, 0.25, 1.0);
      this._spawnGateRingParticles(gate.x + gate.w * 0.5, gate.y, '#00f0ff');
      this._spawnFloatingText(`${gate.op}${gate.val} SWARM!`, gate.x + gate.w * 0.5, gate.y - 35, '#00f0ff');
    }

    _updateCombatClashes(dt) {
      for (let i = this.playerBalls.length - 1; i >= 0; i--) {
        const pb = this.playerBalls[i];

        for (let j = this.enemyBalls.length - 1; j >= 0; j--) {
          const eb = this.enemyBalls[j];

          const dx = pb.x - eb.x;
          const dy = pb.y - eb.y;
          const distSq = dx * dx + dy * dy;
          const hitRadius = pb.radius + eb.radius;

          if (distSq <= hitRadius * hitRadius) {
            this.playerBalls.splice(i, 1);
            this.enemyBalls.splice(j, 1);

            this.enemiesDefeated++;
            this.score += 25;

            this._spawnClashSparks(pb.x, pb.y);
            this._emitAudio('bounce', 750, 0.12, 1.2);
            break;
          }
        }
      }
    }

    _updateVaultSiege(dt) {
      const vTop = this.vaultY - this.vaultH * 0.5;
      const vBottom = this.vaultY + this.vaultH * 0.5;
      const vLeft = this.vaultX - this.vaultW * 0.5;
      const vRight = this.vaultX + this.vaultW * 0.5;

      for (let i = this.playerBalls.length - 1; i >= 0; i--) {
        const pb = this.playerBalls[i];

        if (pb.x >= vLeft && pb.x <= vRight && pb.y <= vBottom && pb.y >= vTop) {
          this.playerBalls.splice(i, 1);
          this.vaultHp = Math.max(0, this.vaultHp - 2);
          this.score += 15;

          this.vaultRecoil = 8;
          this.screenShake = Math.max(this.screenShake, 3);
          this._spawnPoofParticles(pb.x, pb.y, '#f59e0b');

          if (this.vaultHp % 10 === 0 || this.vaultHp <= 0) {
            this._emitAudio('bounce', 220, 0.18, 1.8);
          }
        }
      }

      if (this.vaultRecoil !== 0 || this.vaultRecoilVel !== 0) {
        const k = 320, d = 22;
        const force = -k * this.vaultRecoil - d * this.vaultRecoilVel;
        this.vaultRecoilVel += force * dt;
        this.vaultRecoil += this.vaultRecoilVel * dt;
        if (Math.abs(this.vaultRecoil) < 0.1 && Math.abs(this.vaultRecoilVel) < 0.1) {
          this.vaultRecoil = 0;
          this.vaultRecoilVel = 0;
        }
      }
    }

    _triggerVaultDemolitionVictory() {
      this.finished = true;
      this.finishTime = this.simTime;
      this.finishReason = 'BOSS_VAULT_DEMOLISHED';
      this.vaultDestroyed = true;
      this.screenShake = 18;
      this.screenFlash = 0.8;

      this.winner = {
        name: 'SWARM COMMANDER',
        score: this.score,
        maxSwarmSize: this.maxSwarmSize,
        gatesCrossed: this.gatesCrossed,
        enemiesDefeated: this.enemiesDefeated,
        finishTime: this.simTime,
        isComplete: true
      };

      // 18 Radial Debris Fracture Chunks
      const chunkCount = 18;
      const angleStep = (Math.PI * 2) / chunkCount;
      for (let i = 0; i < chunkCount; i++) {
        const theta = i * angleStep;
        const speed = this.rng.range(380, 820);
        this.vaultChunks.push({
          x: this.vaultX + Math.cos(theta) * (this.vaultW * 0.35),
          y: this.vaultY + Math.sin(theta) * (this.vaultH * 0.35),
          vx: Math.cos(theta) * speed,
          vy: Math.sin(theta) * speed - 150,
          w: this.rng.range(24, 48),
          h: this.rng.range(18, 36),
          rot: theta,
          rotSpeed: this.rng.range(-12, 12),
          color: i % 2 === 0 ? '#f59e0b' : '#00f0ff'
        });
      }

      this._spawnVictoryConfetti();
      this._emitAudio('finish', 1.0, 1.0);
    }

    _spawnVictoryConfetti() {
      const colors = ['#00f0ff', '#ff2a85', '#ffd700', '#ffffff', '#10b981', '#a855f7'];
      for (let i = 0; i < 220; i++) {
        this.confetti.push({
          x: this.rng.range(100, 980),
          y: this.rng.range(200, 700),
          vx: this.rng.range(-420, 420),
          vy: this.rng.range(-750, 100),
          w: this.rng.range(10, 22),
          h: this.rng.range(6, 14),
          rot: this.rng.range(0, Math.PI * 2),
          rotSpeed: this.rng.range(-14, 14),
          color: colors[i % colors.length],
          life: this.rng.range(2.0, 4.0),
          maxLife: 4.0
        });
      }
    }

    _updateConfetti(dt) {
      for (let i = this.confetti.length - 1; i >= 0; i--) {
        const c = this.confetti[i];
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.vy += 700 * dt; // gravity
        c.vx += Math.sin(this.simTime * 8 + c.rot) * 25 * dt; // air wobble
        c.rot += c.rotSpeed * dt;
        c.life -= dt;
        if (c.life <= 0 || c.y > 2100) {
          this.confetti.splice(i, 1);
        }
      }
    }

    _spawnGateRingParticles(x, y, color) {
      for (let i = 0; i < 20; i++) {
        const theta = (Math.PI * 2 * i) / 20;
        this.particles.push({
          x,
          y,
          vx: Math.cos(theta) * this.rng.range(140, 320),
          vy: Math.sin(theta) * this.rng.range(140, 320),
          radius: this.rng.range(3, 6.5),
          color,
          life: 0.45,
          maxLife: 0.45
        });
      }
    }

    _spawnClashSparks(x, y) {
      for (let i = 0; i < 12; i++) {
        this.particles.push({
          x,
          y,
          vx: this.rng.range(-280, 280),
          vy: this.rng.range(-280, 280),
          radius: this.rng.range(2.5, 5),
          color: this.rng.random() > 0.5 ? '#f59e0b' : '#ffffff',
          life: 0.35,
          maxLife: 0.35
        });
      }
    }

    _spawnPoofParticles(x, y, color) {
      for (let i = 0; i < 8; i++) {
        this.particles.push({
          x,
          y,
          vx: this.rng.range(-150, 150),
          vy: this.rng.range(-150, 150),
          radius: this.rng.range(2, 4.5),
          color,
          life: 0.4,
          maxLife: 0.4
        });
      }
    }

    _spawnFloatingText(text, x, y, color) {
      this.floatingTexts.push({
        text,
        x,
        y,
        vy: 90,
        color,
        life: 0.85,
        maxLife: 0.85
      });
    }

    _updateParticles(dt) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 650 * dt;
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

    _updateVaultChunks(dt) {
      for (let i = this.vaultChunks.length - 1; i >= 0; i--) {
        const c = this.vaultChunks[i];
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.vy += 1100 * dt;
        c.rot += c.rotSpeed * dt;
        if (c.y > 2100) {
          this.vaultChunks.splice(i, 1);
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
      const winnerName = this.winner?.name || (
        this.isVs
          ? (this.leftTrack.ballCount >= this.rightTrack.ballCount ? 'EXPONENTIAL 1 BALL' : 'LINEAR 10,000')
          : (this.vaultDestroyed ? 'SWARM VICTORY' : 'COMPLETED')
      );
      return {
        gameType: 'mob_multiplier_rush',
        winner: winnerName,
        winningScore: this.score,
        swarmSize: this.isVs ? this.leftTrack.ballCount : this.playerBalls.length,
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

      // Apply screen shake
      if (this.screenShake > 0) {
        const sx = (this.rng.random() - 0.5) * this.screenShake;
        const sy = (this.rng.random() - 0.5) * this.screenShake;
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

    _renderVsStateAOverlay(ctx, pal) {
      // Sleek top notification pill that does NOT block the 10-floor towers
      const cx = 540;
      const cy = 250;
      const pillW = 480, pillH = 46;

      ctx.save();
      ctx.fillStyle = pal.dark ? 'rgba(10, 16, 32, 0.92)' : 'rgba(255, 255, 255, 0.94)';
      ctx.strokeStyle = '#00f0ff';
      ctx.lineWidth = 2;
      ctx.shadowColor = '#00f0ff';
      ctx.shadowBlur = 16;

      ctx.beginPath();
      ctx.roundRect(cx - pillW * 0.5, cy - pillH * 0.5, pillW, pillH, 14);
      ctx.fill();
      ctx.stroke();

      const pulse = Math.sin(this.simTime * 8) > 0 ? '🔴' : '⚪';
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 18px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${pulse} READY: DROPPING THROUGH 10 FLOORS`, cx, cy);

      ctx.restore();
    }

    _renderBackground(ctx, pal) {
      const bgGrad = ctx.createRadialGradient(540, 960, 200, 540, 960, 1100);
      bgGrad.addColorStop(0, pal.bgGlow);
      bgGrad.addColorStop(1, pal.bg);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, this.width, this.height);

      ctx.fillStyle = pal.gridDot;
      const step = 65;
      for (let x = 30; x < this.width; x += step) {
        for (let y = 30; y < this.height; y += step) {
          ctx.beginPath();
          ctx.arc(x, y, 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // =========================================================================
    // VS Mode Scene Renderer
    // =========================================================================
    _renderVsScene(ctx, pal) {
      // 1. Top Hook Title: "CAN 1 BALL BEAT 10,000?"
      this._renderVsTitleHook(ctx, pal);

      // 2. Dual Towers (Tubes) with Floor Rungs
      this._renderVsTower(ctx, this.leftTrack, pal, '#00f0ff', this.leftFloorScale, this.leftMilestones, true);
      this._renderVsTower(ctx, this.rightTrack, pal, '#ff2a85', this.rightFloorScale, this.rightMilestones, false);

      // 3. Central Neon VS Emblem
      this._renderVsCenterEmblem(ctx, pal);

      // 4. Render Right Avalanche (Liquid Particle Flood)
      this._renderRightAvalanche(ctx, pal);

      // 5. Render Left Swarm (Specular 3D Spheres & Plasma Flood)
      this._renderLeftSwarm(ctx, pal);

      // 6. Wavefront Floating Badges
      this._renderVsWavefrontBadges(ctx, pal);
    }

    _renderVsTitleHook(ctx, pal) {
      ctx.save();
      const cx = 540;

      // Line 1: "CAN 1 BALL" (Cyan Neon Bloom)
      ctx.textAlign = 'center';
      ctx.font = '950 56px Inter, system-ui, sans-serif';
      ctx.shadowColor = '#00f0ff';
      ctx.shadowBlur = 32;
      ctx.fillStyle = '#00f0ff';
      ctx.fillText('CAN 1 BALL', cx, 98);

      // Crisp inner core
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#ffffff';
      ctx.fillText('CAN 1 BALL', cx, 98);

      // Line 2: "BEAT 10,000?" (Magenta Neon Bloom)
      ctx.font = '950 58px Inter, system-ui, sans-serif';
      ctx.shadowColor = '#ff2a85';
      ctx.shadowBlur = 34;
      ctx.fillStyle = '#ff2a85';
      ctx.fillText('BEAT 10,000?', cx, 160);

      ctx.shadowBlur = 0;
      ctx.fillStyle = '#ffffff';
      ctx.fillText('BEAT 10,000?', cx, 160);

      // Digital Stopwatch Ticker
      const elapsed = Math.max(0, this.simTime - this.stateAPeriod);
      const minutes = Math.floor(elapsed / 60);
      const seconds = (elapsed % 60).toFixed(1).padStart(4, '0');
      const timeStr = `${minutes}:${seconds}`;

      ctx.fillStyle = pal.dark ? 'rgba(255, 255, 255, 0.75)' : 'rgba(0, 0, 0, 0.65)';
      ctx.font = '800 22px "JetBrains Mono", monospace, sans-serif';
      ctx.fillText(timeStr, cx, 198);

      ctx.restore();
    }

    _renderVsTower(ctx, track, pal, accentColor, floorScales, milestones, isLeft) {
      ctx.save();

      // Header Score Card above tower
      const cardY = 215;
      ctx.textAlign = 'center';

      // Giant Counter with spring bounce
      ctx.fillStyle = accentColor;
      ctx.shadowColor = accentColor;
      ctx.shadowBlur = 18;
      ctx.font = '950 48px Inter, system-ui, sans-serif';
      ctx.fillText(track.displayCount.toLocaleString(), track.x + track.w * 0.5, cardY + 40);
      ctx.shadowBlur = 0;

      // Subtitle: "BALLS · FLOOR X/10"
      ctx.fillStyle = pal.dark ? '#ffffff' : '#0f172a';
      ctx.font = '800 16px Inter, sans-serif';
      ctx.fillText(`BALLS · FLOOR ${track.currentFloor}/${this.floorCount}`, track.x + track.w * 0.5, cardY + 65);

      // Rule Pill
      ctx.fillStyle = accentColor;
      ctx.font = '850 15px Inter, sans-serif';
      ctx.fillText(track.rule, track.x + track.w * 0.5, cardY + 88);

      // Glass Tube Bed
      ctx.fillStyle = pal.dark ? 'rgba(10, 16, 32, 0.72)' : 'rgba(255, 255, 255, 0.88)';
      ctx.beginPath();
      ctx.roundRect(track.x, track.y, track.w, track.h, 24);
      ctx.fill();

      // Outer Glowing Rail
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 3.5;
      ctx.shadowColor = accentColor;
      ctx.shadowBlur = 20;
      ctx.stroke();
      ctx.shadowBlur = 0;

      // 10 Floor Rungs
      for (let i = 0; i < this.floorCount; i++) {
        const fy = this.floorY[i];
        const scale = floorScales[i] || 1.0;

        ctx.save();
        ctx.translate(track.x + track.w * 0.5, fy);
        ctx.scale(scale, scale);

        // Floor divider line
        ctx.strokeStyle = pal.dark ? 'rgba(255, 255, 255, 0.22)' : 'rgba(0, 0, 0, 0.15)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-track.w * 0.46, 0);
        ctx.lineTo(track.w * 0.46, 0);
        ctx.stroke();

        // Floor label (F1, F2...)
        ctx.fillStyle = pal.dark ? 'rgba(255, 255, 255, 0.55)' : 'rgba(0, 0, 0, 0.45)';
        ctx.font = '800 13px Inter, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(`F${i + 1}`, -track.w * 0.46 + 6, -6);

        // Center Milestone Pill Badge
        const pillW = 100, pillH = 26;
        ctx.fillStyle = pal.dark ? 'rgba(5, 10, 22, 0.90)' : 'rgba(240, 245, 255, 0.92)';
        ctx.strokeStyle = accentColor;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.roundRect(-pillW * 0.5, -pillH * 0.5, pillW, pillH, 8);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = accentColor;
        ctx.font = '900 14px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(milestones[i].toLocaleString(), 0, 0);

        ctx.restore();
      }

      ctx.restore();
    }

    _renderVsCenterEmblem(ctx, pal) {
      ctx.save();
      const cx = 540;
      const cy = 960;

      // Pulsing Neon Glow Ring
      const pulse = 1.0 + Math.sin(this.simTime * 5) * 0.08;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(pulse, pulse);

      ctx.fillStyle = pal.dark ? '#0a0f1d' : '#ffffff';
      ctx.strokeStyle = pal.dark ? 'rgba(255, 255, 255, 0.35)' : 'rgba(0, 0, 0, 0.15)';
      ctx.lineWidth = 3;
      ctx.shadowColor = '#ff2a85';
      ctx.shadowBlur = 18;

      ctx.beginPath();
      ctx.arc(0, 0, 36, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = '950 26px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('VS', 0, 1);

      ctx.restore();
      ctx.restore();
    }

    _renderRightAvalanche(ctx, pal) {
      if (this.simTime < this.stateAPeriod) return;

      const track = this.rightTrack;
      const topY = track.y + 12;
      const waveY = Math.min(track.y + track.h - 15, this.rightWaveY);
      if (waveY <= topY) return;

      ctx.save();

      // Clip inside right track tube
      ctx.beginPath();
      ctx.roundRect(track.x + 8, track.y + 8, track.w - 16, track.h - 16, 18);
      ctx.clip();

      // Dense glowing pink particle liquid body
      const grad = ctx.createLinearGradient(0, topY, 0, waveY);
      grad.addColorStop(0, 'rgba(255, 42, 133, 0.40)');
      grad.addColorStop(0.7, 'rgba(255, 42, 133, 0.82)');
      grad.addColorStop(1, 'rgba(255, 120, 180, 0.98)');

      ctx.fillStyle = grad;
      ctx.fillRect(track.x + 10, topY, track.w - 20, waveY - topY);

      // Stippled particle dots for granular sand/mob texture
      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      const stepX = 14, stepY = 12;
      for (let y = topY + 10; y < waveY - 8; y += stepY) {
        const offset = (Math.floor(y / stepY) % 2) * 7;
        for (let x = track.x + 20 + offset; x < track.x + track.w - 20; x += stepX) {
          ctx.beginPath();
          ctx.arc(x, y, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Wavefront bottom edge highlight
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = '#ff2a85';
      ctx.shadowBlur = 18;
      ctx.fillRect(track.x + 10, waveY - 4, track.w - 20, 5);

      ctx.restore();
    }

    _renderLeftSwarm(ctx, pal) {
      if (this.simTime < this.stateAPeriod) return;

      const track = this.leftTrack;
      ctx.save();

      // Clip inside left tube
      ctx.beginPath();
      ctx.roundRect(track.x + 8, track.y + 8, track.w - 16, track.h - 16, 18);
      ctx.clip();

      const count = this.leftTrack.ballCount;

      // When swarm explodes past 1,000, render dense plasma flood body
      if (count >= 1024) {
        const topY = track.y + 12;
        const waveY = Math.min(track.y + track.h - 15, this.leftLeadY + 20);

        const grad = ctx.createLinearGradient(0, topY, 0, waveY);
        grad.addColorStop(0, 'rgba(0, 240, 255, 0.35)');
        grad.addColorStop(0.75, 'rgba(0, 240, 255, 0.85)');
        grad.addColorStop(1, 'rgba(200, 250, 255, 0.98)');

        ctx.fillStyle = grad;
        ctx.fillRect(track.x + 10, topY, track.w - 20, waveY - topY);

        // Stippled cyan particles
        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        const stepX = 12, stepY = 10;
        for (let y = topY + 10; y < waveY - 8; y += stepY) {
          const offset = (Math.floor(y / stepY) % 2) * 6;
          for (let x = track.x + 20 + offset; x < track.x + track.w - 20; x += stepX) {
            ctx.beginPath();
            ctx.arc(x, y, 2.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Render individual high-fidelity 3D specular spheres
      for (const b of this.vsBalls) {
        ctx.save();
        ctx.translate(b.x, b.y);

        // Specular Radial Gradient
        const grad = ctx.createRadialGradient(-b.radius * 0.35, -b.radius * 0.35, 1, 0, 0, b.radius);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.4, '#00f0ff');
        grad.addColorStop(1, '#0284c7');

        ctx.fillStyle = grad;
        ctx.shadowColor = 'rgba(0, 240, 255, 0.65)';
        ctx.shadowBlur = count > 100 ? 4 : 12;

        ctx.beginPath();
        ctx.arc(0, 0, b.radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }

      ctx.restore();
    }

    _renderVsWavefrontBadges(ctx, pal) {
      if (this.simTime < this.stateAPeriod) return;

      // Floating Live Wavefront Badge on Left
      if (this.leftLeadY > this.leftTrack.y + 40 && this.leftLeadY < this.leftTrack.y + this.leftTrack.h - 10) {
        ctx.save();
        const badgeX = this.leftTrack.x + this.leftTrack.w * 0.5;
        const badgeY = this.leftLeadY;
        const countStr = this.leftTrack.displayCount.toLocaleString();

        ctx.fillStyle = 'rgba(5, 12, 28, 0.94)';
        ctx.strokeStyle = '#00f0ff';
        ctx.lineWidth = 2.5;
        ctx.shadowColor = '#00f0ff';
        ctx.shadowBlur = 16;

        const w = Math.max(90, countStr.length * 16 + 24);
        ctx.beginPath();
        ctx.roundRect(badgeX - w * 0.5, badgeY - 18, w, 36, 12);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.font = '950 18px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(countStr, badgeX, badgeY);

        ctx.restore();
      }

      // Floating Live Wavefront Badge on Right
      if (this.rightWaveY > this.rightTrack.y + 40 && this.rightWaveY < this.rightTrack.y + this.rightTrack.h - 10) {
        ctx.save();
        const badgeX = this.rightTrack.x + this.rightTrack.w * 0.5;
        const badgeY = this.rightWaveY;
        const countStr = this.rightTrack.displayCount.toLocaleString();

        ctx.fillStyle = 'rgba(28, 6, 18, 0.94)';
        ctx.strokeStyle = '#ff2a85';
        ctx.lineWidth = 2.5;
        ctx.shadowColor = '#ff2a85';
        ctx.shadowBlur = 16;

        const w = Math.max(90, countStr.length * 16 + 24);
        ctx.beginPath();
        ctx.roundRect(badgeX - w * 0.5, badgeY - 18, w, 36, 12);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.font = '950 18px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(countStr, badgeX, badgeY);

        ctx.restore();
      }
    }

    // =========================================================================
    // Classic Mode Scene Renderer
    // =========================================================================
    _renderClassicScene(ctx, pal) {
      // 1. HUD Header & Stats
      this._renderHUD(ctx, pal);

      // 2. 3D Track Bed & Glowing Glass Rails
      this._renderTrackRails(ctx, pal);

      // 3. Multiplier Gates
      this._renderGates(ctx, pal);

      // 4. Boss Vault / Fortress (or Shattered Chunks)
      if (!this.vaultDestroyed) {
        this._renderBossVault(ctx, pal);
      } else {
        this._renderVaultChunks(ctx, pal);
      }

      // 5. Enemy Balls (Red Hordes)
      this._renderEnemyBalls(ctx, pal);

      // 6. Player Swarm (3D Specular Spheres)
      this._renderPlayerSwarm(ctx, pal);

      // 7. Player Cannon Turret at Bottom
      this._renderTurret(ctx, pal);
    }

    _renderHUD(ctx, pal) {
      const cardX = 60, cardY = 50, cardW = 960, cardH = 150;

      ctx.save();
      ctx.fillStyle = pal.cardBg;
      ctx.strokeStyle = pal.cardBorder;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, 20);
      ctx.fill();
      ctx.stroke();

      // Top Title Hook
      ctx.fillStyle = pal.accentCyan;
      ctx.font = '900 24px Inter, system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('🚀 MOB MULTIPLIER RUSH · PICK THE RIGHT GATE', cardX + 36, cardY + 44);

      // Swarm Size Ticker
      ctx.fillStyle = pal.textMuted;
      ctx.font = '700 16px Inter, sans-serif';
      ctx.fillText('ACTIVE SWARM', cardX + 36, cardY + 86);

      ctx.fillStyle = pal.accentCyan;
      ctx.font = '950 48px Inter, sans-serif';
      ctx.fillText(`${this.playerBalls.length}`, cardX + 36, cardY + 132);

      // Boss Vault HP Bar in Center
      const barX = cardX + 320;
      const barY = cardY + 76;
      const barW = 340;
      const barH = 36;
      const hpRatio = Math.max(0, this.vaultHp / this.vaultMaxHp);

      ctx.fillStyle = pal.dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)';
      ctx.beginPath();
      ctx.roundRect(barX, barY, barW, barH, 10);
      ctx.fill();

      if (hpRatio > 0) {
        ctx.fillStyle = pal.accentGold;
        ctx.shadowColor = pal.accentGold;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.roundRect(barX, barY, barW * hpRatio, barH, 10);
        ctx.fill();
        ctx.shadowBlur = 0;
      }

      ctx.fillStyle = '#ffffff';
      ctx.font = '800 16px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`VAULT HP: ${this.vaultHp} / ${this.vaultMaxHp}`, barX + barW * 0.5, barY + 24);

      // Score on Right
      ctx.textAlign = 'right';
      ctx.fillStyle = pal.textMuted;
      ctx.font = '700 16px Inter, sans-serif';
      ctx.fillText('SCORE', cardX + cardW - 36, cardY + 54);

      ctx.fillStyle = pal.textMain;
      ctx.font = '950 48px Inter, sans-serif';
      ctx.fillText(this.score.toString(), cardX + cardW - 36, cardY + 116);

      ctx.restore();
    }

    _renderTrackRails(ctx, pal) {
      ctx.save();

      // Track Bed
      ctx.fillStyle = pal.trackBed;
      ctx.beginPath();
      ctx.roundRect(this.trackX, this.trackTopY, this.trackW, this.trackH, 28);
      ctx.fill();
      if (!pal.dark) {
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.08)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // 3D Glass Tube Rails (Left and Right)
      const railW = 14;

      // Left Rail
      ctx.fillStyle = pal.railBorder;
      ctx.shadowColor = pal.railGlow;
      ctx.shadowBlur = 20;
      ctx.beginPath();
      ctx.roundRect(this.trackX - railW, this.trackTopY, railW, this.trackH, 7);
      ctx.fill();

      // Right Rail
      ctx.beginPath();
      ctx.roundRect(this.trackX + this.trackW, this.trackTopY, railW, this.trackH, 7);
      ctx.fill();
      ctx.shadowBlur = 0;

      // Rail Highlights
      ctx.fillStyle = pal.railInner;
      ctx.fillRect(this.trackX - railW + 4, this.trackTopY + 10, railW - 8, this.trackH - 20);
      ctx.fillRect(this.trackX + this.trackW + 4, this.trackTopY + 10, railW - 8, this.trackH - 20);

      ctx.restore();
    }

    _renderGates(ctx, pal) {
      for (const row of this.gateRows) {
        for (const gate of [row.left, row.right]) {
          ctx.save();
          const cx = gate.x + gate.w * 0.5;
          const cy = row.y;
          ctx.translate(cx, cy);
          ctx.scale(gate.punchScale, gate.punchScale);

          const bg = gate.isBad ? pal.gateBadBg : pal.gateGoodBg;
          const border = gate.isBad ? pal.gateBadBorder : pal.gateGoodBorder;

          // Gate Glass Panel
          ctx.fillStyle = bg;
          ctx.strokeStyle = border;
          ctx.lineWidth = 3;
          ctx.shadowColor = border;
          ctx.shadowBlur = gate.flashT > 0 ? 32 : 16;

          ctx.beginPath();
          ctx.roundRect(-gate.w * 0.5, -row.h * 0.5, gate.w, row.h, 12);
          ctx.fill();
          ctx.stroke();

          // Gate Text Badge
          ctx.fillStyle = pal.dark ? '#ffffff' : (gate.isBad ? '#dc2626' : '#0284c7');
          ctx.font = '950 30px Inter, system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`${gate.op}${gate.val}`, 0, 0);

          ctx.restore();
        }
      }
    }

    _renderBossVault(ctx, pal) {
      ctx.save();
      const cy = this.vaultY + this.vaultRecoil;

      // Vault Box
      ctx.fillStyle = pal.vaultBg;
      ctx.strokeStyle = pal.vaultBorder;
      ctx.lineWidth = 4;
      ctx.shadowColor = pal.vaultGlow;
      ctx.shadowBlur = 24;

      ctx.beginPath();
      ctx.roundRect(this.vaultX - this.vaultW * 0.5, cy - this.vaultH * 0.5, this.vaultW, this.vaultH, 20);
      ctx.fill();
      ctx.stroke();

      // Vault Emblem
      ctx.font = '42px "Segoe UI Emoji", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🏰', this.vaultX, cy + 8);

      ctx.fillStyle = pal.accentGold;
      ctx.font = '900 22px Inter, sans-serif';
      ctx.fillText('BOSS VAULT', this.vaultX, cy + 42);

      ctx.restore();
    }

    _renderVaultChunks(ctx, pal) {
      for (const c of this.vaultChunks) {
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(c.rot);
        ctx.fillStyle = c.color;
        ctx.fillRect(-c.w * 0.5, -c.h * 0.5, c.w, c.h);
        ctx.restore();
      }
    }

    _renderPlayerSwarm(ctx, pal) {
      for (const b of this.playerBalls) {
        ctx.save();
        ctx.translate(b.x, b.y);

        const grad = ctx.createRadialGradient(-3, -3, 1, 0, 0, b.radius);
        grad.addColorStop(0, pal.playerBallSpec);
        grad.addColorStop(0.35, pal.playerBall);
        grad.addColorStop(1, '#0284c7');

        ctx.fillStyle = grad;
        ctx.shadowColor = pal.playerBallGlow;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(0, 0, b.radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }
    }

    _renderEnemyBalls(ctx, pal) {
      for (const eb of this.enemyBalls) {
        ctx.save();
        ctx.translate(eb.x, eb.y);

        const grad = ctx.createRadialGradient(-4, -4, 1, 0, 0, eb.radius);
        grad.addColorStop(0, '#fca5a5');
        grad.addColorStop(0.4, pal.enemyBall);
        grad.addColorStop(1, '#991b1b');

        ctx.fillStyle = grad;
        ctx.shadowColor = pal.enemyBallGlow;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(0, 0, eb.radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }
    }

    _renderTurret(ctx, pal) {
      ctx.save();
      const cy = this.cannonY + this.cannonRecoil;
      ctx.translate(this.cannonX, cy);
      ctx.rotate(this.cannonAngle);

      // Aiming laser guide
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.25)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 8]);
      ctx.beginPath();
      ctx.moveTo(0, -50);
      ctx.lineTo(0, -320);
      ctx.stroke();
      ctx.setLineDash([]);

      // Cannon Base Socle
      ctx.fillStyle = pal.cannonBody;
      ctx.strokeStyle = pal.cannonBarrel;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-42, 10, 84, 34, 10);
      ctx.fill();
      ctx.stroke();

      // Barrel
      ctx.fillStyle = pal.cannonBarrel;
      ctx.shadowColor = pal.accentCyan;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.roundRect(-16, -42, 32, 54, 8);
      ctx.fill();

      // Muzzle Ring
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(-20, -48, 40, 10, 4);
      ctx.fill();

      // Muzzle Flash
      if (this.muzzleFlashT > 0) {
        ctx.fillStyle = '#ffffff';
        ctx.shadowColor = '#00f0ff';
        ctx.shadowBlur = 28;
        ctx.beginPath();
        ctx.arc(0, -52, 16, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();

      // Render shell casings
      for (const s of this.shellCasings) {
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(s.rot);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(-3, -7, 6, 14);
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

    _renderConfetti(ctx) {
      for (const c of this.confetti) {
        const alpha = Math.max(0, c.life / c.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(c.x, c.y);
        ctx.rotate(c.rot);
        ctx.fillStyle = c.color;
        ctx.fillRect(-c.w * 0.5, -c.h * 0.5, c.w, c.h);
        ctx.restore();
      }
    }

    _renderFloatingText(ctx) {
      for (const t of this.floatingTexts) {
        const alpha = Math.max(0, t.life / t.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = t.color;
        ctx.font = '950 30px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(t.text, t.x, t.y);
        ctx.restore();
      }
    }

    _renderStateAOverlay(ctx, pal) {
      const cardW = 860, cardH = 240;
      const cardX = (this.width - cardW) / 2;
      const cardY = 1100;

      ctx.save();
      ctx.fillStyle = pal.cardBg;
      ctx.strokeStyle = pal.accentCyan;
      ctx.lineWidth = 3;
      ctx.shadowColor = pal.accentCyan;
      ctx.shadowBlur = 24;

      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, 20);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = pal.accentCyan;
      ctx.font = '950 36px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(this.isVs ? '⚡ CAN 1 BALL BEAT 10,000? ⚡' : '🚀 MOB MULTIPLIER RUSH 🚀', 540, cardY + 70);

      ctx.fillStyle = pal.textMain;
      ctx.font = '700 24px Inter, sans-serif';
      ctx.fillText(this.isVs ? 'EXPONENTIAL (×4 EVERY FLOOR) VS LINEAR (+1,000)' : 'PICK THE RIGHT GATES · MULTIPLY YOUR SWARM', 540, cardY + 125);

      ctx.fillStyle = pal.textMuted;
      ctx.font = '600 20px Inter, sans-serif';
      ctx.fillText(this.isVs ? 'WATCH THE EXPONENTIAL INFLECTION CURVE!' : 'OVERPOWER ENEMY RED HORDES · DEMOLISH THE VAULT!', 540, cardY + 180);

      ctx.restore();
    }

    _renderStateCOverlay(ctx, pal) {
      const cardW = 900, cardH = 480;
      const cardX = (this.width - cardW) / 2;
      const cardY = (this.height - cardH) / 2;

      ctx.save();
      ctx.fillStyle = pal.cardBg;
      ctx.strokeStyle = pal.accentGold;
      ctx.lineWidth = 3.5;
      ctx.shadowColor = pal.accentGold;
      ctx.shadowBlur = 36;

      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, 24);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.font = '90px "Segoe UI Emoji", sans-serif';
      ctx.fillText('🏆💥', 540, cardY + 115);

      ctx.fillStyle = pal.accentGold;
      ctx.font = '950 46px Inter, system-ui, sans-serif';
      const victoryTitle = this.isVs ? 'CAN 1 BALL BEAT 10,000? YES!' : (this.vaultDestroyed ? 'BOSS VAULT DEMOLISHED!' : 'TIME LIMIT REACHED');
      ctx.fillText(victoryTitle, 540, cardY + 185);

      ctx.fillStyle = pal.textMain;
      ctx.font = '800 26px Inter, sans-serif';
      if (this.isVs) {
        ctx.fillText(`EXPONENTIAL PEAK: ${this.leftTrack.ballCount.toLocaleString()} BALLS!`, 540, cardY + 240);
      } else {
        ctx.fillText(`FINAL SCORE: ${this.score} PTS · PEAK SWARM: ${this.maxSwarmSize}`, 540, cardY + 240);
      }

      const stats = this.isVs ? [
        { label: 'EXPONENTIAL', val: this.leftTrack.ballCount.toLocaleString() },
        { label: 'LINEAR GIANT', val: this.rightTrack.ballCount.toLocaleString() },
        { label: 'ADVANTAGE', val: `${(this.leftTrack.ballCount / Math.max(1, this.rightTrack.ballCount)).toFixed(1)}×` }
      ] : [
        { label: 'PEAK SWARM', val: this.maxSwarmSize.toString() },
        { label: 'GATES CROSSED', val: this.gatesCrossed.toString() },
        { label: 'CLEAR TIME', val: `${(this.finishTime || this.simTime).toFixed(1)}s` }
      ];

      stats.forEach((s, idx) => {
        const bx = cardX + 50 + idx * 270;
        const by = cardY + 285;
        ctx.fillStyle = pal.dark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)';
        ctx.beginPath();
        ctx.roundRect(bx, by, 250, 90, 14);
        ctx.fill();

        ctx.fillStyle = pal.textMuted;
        ctx.font = '800 15px Inter, sans-serif';
        ctx.fillText(s.label, bx + 125, by + 32);

        ctx.fillStyle = idx === 0 ? pal.accentCyan : (idx === 1 ? pal.accentPink : pal.accentGold);
        ctx.font = '950 28px Inter, sans-serif';
        ctx.fillText(s.val, bx + 125, by + 70);
      });

      ctx.fillStyle = pal.accentGold;
      ctx.font = '900 22px Inter, sans-serif';
      ctx.fillText('PURE EXPONENTIAL MOB MULTIPLICATION ACHIEVED', 540, cardY + 435);

      ctx.restore();
    }
  }

  function rowTierFromVal(val) {
    if (val <= 5) return 1;
    if (val <= 15) return 2;
    if (val <= 30) return 3;
    return 4;
  }

  return { MobMultiplierRushGame, THEME_PALETTES };
});
