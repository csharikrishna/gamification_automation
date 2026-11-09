// Universal GameAdapter for Mob Multiplier Rush ("Pick the Right Gate")
// Reuses the S-Tier visual components from Multiplying Ball Race:
// 3D specular glowing spheres, neon glass tube rails, glowing math gates,
// animated recoil cannon, mid-track enemy clashes, and explosive Boss Vault demolition.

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
      bg: '#05070f',
      bgGlow: '#0a1024',
      gridDot: 'rgba(255, 255, 255, 0.04)',
      trackBed: 'rgba(12, 18, 36, 0.75)',
      railBorder: '#00f0ff',
      railGlow: 'rgba(0, 240, 255, 0.35)',
      railInner: '#0284c7',
      cannonBody: '#1e293b',
      cannonBarrel: '#00f0ff',
      playerBall: '#00f0ff',
      playerBallGlow: 'rgba(0, 240, 255, 0.5)',
      playerBallSpec: '#ffffff',
      enemyBall: '#ef4444',
      enemyBallGlow: 'rgba(239, 68, 68, 0.5)',
      gateGoodBg: 'rgba(0, 240, 255, 0.18)',
      gateGoodBorder: '#00f0ff',
      gateBadBg: 'rgba(239, 68, 68, 0.22)',
      gateBadBorder: '#ef4444',
      vaultBg: 'rgba(24, 16, 36, 0.92)',
      vaultBorder: '#f59e0b',
      vaultGlow: 'rgba(245, 158, 11, 0.4)',
      cardBg: 'rgba(10, 14, 28, 0.94)',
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
      bg: '#f4f7fb',
      bgGlow: '#e0e7ff',
      gridDot: 'rgba(0, 0, 0, 0.04)',
      trackBed: 'rgba(255, 255, 255, 0.85)',
      railBorder: '#0284c7',
      railGlow: 'rgba(2, 132, 199, 0.22)',
      railInner: '#38bdf8',
      cannonBody: '#334155',
      cannonBarrel: '#0284c7',
      playerBall: '#0284c7',
      playerBallGlow: 'rgba(2, 132, 199, 0.35)',
      playerBallSpec: '#ffffff',
      enemyBall: '#dc2626',
      enemyBallGlow: 'rgba(220, 38, 38, 0.35)',
      gateGoodBg: 'rgba(2, 132, 199, 0.14)',
      gateGoodBorder: '#0284c7',
      gateBadBg: 'rgba(220, 38, 38, 0.14)',
      gateBadBorder: '#dc2626',
      vaultBg: 'rgba(255, 255, 255, 0.96)',
      vaultBorder: '#d97706',
      vaultGlow: 'rgba(217, 119, 6, 0.25)',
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

      // Theme
      const rawTheme = (this.config.theme || 'dark_arcade').toLowerCase();
      this.theme = (rawTheme === 'light' || rawTheme === 'light_clean') ? 'light_clean' : 'dark_arcade';

      // Canvas dimensions (1080x1920 portrait)
      this.width = 1080;
      this.height = 1920;

      // Track Layout
      this.trackX = 140;
      this.trackW = 800;
      this.trackTopY = 300;
      this.trackBottomY = 1720;
      this.trackH = this.trackBottomY - this.trackTopY;

      // Game Specific Configuration
      const gameSpec = this.config.gameSpecific || {};

      // Player Cannon state at bottom
      this.cannonX = 540;
      this.cannonY = 1660;
      this.cannonTargetX = 540;
      this.cannonAngle = 0;
      this.cannonRecoil = 0;
      this.cannonRecoilVel = 0;
      this.fireInterval = gameSpec.fireInterval || 0.12; // 8.3 balls/sec base stream
      this.fireTimer = 0;
      this.totalFired = 0;
      this.ballSpeed = gameSpec.ballSpeed || 880; // px/s upward

      // Active player balls: array of { x, y, vx, vy, radius, trail, id }
      this.playerBalls = [];
      this.nextBallId = 1;

      // Enemy Mobs state: array of { x, y, vx, vy, radius, hp }
      this.enemyBalls = [];
      this.enemySpawnTimer = 0;
      this.enemySpawnInterval = gameSpec.enemySpawnInterval || 1.1;

      // Multiplier Gates: 3 distinct sequential gate rows along the track
      this.gateRows = [];
      this._setupGates(gameSpec);

      // Boss Vault at Top of Track
      this.vaultMaxHp = gameSpec.vaultHp || this.config.vaultHp || 500;
      this.vaultHp = this.vaultMaxHp;
      this.vaultX = 540;
      this.vaultY = this.trackTopY + 40;
      this.vaultW = 440;
      this.vaultH = 120;
      this.vaultRecoil = 0;
      this.vaultRecoilVel = 0;
      this.vaultDestroyed = false;

      // Debris / Shatter Chunks on Vault Destruction
      this.vaultChunks = [];

      // Particles & Floating Text Feedback
      this.particles = [];
      this.floatingTexts = [];

      // Metrics & Events
      this.events = [];
      this.audioEvents = [];
      this.score = 0;
      this.maxSwarmSize = 0;
      this.gatesCrossed = 0;
      this.enemiesDefeated = 0;

      // Lifecycle Timing: State A (0 - 1.2s), State B (1.2s - finish), State C (finish)
      this.stateAPeriod = 1.2;
    }

    _setupGates(gameSpec) {
      // 3 Checkpoint rows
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
          h: 46,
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
      if (this.finished && this.vaultDestroyed) {
        // Let victory particles and confetti settle during State C
        this.simTime += dt;
        this.frameIndex++;
        this._updateParticles(dt);
        this._updateVaultChunks(dt);
        return;
      }

      this.simTime += dt;
      this.frameIndex++;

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

      // 3. Cannon Recoil Spring Physics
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

      // 4. Update Player Swarm Physics
      this._updatePlayerBalls(dt);

      // 5. Update & Spawn Enemy Waves
      if (this.simTime >= this.stateAPeriod + 0.8 && !this.finished) {
        this._updateEnemyWaves(dt);
      }

      // 6. Multiplier Gate Trigger & Crossing Detection
      this._updateGateCollisions(dt);

      // 7. Swarm vs Enemy Clash Collisions
      this._updateCombatClashes(dt);

      // 8. Swarm vs Boss Vault Siege
      this._updateVaultSiege(dt);

      // 9. Particles, Debris & Floating Text
      this._updateParticles(dt);
      this._updateVaultChunks(dt);

      // Track Max Swarm Size
      if (this.playerBalls.length > this.maxSwarmSize) {
        this.maxSwarmSize = this.playerBalls.length;
      }

      // 10. Match Completion Check
      if (!this.finished) {
        if (this.vaultHp <= 0) {
          this._triggerVaultDemolitionVictory();
        } else if (this.simTime >= this.matchDuration) {
          this.finished = true;
          this.finishTime = this.simTime;
          this.finishReason = 'TIME_LIMIT_REACHED';
          this.winner = {
            name: 'SWARM COMMANDEER',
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
      // Find the next active gate row that is ahead of cannon and has optimal multiplier
      // Weave cannon smoothly toward the higher-multiplier gate side
      let targetX = 540;

      // Cycle target between the best gates on the track based on time
      const nextGate = this.gateRows.find(r => r.y > 600);
      if (nextGate) {
        const leftVal = nextGate.left.isBad ? -100 : (nextGate.left.op === '×' ? nextGate.left.val * 20 : nextGate.left.val);
        const rightVal = nextGate.right.isBad ? -100 : (nextGate.right.op === '×' ? nextGate.right.val * 20 : nextGate.right.val);

        // Add a gentle organic sweeping oscillation (autonomous trick weave)
        const sweep = Math.sin(this.simTime * 2.2) * 110;
        if (rightVal >= leftVal) {
          targetX = nextGate.right.x + nextGate.right.w * 0.5 + sweep;
        } else {
          targetX = nextGate.left.x + nextGate.left.w * 0.5 + sweep;
        }
      }

      // Clamp target within track boundaries
      const minX = this.trackX + 60;
      const maxX = this.trackX + this.trackW - 60;
      targetX = Math.max(minX, Math.min(maxX, targetX));

      // Smooth lerp
      this.cannonX += (targetX - this.cannonX) * Math.min(1.0, dt * 6.5);
      this.cannonAngle = (targetX - this.cannonX) * 0.0018;
    }

    _spawnPlayerBall(x = null, y = null, vx = 0, vy = null, crossedRows = null) {
      const spawnX = x ?? (this.cannonX + this.rng.range(-12, 12));
      const spawnY = y ?? (this.cannonY - 30);
      const spawnVy = vy ?? (-this.ballSpeed + this.rng.range(-40, 40));
      const spawnVx = vx || (Math.sin(this.cannonAngle) * 200 + this.rng.range(-35, 35));

      const ballCrossed = new Set(crossedRows || []);

      this.playerBalls.push({
        id: this.nextBallId++,
        x: spawnX,
        y: spawnY,
        vx: spawnVx,
        vy: spawnVy,
        radius: 9,
        wobblePhase: this.rng.range(0, Math.PI * 2),
        crossedRows: ballCrossed,
        trail: []
      });

      this.totalFired++;
      this.cannonRecoil = 12; // kick barrel back

      // Audio pop for shot
      if (this.totalFired % 3 === 0) {
        this._emitAudio('bounce', 480, 0.04, 0.6);
      }
    }

    _updatePlayerBalls(dt) {
      const minX = this.trackX + 16;
      const maxX = this.trackX + this.trackW - 16;

      for (let i = this.playerBalls.length - 1; i >= 0; i--) {
        const b = this.playerBalls[i];

        // Motion physics
        b.x += b.vx * dt;
        b.y += b.vy * dt;

        // Subtle lateral crowd sway
        b.x += Math.sin(this.simTime * 8 + b.wobblePhase) * 16 * dt;

        // Lateral track rail bouncing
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

        // Spawn a line of 3 to 6 red enemies marching down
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
        // Animate gate punch
        for (const gate of [row.left, row.right]) {
          if (gate.flashT > 0) gate.flashT = Math.max(0, gate.flashT - dt);
          if (gate.punchScale > 1.0) {
            gate.punchScale = Math.max(1.0, gate.punchScale - dt * 3.5);
          }
        }

        // Check each ball crossing row.y
        for (let i = this.playerBalls.length - 1; i >= 0; i--) {
          const b = this.playerBalls[i];
          if (!b) continue;

          b.crossedRows = b.crossedRows || new Set();
          if (b.crossedRows.has(row.rowIdx)) continue;

          // Check if ball just crossed the horizontal gate plane upward
          const prevY = b.y - b.vy * dt;
          if (prevY >= row.y && b.y < row.y) {
            // Determine whether ball hit left or right gate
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
        // Hazard gate: destroy balls
        const killCount = Math.min(gate.val, this.playerBalls.length);
        for (let k = 0; k < killCount; k++) {
          if (this.playerBalls.length > 0) {
            const victim = this.playerBalls.pop();
            this._spawnPoofParticles(victim.x, victim.y, '#ef4444');
          }
        }
        this._emitAudio('tally', 880, 0.25, 1.4); // negative blip
        this._spawnFloatingText(`−${gate.val} HAZARD!`, gate.x + gate.w * 0.5, gate.y - 30, '#ef4444');
        return;
      }

      // Beneficial gate: Multiply or Add!
      let newCount = 0;
      if (gate.op === '×') {
        newCount = Math.max(1, (gate.val - 1) * 2);
      } else if (gate.op === '+') {
        newCount = Math.max(1, Math.min(gate.val, 15));
      }

      // Fan out cloned balls
      for (let c = 0; c < newCount; c++) {
        if (this.playerBalls.length >= 600) break; // performance swarm cap
        this._spawnPlayerBall(
          ball.x + this.rng.range(-30, 30),
          ball.y - this.rng.range(5, 30),
          this.rng.range(-140, 140),
          ball.vy + this.rng.range(-50, 50),
          ball.crossedRows
        );
      }

      this.score += newCount * 5;

      // Resonant harmonic chime & ring blast
      this._emitAudio('gate', rowTierFromVal(gate.val), 0.35, 1.5);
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
            // Clash! Eliminate both units
            this.playerBalls.splice(i, 1);
            this.enemyBalls.splice(j, 1);

            this.enemiesDefeated++;
            this.score += 25;

            // Clash spark blast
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

        // Hit vault base
        if (pb.x >= vLeft && pb.x <= vRight && pb.y <= vBottom && pb.y >= vTop) {
          this.playerBalls.splice(i, 1);
          this.vaultHp = Math.max(0, this.vaultHp - 2);
          this.score += 15;

          // Vault impact recoil & sparks
          this.vaultRecoil = 8;
          this._spawnPoofParticles(pb.x, pb.y, '#f59e0b');

          if (this.vaultHp % 10 === 0 || this.vaultHp <= 0) {
            this._emitAudio('bounce', 220, 0.18, 1.8);
          }
        }
      }

      // Vault recoil decay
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

      // Confetti & victory explosion fanfare
      for (let c = 0; c < 80; c++) {
        this.particles.push({
          x: this.vaultX + this.rng.range(-200, 200),
          y: this.vaultY + this.rng.range(-60, 60),
          vx: this.rng.range(-450, 450),
          vy: this.rng.range(-600, 200),
          radius: this.rng.range(4, 9),
          color: ['#00f0ff', '#ffd700', '#ff007f', '#10b981'][c % 4],
          life: 1.5,
          maxLife: 1.5
        });
      }

      this._emitAudio('finish', 1.0, 1.0);
    }

    _spawnGateRingParticles(x, y, color) {
      for (let i = 0; i < 18; i++) {
        const theta = (Math.PI * 2 * i) / 18;
        this.particles.push({
          x,
          y,
          vx: Math.cos(theta) * this.rng.range(120, 260),
          vy: Math.sin(theta) * this.rng.range(120, 260),
          radius: this.rng.range(3, 6),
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
        life: 0.8,
        maxLife: 0.8
      });
    }

    _updateParticles(dt) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 650 * dt; // gravity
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
        c.vy += 1100 * dt; // heavy gravity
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
        swarmSize: this.playerBalls.length,
        maxSwarmSize: this.maxSwarmSize,
        vaultHp: this.vaultHp,
        vaultMaxHp: this.vaultMaxHp,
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
        swarmSize: this.playerBalls.length,
        vaultHp: this.vaultHp,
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
        swarmSize: this.playerBalls.length,
        maxSwarmSize: this.maxSwarmSize,
        vaultHpRemaining: this.vaultHp,
        gatesCrossed: this.gatesCrossed,
        enemiesDefeated: this.enemiesDefeated,
        simTime: this.simTime
      };
    }

    getEvents() {
      return this.events;
    }

    getResult() {
      return {
        gameType: 'mob_multiplier_rush',
        winner: this.winner?.name || (this.vaultDestroyed ? 'SWARM VICTORY' : 'COMPLETED'),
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
      this.particles = [];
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

      // 1. Background
      this._renderBackground(ctx, pal);

      // 2. HUD Header & Stats
      this._renderHUD(ctx, pal);

      // 3. 3D Track Bed & Glowing Glass Rails
      this._renderTrackRails(ctx, pal);

      // 4. Multiplier Gates
      this._renderGates(ctx, pal);

      // 5. Boss Vault / Fortress (or Shattered Chunks)
      if (!this.vaultDestroyed) {
        this._renderBossVault(ctx, pal);
      } else {
        this._renderVaultChunks(ctx, pal);
      }

      // 6. Enemy Balls (Red Hordes)
      this._renderEnemyBalls(ctx, pal);

      // 7. Player Swarm (3D Specular Spheres)
      this._renderPlayerSwarm(ctx, pal);

      // 8. Player Cannon Blaster at Bottom
      this._renderCannon(ctx, pal);

      // 9. Particles & Floating Text
      this._renderParticles(ctx);
      this._renderFloatingText(ctx);

      // 10. Presentation Lifecycle Overlays (State A & State C)
      if (this.simTime < this.stateAPeriod) {
        this._renderStateAOverlay(ctx, pal);
      } else if (this.finished) {
        this._renderStateCOverlay(ctx, pal);
      }

      ctx.restore();
    }

    _renderBackground(ctx, pal) {
      // Vignette radial gradient
      const bgGrad = ctx.createRadialGradient(540, 960, 200, 540, 960, 1100);
      bgGrad.addColorStop(0, pal.bgGlow);
      bgGrad.addColorStop(1, pal.bg);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, this.width, this.height);

      // Studio grid dots
      ctx.fillStyle = pal.gridDot;
      const step = 70;
      for (let x = 35; x < this.width; x += step) {
        for (let y = 35; y < this.height; y += step) {
          ctx.beginPath();
          ctx.arc(x, y, 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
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

      // Filled HP bar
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

        // Specular 3D Sphere (Radial gradient with light source at top-left)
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

    _renderCannon(ctx, pal) {
      ctx.save();
      const cy = this.cannonY + this.cannonRecoil;
      ctx.translate(this.cannonX, cy);
      ctx.rotate(this.cannonAngle);

      // Cannon Base Socle
      ctx.fillStyle = pal.cannonBody;
      ctx.strokeStyle = pal.cannonBarrel;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-42, 10, 84, 34, 10);
      ctx.fill();
      ctx.stroke();

      // Barrel (points upward into track)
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

      ctx.restore();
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
      ctx.fillText('🚀 MOB MULTIPLIER RUSH 🚀', 540, cardY + 70);

      ctx.fillStyle = pal.textMain;
      ctx.font = '700 24px Inter, sans-serif';
      ctx.fillText('PICK THE RIGHT GATES · MULTIPLY YOUR SWARM', 540, cardY + 125);

      ctx.fillStyle = pal.textMuted;
      ctx.font = '600 20px Inter, sans-serif';
      ctx.fillText('OVERPOWER ENEMY RED HORDES · DEMOLISH THE VAULT!', 540, cardY + 180);

      ctx.restore();
    }

    _renderStateCOverlay(ctx, pal) {
      const cardW = 880, cardH = 460;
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
      ctx.fillText(this.vaultDestroyed ? '🏆💥' : '⏱️', 540, cardY + 120);

      ctx.fillStyle = pal.accentGold;
      ctx.font = '950 46px Inter, system-ui, sans-serif';
      ctx.fillText(this.vaultDestroyed ? 'BOSS VAULT DEMOLISHED!' : 'TIME LIMIT REACHED', 540, cardY + 190);

      ctx.fillStyle = pal.textMain;
      ctx.font = '800 26px Inter, sans-serif';
      ctx.fillText(`FINAL SCORE: ${this.score} PTS · PEAK SWARM: ${this.maxSwarmSize}`, 540, cardY + 245);

      const stats = [
        { label: 'PEAK SWARM', val: this.maxSwarmSize.toString() },
        { label: 'GATES CROSSED', val: this.gatesCrossed.toString() },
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
      ctx.fillText('PURE EXPONENTIAL MOB MULTIPLICATION ACHIEVED', 540, cardY + 420);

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
