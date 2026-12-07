// Mob Multiplier Rush — Classic mode ("Pick the Right Gate"): turret, multiplier gates, enemy mobs and boss vault siege.
// Prototype mix-in: methods run with `this` bound to a MobMultiplierRushGame instance.
// Loaded after game-adapter.js (browser) or required by it (Node).

(function (root, factory) {
  const methods = factory();
  if (typeof module === 'object' && module.exports) module.exports = methods;
  else root.MobMultiplierRushGame.mixin(methods);
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function rowTierFromVal(val) {
    if (val <= 5) return 1;
    if (val <= 15) return 2;
    if (val <= 30) return 3;
    return 4;
  }

  return {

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
    },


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
    },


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
    },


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
    },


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
    },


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
    },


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
    },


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
    },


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
    },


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
    },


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
    },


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
    },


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
  };
});
