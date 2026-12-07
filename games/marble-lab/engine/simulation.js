// Marble Lab Deterministic Seeded Physics Simulation Engine (1080x1920)
// Supports all 8 asymmetric modes with SpatialHashGrid, BallPool, and DetMath.

(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.MarbleLabSimulation = api.MarbleLabSimulation;
  }
})(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';

  const _PRNG = typeof PRNG !== 'undefined'
    ? PRNG
    : (typeof require !== 'undefined' ? require('../../../core/simulation/prng.js').PRNG : null);

  const _Mech = typeof MarbleLabMechanics !== 'undefined'
    ? MarbleLabMechanics
    : (typeof require !== 'undefined' ? require('./mechanics.js') : null);

  if (!_PRNG) throw new Error('PRNG not found for MarbleLabSimulation');
  if (!_Mech) throw new Error('MarbleLabMechanics not found for MarbleLabSimulation');

  const { DetMath, SpatialHashGrid, BallPool, getMaterialProps, resolveModeDefinition, buildScenario } = _Mech;

  class MarbleLabSimulation {
    constructor(config = {}) {
      this.config = config || {};
      this.seed = config.seed != null ? config.seed : 1337;
      this.rng = new _PRNG(this.seed);

      this.mode = config.mode || 'multiplication_vs_speed';
      this.modeDef = resolveModeDefinition(this.mode);
      const rules = config.rules || {};

      this.fps = config.fps || 60;
      this.durationSeconds = config.durationSeconds || rules.targetDurationSeconds || this.modeDef.defaultDuration || 18;
      this.maxEntities = rules.maxEntities || config.maxEntities || 240;
      this.winCondition = rules.winCondition || this.modeDef.winCondition || 'highest_count';
      this.scoringVersion = rules.scoringVersion === 2 ? 2 : 1;
      this.gravityMode = rules.gravityMode || this.modeDef.gravityMode || 'normal';
      this.comebackThreshold = rules.comebackThreshold != null ? rules.comebackThreshold : (this.modeDef.comebackThreshold || 4);

      this.baseGravity = config.gravity != null ? config.gravity : (this.scoringVersion === 2 && this.winCondition === 'last_standing' ? (rules.arenaRevision === 3 && this.mode === 'last_marble_standing' ? 130 : 560) : 780);
      this.gravityX = 0;
      this.gravityY = this.baseGravity;
      this.chaosGravityX = 0;
      this.chaosGravityY = this.baseGravity;
      this.nextGravityShiftTime = 0.9;

      this.minSubsteps = Math.max(2, config.substeps || 3);
      this.maxSubsteps = config.maxSubsteps || 10;
      this.substeps = this.minSubsteps;
      this.maxBallRadius = 48;
      this.simTime = 0;
      this.frameIndex = 0;
      this.isFinished = false;
      this.winner = null;
      this.result = null;

      this.events = [];
      this.nextEventSeq = 1;
      this.leader = null;
      this.leadChanges = 0;
      this.lastTensionTime = -10;
      this.lastBounceEventFrame = -10;

      this.pool = new BallPool(this.maxEntities);
      this.grid = new SpatialHashGrid(1080, 1920, 64);
      this._queryBuf = [];

      const scenario = buildScenario(this.config, this.pool, this.rng);
      this.arena = scenario.arena;
      this.teams = scenario.teams;
      this.obstacles = scenario.obstacles;
      this.gates = scenario.gates;
      this.hazards = scenario.hazards;

      this._teamMap = new Map();
      for (let i = 0; i < this.teams.length; i++) {
        this._teamMap.set(this.teams[i].id, this.teams[i]);
      }

      // Emit opening intro event at t=0
      const hook = config.openingHook || {};
      this.emitEvent('intro', {
        teamId: null,
        x: 540,
        y: 360,
        intensity: 0.9,
        lane: 'center',
        data: {
          mode: this.mode,
          headline: hook.headline || config.premise || this.mode.toUpperCase()
        }
      });
    }

    emitEvent(type, opts = {}) {
      const seq = this.nextEventSeq++;
      const id = 'evt_' + String(seq).padStart(6, '0');
      const evt = {
        id,
        type,
        time: Number(this.simTime.toFixed(4)),
        frame: this.frameIndex,
        teamId: opts.teamId !== undefined ? opts.teamId : null,
        x: opts.x !== undefined ? Number(opts.x.toFixed(2)) : 540,
        y: opts.y !== undefined ? Number(opts.y.toFixed(2)) : 960,
        intensity: opts.intensity !== undefined ? DetMath.clamp(Number(opts.intensity.toFixed(3)), 0, 1) : 0.5,
        lane: opts.lane || 'center',
        data: Object.assign({}, opts.data || {}, opts.teamId && this._teamMap.get(opts.teamId)
          ? { color: this._teamMap.get(opts.teamId).color } : {})
      };
      this.events.push(evt);
      return evt;
    }

    step(dt = 1 / 60) {
      if (this.isFinished) return;

      this.simTime += dt;
      this.frameIndex++;

      this._updateModeSystems(dt);

      // Adaptive substeps prevent high-speed tunneling through thin barriers, rotators, and gates
      let maxSpdSq = 0;
      const balls = this.pool.active;
      for (let i = 0; i < balls.length; i++) {
        const b = balls[i];
        if (!b.active || b.eliminated) continue;
        const sSq = b.vx * b.vx + b.vy * b.vy;
        if (sSq > maxSpdSq) maxSpdSq = sSq;
      }
      const maxDisp = Math.sqrt(maxSpdSq) * dt;
      const effectiveSubsteps = DetMath.clamp(Math.ceil(maxDisp / 6.5), this.minSubsteps, this.maxSubsteps);
      this.substeps = effectiveSubsteps;

      const subDt = dt / effectiveSubsteps;
      for (let s = 0; s < effectiveSubsteps; s++) {
        this._stepPhysics(subDt);
      }

      this._updateTeamsAndLeader();
      this._checkWinCondition();
    }

    _updateModeSystems(dt) {
      // Rotating obstacles
      for (let i = 0; i < this.obstacles.length; i++) {
        const obs = this.obstacles[i];
        if (obs.kind === 'rotator') {
          obs.angle += obs.angularVelocity * dt;
        }
      }

      // Sweeper hazards
      for (let i = 0; i < this.hazards.length; i++) {
        const h = this.hazards[i];
        if (h.kind === 'sweeper' && h.active) {
          h.x += h.vx * dt;
          if (h.x - h.radius < this.arena.leftX + 40) {
            h.x = this.arena.leftX + 40 + h.radius;
            h.vx = DetMath.abs(h.vx);
          } else if (h.x + h.radius > this.arena.rightX - 40) {
            h.x = this.arena.rightX - 40 - h.radius;
            h.vx = -DetMath.abs(h.vx);
          }
        }
      }

      // Shrinking safe zone for last_marble_standing / one_life_challenge
      if (this.arena.safeZone && this.arena.safeZone.active) {
        const sz = this.arena.safeZone;
        if (sz.radius > sz.minRadius) {
          sz.radius = DetMath.max(sz.minRadius, sz.radius - sz.shrinkRate * dt);
        }
      }

      // Chaos / alternating gravity
      if (this.gravityMode === 'chaos' || this.gravityMode === 'alternating') {
        if (this.simTime >= this.nextGravityShiftTime) {
          this.nextGravityShiftTime = this.simTime + (this.gravityMode === 'chaos' ? 1.6 : 2.5);
          if (this.gravityMode === 'alternating') {
            this.chaosGravityY = -this.chaosGravityY;
            this.chaosGravityX = this.rng.range(-260, 260);
          } else {
            const angle = this.rng.range(-1.1, 1.1);
            this.chaosGravityX = DetMath.sin(angle) * this.baseGravity * 0.9;
            this.chaosGravityY = DetMath.cos(angle) * this.baseGravity * (this.rng.random() < 0.25 ? -0.65 : 1.0);
          }
          this.emitEvent('gravity_shift', {
            teamId: this.teams[1] ? this.teams[1].id : null,
            x: this.mode === 'gravity_vs_chaos' ? 780 : 540,
            y: 960,
            intensity: 0.8,
            lane: this.mode === 'gravity_vs_chaos' ? 'right' : 'center',
            data: { gx: Number(this.chaosGravityX.toFixed(1)), gy: Number(this.chaosGravityY.toFixed(1)) }
          });
        }
      }

      // Comeback machine trigger
      if (this.mode === 'comeback_machine' && this.teams.length >= 2) {
        const t0 = this.teams[0];
        const t1 = this.teams[1];
        const lead = this.scoringVersion === 2 ? this._getTeamMetric(t1) : t1.activeCount + t1.score;
        const diff = lead - (this.scoringVersion === 2 ? this._getTeamMetric(t0) : t0.activeCount + t0.score);
        const deficit = this.scoringVersion === 2 ? (lead > 0 ? diff / lead : 0) : diff;
        if (deficit >= this.comebackThreshold && !t0.comebackTriggered && this.simTime >= 2.5) {
          t0.comebackTriggered = true;
          this.emitEvent('comeback_trigger', {
            teamId: t0.id,
            x: 300,
            y: 900,
            intensity: 0.95,
            lane: t0.lane,
            data: { deficit: diff, deficitRatio: this.scoringVersion === 2 ? deficit : null, boost: 1.4 }
          });
          // Boost existing balls and spawn 2 comeback reinforcements
          const balls = this.pool.active;
          for (let i = 0; i < balls.length; i++) {
            if (balls[i].teamId === t0.id && !balls[i].eliminated) {
              balls[i].speedMultiplier *= 1.4;
              balls[i].vy += 120;
            }
          }
          for (let k = 0; k < 2; k++) {
            this._spawnBallFromTeam(t0, 240 + k * 100, this.arena.topY + 80, t0.radius, 1.35);
          }
        }
      }
    }

    _stepPhysics(dt) {
      const balls = this.pool.active;
      const arena = this.arena;

      // 1. Integrate velocities, angular rotation & positions, handle arena walls
      for (let i = 0; i < balls.length; i++) {
        const b = balls[i];
        if (!b.active || b.eliminated) continue;

        b.prevX = b.x;
        b.prevY = b.y;

        if (b.shieldCooldown > 0) {
          b.shieldCooldown -= dt;
          if (b.shieldCooldown <= 0 && b.maxShield > 0 && b.shield < b.maxShield) {
            b.shield++;
            b.shieldCooldown = 2.8;
          }
        }
        if (b.multiplyCooldown > 0) b.multiplyCooldown -= dt;

        // Apply gravity (chaos team gets chaosGravity in gravity_vs_chaos)
        const usesChaos = (this.gravityMode === 'chaos' || this.gravityMode === 'alternating') &&
          (this.mode !== 'gravity_vs_chaos' || b.abilities.includes('chaos_gravity'));
        const gx = usesChaos ? this.chaosGravityX : this.gravityX;
        const gy = usesChaos ? this.chaosGravityY : this.gravityY;

        b.vx += gx * dt;
        b.vy += gy * dt;

        // Frame-rate-independent linear & rotational damping
        const mat = getMaterialProps(b.material);
        const linDamp = DetMath.max(0.5, 1 - mat.airDrag * dt);
        const spinDamp = DetMath.max(0.5, 1 - mat.spinDrag * dt);
        b.vx *= linDamp;
        b.vy *= linDamp;
        b.spin *= spinDamp;

        // Clamp max speed for stability
        const maxSpd = 1350 * b.speedMultiplier;
        const spdSq = b.vx * b.vx + b.vy * b.vy;
        if (spdSq > maxSpd * maxSpd) {
          const inv = maxSpd / Math.sqrt(spdSq);
          b.vx *= inv;
          b.vy *= inv;
        }

        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.angle += b.spin * dt;
        if (b.angle >= DetMath.TWO_PI || b.angle < 0) {
          b.angle = b.angle - DetMath.TWO_PI * Math.floor(b.angle / DetMath.TWO_PI);
        }

        // Arena boundaries with friction & spin transfer
        let minX = arena.leftX + b.radius;
        let maxX = arena.rightX - b.radius;
        if (arena.splitLanes) {
          if (b.lane === 'left') {
            maxX = arena.centerX - 6 - b.radius;
          } else {
            minX = arena.centerX + 6 + b.radius;
          }
        }

        if (b.x < minX) {
          b.x = minX;
          this._resolveStaticSurfaceBounce(b, 1, 0, 0, 0, 0.82, 0.16);
        } else if (b.x > maxX) {
          b.x = maxX;
          this._resolveStaticSurfaceBounce(b, -1, 0, 0, 0, 0.82, 0.16);
        }

        if (b.y < arena.topY + b.radius) {
          b.y = arena.topY + b.radius;
          this._resolveStaticSurfaceBounce(b, 0, 1, 0, 0, 0.78, 0.16);
        }

        // Bottom wrap / finish / bounce
        if (b.y > arena.bottomY - b.radius) {
          if (this.winCondition === 'last_standing') {
            b.y = arena.bottomY - b.radius;
            this._resolveStaticSurfaceBounce(b, 0, -1, 0, 0, 0.85, 0.18);
          } else {
            // Recycle to top for continuous race modes unless already finished
            b.y = arena.topY + b.radius + 10;
            b.prevY = b.y;
            if (this.winCondition === 'most_laps') {
              b.finished = false;
              b._lastGateId = null;
            }
            b.vy = 180 * b.speedMultiplier;
            b.vx += this.rng.range(-80, 80);
          }
        }
      }

      // 2. Spatial Hash Grid broadphase & ball-to-ball collisions
      this.grid.clear();
      for (let i = 0; i < balls.length; i++) {
        if (balls[i].active && !balls[i].eliminated) {
          this.grid.insert(balls[i]);
        }
      }

      for (let i = 0; i < balls.length; i++) {
        const a = balls[i];
        if (!a.active || a.eliminated) continue;
        const neighbors = this.grid.query(a.x, a.y, a.radius + this.maxBallRadius + 6, this._queryBuf);
        for (let j = 0; j < neighbors.length; j++) {
          const b = neighbors[j];
          if (b.id <= a.id || !b.active || b.eliminated) continue;
          this._resolveBallCollision(a, b);
        }
      }

      // 3. Obstacles (pegs, rotators, barriers)
      for (let i = 0; i < balls.length; i++) {
        const b = balls[i];
        if (!b.active || b.eliminated) continue;
        for (let o = 0; o < this.obstacles.length; o++) {
          const obs = this.obstacles[o];
          if (obs.kind === 'peg') {
            this._resolvePegCollision(b, obs);
          } else if (obs.kind === 'rotator') {
            this._resolveRotatorCollision(b, obs);
          } else if (obs.kind === 'barrier' && !obs.broken) {
            this._resolveBarrierCollision(b, obs);
          }
        }
      }

      // 4. Gates
      for (let i = 0; i < balls.length; i++) {
        const b = balls[i];
        if (!b.active || b.eliminated) continue;
        for (let g = 0; g < this.gates.length; g++) {
          this._checkGate(b, this.gates[g]);
        }
      }

      // 5. Hazards & Safe Zone
      for (let i = 0; i < balls.length; i++) {
        const b = balls[i];
        if (!b.active || b.eliminated) continue;
        this._checkHazards(b);
      }

      // Clean up eliminated balls from active pool
      for (let i = balls.length - 1; i >= 0; i--) {
        if (balls[i].eliminated) {
          this.pool.release(balls[i]);
        }
      }
    }

    _clampBallToArena(b) {
      const arena = this.arena;
      let minX = arena.leftX + b.radius;
      let maxX = arena.rightX - b.radius;
      if (arena.splitLanes) {
        if (b.lane === 'left') {
          maxX = arena.centerX - 6 - b.radius;
        } else {
          minX = arena.centerX + 6 + b.radius;
        }
      }
      b.x = DetMath.clamp(b.x, minX, maxX);
      b.y = DetMath.clamp(b.y, arena.topY + b.radius, arena.bottomY - b.radius);
    }

    _resolveStaticSurfaceBounce(b, nx, ny, obsVx, obsVy, obsRestitution, obsFriction = 0.18) {
      const rvx = b.vx - obsVx;
      const rvy = b.vy - obsVy;
      const vn = rvx * nx + rvy * ny;
      if (vn >= 0) return 0;

      const impactSpeed = DetMath.abs(vn);
      const baseE = 0.5 * (b.restitution + (obsRestitution != null ? obsRestitution : 0.85));
      const e = impactSpeed < 40 ? baseE * (impactSpeed / 40) : baseE;
      const jn = -(1 + e) * vn;
      const jnMass = jn * b.mass;

      b.vx += jn * nx;
      b.vy += jn * ny;

      const tx = -ny;
      const ty = nx;
      const vt = rvx * tx + rvy * ty - b.spin * b.radius;
      const invMassT = 1 / b.mass + (b.radius * b.radius) / b.inertia;
      const mu = 0.5 * (b.friction + obsFriction);
      const jt = DetMath.clamp(-vt / invMassT, -mu * jnMass, mu * jnMass);

      b.vx += (jt / b.mass) * tx;
      b.vy += (jt / b.mass) * ty;
      b.spin = DetMath.clamp(b.spin - (b.radius * jt) / b.inertia, -35, 35);

      return impactSpeed;
    }

    _resolveBallCollision(a, b) {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const minDist = a.radius + b.radius;
      const dSq = dx * dx + dy * dy;
      if (dSq >= minDist * minDist) return;

      let nx, ny, d;
      if (dSq < 1e-8) {
        nx = 1;
        ny = 0;
        d = 0;
      } else {
        d = Math.sqrt(dSq);
        nx = dx / d;
        ny = dy / d;
      }

      const overlap = minDist - d;
      const totalMass = a.mass + b.mass;
      const ratioA = b.mass / totalMass;
      const ratioB = a.mass / totalMass;
      const corr = DetMath.max(0, overlap - 0.04) * 0.92;

      a.x -= nx * corr * ratioA;
      a.y -= ny * corr * ratioA;
      b.x += nx * corr * ratioB;
      b.y += ny * corr * ratioB;
      this._clampBallToArena(a);
      this._clampBallToArena(b);

      const rvx = b.vx - a.vx;
      const rvy = b.vy - a.vy;
      const velAlongNormal = rvx * nx + rvy * ny;
      if (velAlongNormal > 0) return;

      const impactSpeed = DetMath.abs(velAlongNormal);
      const baseE = 0.5 * (a.restitution + b.restitution);
      const restitution = impactSpeed < 35 ? baseE * (impactSpeed / 35) : baseE;
      const invMassSum = 1 / a.mass + 1 / b.mass;
      const j = -(1 + restitution) * velAlongNormal / invMassSum;
      const impulseX = j * nx;
      const impulseY = j * ny;

      a.vx -= impulseX / a.mass;
      a.vy -= impulseY / a.mass;
      b.vx += impulseX / b.mass;
      b.vy += impulseY / b.mass;

      // Tangential friction & spin transfer
      const tx = -ny;
      const ty = nx;
      const contactRvx = (b.vx - a.vx) - (b.spin * b.radius + a.spin * a.radius) * tx;
      const contactRvy = (b.vy - a.vy) - (b.spin * b.radius + a.spin * a.radius) * ty;
      const vt = contactRvx * tx + contactRvy * ty;
      const invMassT = invMassSum + (a.radius * a.radius) / a.inertia + (b.radius * b.radius) / b.inertia;
      const mu = 0.5 * (a.friction + b.friction);
      const jt = DetMath.clamp(-vt / invMassT, -mu * j, mu * j);

      a.vx -= (jt / a.mass) * tx;
      a.vy -= (jt / a.mass) * ty;
      b.vx += (jt / b.mass) * tx;
      b.vy += (jt / b.mass) * ty;

      a.spin = DetMath.clamp(a.spin - (a.radius * jt) / a.inertia, -35, 35);
      b.spin = DetMath.clamp(b.spin - (b.radius * jt) / b.inertia, -35, 35);

      if (impactSpeed > 260 && this.frameIndex - this.lastBounceEventFrame >= 3) {
        this.lastBounceEventFrame = this.frameIndex;
        const primary = a.mass >= b.mass ? a : b;
        this.emitEvent('bounce', {
          teamId: primary.teamId,
          x: (a.x + b.x) * 0.5,
          y: (a.y + b.y) * 0.5,
          intensity: DetMath.clamp(impactSpeed / 750, 0.25, 0.95),
          lane: primary.lane,
          data: {
            kind: 'ball_ball',
            impactSpeed: Number(impactSpeed.toFixed(1)),
            mass: primary.mass,
            material: primary.material,
            angle: Number(primary.angle.toFixed(3))
          }
        });
      }

      // Asymmetric abilities on opponent collision
      if (a.teamId !== b.teamId && impactSpeed > 110) {
        this._handleAbilityCollision(a, b, impactSpeed);
        this._handleAbilityCollision(b, a, impactSpeed);
      }
    }

    _handleAbilityCollision(attacker, defender, impactSpeed) {
      const teamD = this._teamMap.get(defender.teamId);
      const teamA = this._teamMap.get(attacker.teamId);

      // Shield absorption
      if (defender.shield > 0) {
        defender.shield--;
        defender.shieldCooldown = 2.6;
        if (teamD) teamD.shieldBlocks++;
        this.emitEvent('shield_block', {
          teamId: defender.teamId,
          x: defender.x,
          y: defender.y,
          intensity: DetMath.clamp(impactSpeed / 600, 0.3, 1.0),
          lane: defender.lane,
          data: {
            remainingShield: defender.shield,
            impactSpeed: Number(impactSpeed.toFixed(1)),
            mass: defender.mass,
            material: defender.material
          }
        });
        return;
      }

      // Split on hit (with spawn grace to prevent instant chain-splitting)
      if (attacker.abilities.includes('split_on_hit') && attacker.multiplyCooldown <= 0 && (this.simTime - attacker.spawnTime) > 0.4) {
        attacker.multiplyCooldown = 1.4;
        if (attacker.radius >= 11) {
          const offset = attacker.radius * 1.15;
          const child = this._spawnBallFromTeam(teamA, attacker.x + offset, attacker.y - 8, DetMath.max(10, attacker.radius * 0.85), 1.0);
          if (child) {
            child.vx = -attacker.vx * 0.85;
            child.vy = attacker.vy;
            child.spin = -attacker.spin * 0.8;
            if (teamA) teamA.multiplications++;
            this.emitEvent('multiplication', {
              teamId: attacker.teamId,
              x: attacker.x,
              y: attacker.y,
              intensity: 0.75,
              lane: attacker.lane,
              data: {
                kind: 'split_on_hit',
                delta: 1,
                label: '+1',
                count: teamA ? teamA.activeCount : 0,
                mass: attacker.mass,
                material: attacker.material,
                angle: Number(attacker.angle.toFixed(3))
              }
            });
          }
        }
      }

      // Unshielded heavy collision HP damage in split_vs_shield
      if (this.mode === 'split_vs_shield' && defender.shield <= 0 && impactSpeed > 260 && (this.simTime - defender.spawnTime) > 0.6) {
        defender.hp = Math.max(0, defender.hp - 1);
        if (defender.hp <= 0) {
          this._eliminateBall(defender, 'collision');
          return;
        }
      }

      // One-life elimination on heavy collision (with spawn grace & asymmetric momentum check)
      if (defender.abilities.includes('one_life') && (this.simTime - defender.spawnTime) > 1.2 && impactSpeed > 380) {
        if (attacker.abilities.includes('one_life')) {
          const keDef = defender.mass * (defender.vx * defender.vx + defender.vy * defender.vy);
          const keAtk = attacker.mass * (attacker.vx * attacker.vx + attacker.vy * attacker.vy);
          if (keDef <= keAtk * 1.15) {
            this._eliminateBall(defender, 'collision');
          }
        } else {
          this._eliminateBall(defender, 'collision');
        }
      }
    }

    _resolvePegCollision(b, peg) {
      const dx = b.x - peg.x;
      const dy = b.y - peg.y;
      const minDist = b.radius + peg.radius;
      const dSq = dx * dx + dy * dy;
      if (dSq >= minDist * minDist) return;

      let nx, ny;
      if (dSq < 1e-8) {
        nx = 0;
        ny = -1;
      } else {
        const d = Math.sqrt(dSq);
        nx = dx / d;
        ny = dy / d;
      }
      b.x = peg.x + nx * minDist;
      b.y = peg.y + ny * minDist;
      this._clampBallToArena(b);

      const impact = this._resolveStaticSurfaceBounce(b, nx, ny, 0, 0, peg.restitution, 0.16);
      if (impact > 0) {
        b.hitCount++;

        if (impact > 180 && this.frameIndex - this.lastBounceEventFrame >= 3) {
          this.lastBounceEventFrame = this.frameIndex;
          this.emitEvent('bounce', {
            teamId: b.teamId,
            x: b.x,
            y: b.y,
            intensity: DetMath.clamp(impact / 700, 0.2, 0.9),
            lane: b.lane,
            data: {
              obstacleId: peg.id,
              impactSpeed: Number(impact.toFixed(1)),
              mass: b.mass,
              material: b.material,
              angle: Number(b.angle.toFixed(3))
            }
          });
        }

        // Multiply on hit (multiplication_vs_speed)
        if (b.abilities.includes('multiply_on_hit') && b.multiplyCooldown <= 0 && b.hitCount % 3 === 0) {
          b.multiplyCooldown = 1.6;
          const team = this._teamMap.get(b.teamId);
          const child = this._spawnBallFromTeam(team, b.x + nx * (b.radius + 6), b.y + ny * (b.radius + 6), b.radius, 1.0);
          if (child) {
            child.vx = -b.vx * 0.9;
            child.vy = b.vy * 0.95;
            child.spin = -b.spin * 0.85;
            if (team) team.multiplications++;
            this.emitEvent('multiplication', {
              teamId: b.teamId,
              x: b.x,
              y: b.y,
              intensity: 0.72,
              lane: b.lane,
              data: {
                kind: 'multiply_on_hit',
                delta: 1,
                label: '+1',
                count: team ? team.activeCount : 0,
                mass: b.mass,
                material: b.material,
                angle: Number(b.angle.toFixed(3))
              }
            });
          }
        }
      }
    }

    _resolveRotatorCollision(b, rot) {
      const cosA = DetMath.cos(rot.angle);
      const sinA = DetMath.sin(rot.angle);
      const halfLen = rot.length * 0.5;
      const rx = b.x - rot.x;
      const ry = b.y - rot.y;

      const localX = rx * cosA + ry * sinA;
      const clampedX = DetMath.clamp(localX, -halfLen, halfLen);
      const closestWorldX = rot.x + clampedX * cosA;
      const closestWorldY = rot.y + clampedX * sinA;

      const dx = b.x - closestWorldX;
      const dy = b.y - closestWorldY;
      const minDist = b.radius + rot.thickness * 0.5;
      const dSq = dx * dx + dy * dy;
      if (dSq >= minDist * minDist) return;

      let nx, ny;
      if (dSq < 1e-8) {
        nx = -sinA;
        ny = cosA;
      } else {
        const d = Math.sqrt(dSq);
        nx = dx / d;
        ny = dy / d;
      }
      b.x = closestWorldX + nx * minDist;
      b.y = closestWorldY + ny * minDist;
      this._clampBallToArena(b);

      // Tangential velocity of rotating bar at contact
      const barVx = -rot.angularVelocity * clampedX * sinA;
      const barVy = rot.angularVelocity * clampedX * cosA;
      const impact = this._resolveStaticSurfaceBounce(b, nx, ny, barVx, barVy, rot.restitution, 0.22);
      if (impact > 0 && this.frameIndex - this.lastBounceEventFrame >= 3) {
        this.lastBounceEventFrame = this.frameIndex;
        this.emitEvent('bounce', {
          teamId: b.teamId,
          x: b.x,
          y: b.y,
          intensity: DetMath.clamp(impact / 650, 0.3, 0.9),
          lane: b.lane,
          data: {
            obstacleId: rot.id,
            impactSpeed: Number(impact.toFixed(1)),
            mass: b.mass,
            material: b.material,
            angle: Number(b.angle.toFixed(3))
          }
        });
      }
    }

    _resolveBarrierCollision(b, bar) {
      const halfW = bar.width * 0.5;
      const halfH = bar.height * 0.5;
      const closestX = DetMath.clamp(b.x, bar.x - halfW, bar.x + halfW);
      const closestY = DetMath.clamp(b.y, bar.y - halfH, bar.y + halfH);

      const dx = b.x - closestX;
      const dy = b.y - closestY;
      const dSq = dx * dx + dy * dy;
      if (dSq >= b.radius * b.radius) return;

      let nx, ny;
      if (dSq < 1e-8) {
        nx = 0;
        ny = b.vy >= 0 ? -1 : 1;
        b.y = bar.y + ny * (halfH + b.radius);
      } else {
        const d = Math.sqrt(dSq);
        nx = dx / d;
        ny = dy / d;
        b.x = closestX + nx * b.radius;
        b.y = closestY + ny * b.radius;
      }
      this._clampBallToArena(b);

      const vn = b.vx * nx + b.vy * ny;
      if (vn < 0) {
        const impactSpeed = DetMath.abs(vn);
        const crusherMult = (b.abilities.includes('barrier_crusher') || b.abilities.includes('barrier_crush')) ? 2.2 : 1.0;
        const rawDamage = (b.mass * impactSpeed * crusherMult) / 320;
        const damageScoring = this.winCondition === 'barrier_damage' || this.winCondition === 'score_threshold';
        const dmg = damageScoring ? DetMath.max(0.25, Math.round(rawDamage * 10) / 10) : DetMath.max(0.5, rawDamage);
        const previousHp = bar.hp;
        bar.hp = Math.max(0, bar.hp - dmg);
        if (damageScoring) {
          const team = this._teamMap.get(b.teamId);
          const credited = previousHp - bar.hp;
          if (team) {
            team.score += this.winCondition === 'barrier_damage' ? credited : credited * 0.5;
          }
          if (credited >= 2 || Math.floor(previousHp / 10) !== Math.floor(bar.hp / 10)) {
            this.emitEvent('barrier_hit', {
              teamId: b.teamId,
              x: b.x,
              y: bar.y,
              intensity: DetMath.clamp(credited / 20, 0.25, 0.9),
              lane: b.lane,
              data: {
                barrierId: bar.id,
                damage: Number(credited.toFixed(2)),
                hp: Number(bar.hp.toFixed(1)),
                maxHp: bar.maxHp,
                impactSpeed: Number(impactSpeed.toFixed(1)),
                mass: b.mass,
                material: b.material
              }
            });
          }
        }
        if (bar.hp <= 0) {
          bar.hp = 0;
          bar.broken = true;
          const team = this._teamMap.get(b.teamId);
          if (team && this.winCondition !== 'barrier_damage') team.score += 15;
          const damp = (b.abilities.includes('barrier_crusher') || b.abilities.includes('barrier_crush')) ? 0.86 : 0.72;
          b.vx *= damp;
          b.vy *= damp;
          this.emitEvent('barrier_break', {
            teamId: b.teamId,
            x: b.x,
            y: bar.y,
            intensity: 0.95,
            lane: b.lane,
            data: {
              barrierId: bar.id,
              impactSpeed: Number(impactSpeed.toFixed(1)),
              mass: b.mass,
              material: b.material,
              angle: Number(b.angle.toFixed(3))
            }
          });
        } else {
          this._resolveStaticSurfaceBounce(b, nx, ny, 0, 0, bar.restitution, 0.22);
        }
      }
    }

    _resolveAABBWall(b, minX, maxX, minY, maxY, restitution = 0.82, friction = 0.18) {
      const closestX = DetMath.clamp(b.x, minX, maxX);
      const closestY = DetMath.clamp(b.y, minY, maxY);
      const dx = b.x - closestX;
      const dy = b.y - closestY;
      const dSq = dx * dx + dy * dy;
      if (dSq >= b.radius * b.radius) return false;

      let nx, ny;
      if (dSq < 1e-8) {
        nx = 0;
        ny = b.vy >= 0 ? -1 : 1;
        b.y = ny < 0 ? minY - b.radius : maxY + b.radius;
      } else {
        const d = Math.sqrt(dSq);
        nx = dx / d;
        ny = dy / d;
        b.x = closestX + nx * b.radius;
        b.y = closestY + ny * b.radius;
      }
      this._clampBallToArena(b);
      this._resolveStaticSurfaceBounce(b, nx, ny, 0, 0, restitution, friction);
      return true;
    }

    _checkGate(b, gate) {
      if (gate.teamId && gate.teamId !== b.teamId) return;
      const halfH = gate.height * 0.5;
      const halfW = gate.width * 0.5;

      if (gate.kind === 'narrowing') {
        const gateMinY = gate.y - halfH;
        const gateMaxY = gate.y + halfH;
        const leftWallMaxX = gate.x - halfW;
        const rightWallMinX = gate.x + halfW;

        if (b.y + b.radius >= gateMinY && b.y - b.radius <= gateMaxY) {
          this._resolveAABBWall(b, this.arena.leftX, leftWallMaxX, gateMinY, gateMaxY, 0.82, 0.18);
          this._resolveAABBWall(b, rightWallMinX, this.arena.rightX, gateMinY, gateMaxY, 0.82, 0.18);
        }

        // Physical crossing verification: center crossed gate.y downward while fitting inside the opening
        const crossedDown = b.prevY <= gate.y && b.y > gate.y;
        const fitsOpening = DetMath.abs(b.x - gate.x) <= halfW - b.radius * 0.5;
        if (!crossedDown || !fitsOpening) return;
        if (b._lastGateId === gate.id) return;
        b._lastGateId = gate.id;
        b.gatesPassed++;
        gate.passCount++;
        const clearance = halfW - DetMath.abs(b.x - gate.x) - b.radius;
        if (clearance < 8) {
          this.emitEvent('near_miss', {
            teamId: b.teamId,
            x: b.x,
            y: gate.y,
            intensity: 0.85,
            lane: b.lane,
            data: {
              gateId: gate.id,
              clearance: Number(clearance.toFixed(2)),
              mass: b.mass,
              material: b.material
            }
          });
        }
        gate.width = DetMath.max(gate.minWidth, gate.width - gate.shrinkPerPass);
        const team = this._teamMap.get(b.teamId);
        if (team) team.score += 5;
        this.emitEvent('gate', {
          teamId: b.teamId,
          x: b.x,
          y: gate.y,
          intensity: 0.7,
          lane: b.lane,
          data: {
            gateId: gate.id,
            newWidth: gate.width,
            mass: b.mass,
            material: b.material
          }
        });
        return;
      }

      const overlapsY = DetMath.abs(b.y - gate.y) <= halfH + b.radius;
      const crossedY = (b.prevY <= gate.y && b.y >= gate.y) || (b.prevY >= gate.y && b.y <= gate.y);
      if (!overlapsY && !crossedY) return;

      const inOpening = DetMath.abs(b.x - gate.x) <= halfW;
      if (!inOpening) return;
      if (gate.cooldownByBall) {
        const lastT = gate.cooldownByBall.get(b.id) ?? -10;
        if (this.simTime - lastT < 1.0) return;
        gate.cooldownByBall.set(b.id, this.simTime);
      } else if (b._lastGateId === gate.id) {
        return;
      }
      b._lastGateId = gate.id;

      const team = this._teamMap.get(b.teamId);
      if (gate.kind === 'multiply') {
        const extra = Math.min(2, Math.max(1, Math.floor(gate.value - 1)));
        let spawned = 0;
        for (let k = 0; k < extra; k++) {
          if (this._spawnBallFromTeam(team, b.x + (k === 0 ? -14 : 14), b.y + 12, b.radius, 1.0)) spawned++;
        }
        if (!spawned) return;
        if (team) team.multiplications++;
        this.emitEvent('multiplication', {
          teamId: b.teamId,
          x: b.x,
          y: gate.y,
          intensity: 0.82,
          lane: b.lane,
          data: { gateId: gate.id, delta: spawned, label: '+' + spawned, count: team ? team.activeCount : 0 }
        });
      } else if (gate.kind === 'add') {
        const addCount = Math.min(2, gate.value || 1);
        let spawned = 0;
        for (let k = 0; k < addCount; k++) {
          if (this._spawnBallFromTeam(team, b.x + (k === 0 ? -12 : 12), b.y + 12, b.radius, 1.0)) spawned++;
        }
        if (!spawned) return;
        this.emitEvent('gate', {
          teamId: b.teamId,
          x: b.x,
          y: gate.y,
          intensity: 0.65,
          lane: b.lane,
          data: { gateId: gate.id, added: spawned }
        });
      } else if (gate.kind === 'speed') {
        b.vy *= gate.value || 1.2;
        this.emitEvent('gate', {
          teamId: b.teamId,
          x: b.x,
          y: gate.y,
          intensity: 0.6,
          lane: b.lane,
          data: { gateId: gate.id, speedBoost: gate.value }
        });
      } else if (gate.kind === 'finish') {
        if (!b.finished) {
          b.finished = true;
          b.finishTime = this.simTime;
          if (team) {
            team.finishedCount++;
            team.score += this.winCondition === 'most_laps' ? 1 : 10;
          }
          this.emitEvent('gate', {
            teamId: b.teamId,
            x: b.x,
            y: gate.y,
            intensity: 0.85,
            lane: b.lane,
            data: { gateId: 'finish_gate', finishedCount: team ? team.finishedCount : 1 }
          });
        }
      }
    }

    _checkHazards(b) {
      // Safe zone check
      if (this.arena.safeZone && this.arena.safeZone.active) {
        const sz = this.arena.safeZone;
        const d = DetMath.dist(b.x, b.y, sz.x, sz.y);
        if (d > sz.radius + b.radius * 0.5) {
          this._eliminateBall(b, 'safe_zone');
          return;
        } else if (d > sz.radius - 14 && this.frameIndex % 20 === 0) {
          this.emitEvent('near_miss', {
            teamId: b.teamId,
            x: b.x,
            y: b.y,
            intensity: 0.7,
            lane: b.lane,
            data: { reason: 'safe_zone_edge' }
          });
        }
      }

      for (let i = 0; i < this.hazards.length; i++) {
        const h = this.hazards[i];
        if (!h.active) continue;
        if (h.kind === 'spike_wall') {
          if (DetMath.abs(b.x - h.x) < h.width * 0.5 + b.radius &&
              DetMath.abs(b.y - h.y) < h.height * 0.5 + b.radius) {
            this._eliminateBall(b, h.id);
            return;
          }
        } else if (h.kind === 'sweeper') {
          const d = DetMath.dist(b.x, b.y, h.x, h.y);
          if (d < h.radius + b.radius) {
            this._eliminateBall(b, h.id);
            return;
          }
        }
      }
    }

    _eliminateBall(b, reason) {
      if (b.eliminated) return;
      if (b.shield > 0) {
        b.shield--;
        b.shieldCooldown = 2.5;
        b.vy = -DetMath.abs(b.vy) - 180;
        const team = this._teamMap.get(b.teamId);
        if (team) team.shieldBlocks++;
        this.emitEvent('shield_block', {
          teamId: b.teamId,
          x: b.x,
          y: b.y,
          intensity: 0.85,
          lane: b.lane,
          data: { reason }
        });
        return;
      }

      b.eliminated = true;
      const team = this._teamMap.get(b.teamId);
      if (team) {
        team.eliminatedCount++;
        team.activeCount = Math.max(0, team.activeCount - 1);
      }
      this.emitEvent('elimination', {
        teamId: b.teamId,
        x: b.x,
        y: b.y,
        intensity: 0.9,
        lane: b.lane,
        data: { reason, remaining: team ? team.activeCount : 0 }
      });
    }

    _spawnBallFromTeam(team, x, y, radius, speedScale = 1.0) {
      if (!team) return null;
      // Enforce controlled entity caps across all scoring versions
      const perTeamCap = Math.max(team.initialCount, Math.min(80, Math.floor(this.maxEntities / Math.max(1, this.teams.length))));
      if (team.activeCount >= perTeamCap) return null;
      if (this.pool.active.length >= this.maxEntities) return null;

      const r = radius || team.radius;
      if (r > this.maxBallRadius) this.maxBallRadius = r;
      const arena = this.arena;
      let sx = x;
      let sy = y;
      let minX = arena.leftX + r;
      let maxX = arena.rightX - r;
      if (arena.splitLanes) {
        if (team.lane === 'left') maxX = arena.centerX - 6 - r;
        else minX = arena.centerX + 6 + r;
      }
      sx = DetMath.clamp(sx, minX, maxX);
      sy = DetMath.clamp(sy, arena.topY + r, arena.bottomY - r);

      const matProps = getMaterialProps(team.material);
      const ball = this.pool.acquire({
        teamId: team.id,
        lane: arena.splitLanes ? team.lane : 'center',
        x: sx,
        y: sy,
        vx: this.rng.range(-160, 160) * team.speedMultiplier * speedScale,
        vy: this.rng.range(60, 180) * team.speedMultiplier * speedScale,
        angle: this.rng.range(0, DetMath.TWO_PI),
        spin: this.rng.range(-3.0, 3.0),
        radius: r,
        mass: team.mass,
        material: team.material || 'glass',
        restitution: matProps.restitution,
        friction: matProps.friction,
        color: team.color,
        speedMultiplier: team.speedMultiplier * speedScale,
        abilities: team.abilities,
        hp: team.abilities.includes('one_life') ? 1 : 3,
        shield: team.abilities.includes('shield') ? 2 : 0,
        maxShield: team.abilities.includes('shield') ? 2 : 0,
        spawnTime: this.simTime
      });
      if (ball) {
        team.activeCount++;
        team.totalSpawned++;
      }
      return ball;
    }

    _getTeamMetric(team) {
      if (this.winCondition === 'most_laps') return team.finishedCount;
      if (this.winCondition === 'barrier_damage') return Math.round(team.score * 10) / 10;
      if (this.scoringVersion === 2 && this.winCondition === 'last_standing') return team.activeCount;
      if (this.winCondition === 'last_standing') {
        return team.activeCount * 100 + team.score;
      }
      if (this.winCondition === 'first_to_finish') {
        return team.finishedCount * 100 + team.score;
      }
      if (this.winCondition === 'score_threshold') {
        return team.score + team.activeCount;
      }
      return team.activeCount + team.score;
    }

    _updateTeamsAndLeader() {
      // Recount active balls accurately
      for (let i = 0; i < this.teams.length; i++) {
        this.teams[i].activeCount = 0;
      }
      const balls = this.pool.active;
      for (let i = 0; i < balls.length; i++) {
        if (balls[i].active && !balls[i].eliminated) {
          const t = this._teamMap.get(balls[i].teamId);
          if (t) t.activeCount++;
        }
      }

      if (this.teams.length < 2) return;
      const t0 = this.teams[0];
      const t1 = this.teams[1];
      const m0 = this._getTeamMetric(t0);
      const m1 = this._getTeamMetric(t1);

      let currentLeader = this.leader;
      if (m0 > m1) currentLeader = t0.id;
      else if (m1 > m0) currentLeader = t1.id;

      if (this.scoringVersion === 2 && m0 === m1) currentLeader = null;
      if (currentLeader && currentLeader !== this.leader) {
        if (this.leader !== null) {
          this.leadChanges++;
        }
        this.leader = currentLeader;
        const lt = this._teamMap.get(currentLeader);
        this.emitEvent('lead', {
          teamId: currentLeader,
          x: lt && lt.lane === 'left' ? 280 : (lt && lt.lane === 'right' ? 800 : 540),
          y: 240,
          intensity: 0.85,
          lane: lt ? lt.lane : 'center',
          data: { leader: currentLeader, leadChanges: this.leadChanges, m0, m1 }
        });
      }

      // Emit tension when close in late game or only few balls remain
      const closeMargin = DetMath.abs(m0 - m1) <= 3;
      if (this.simTime > this.durationSeconds * 0.45 && closeMargin && this.simTime - this.lastTensionTime >= 3.5) {
        this.lastTensionTime = this.simTime;
        this.emitEvent('tension', {
          teamId: this.leader,
          x: 540,
          y: 960,
          intensity: 0.88,
          lane: 'center',
          data: { m0, m1 }
        });
      }
    }

    _checkWinCondition() {
      let shouldFinish = false;
      const t0 = this.teams[0];
      const t1 = this.teams[1];

      if (this.winCondition === 'last_standing' && t0 && t1) {
        if (t0.activeCount === 0 || t1.activeCount === 0) {
          shouldFinish = true;
        }
      } else if (this.winCondition === 'first_to_finish' && t0 && t1) {
        const target = Math.max(2, Math.floor(Math.min(t0.initialCount, t1.initialCount) * 0.5));
        if (t0.finishedCount >= target || t1.finishedCount >= target) {
          shouldFinish = true;
        }
      }

      if (this.simTime >= this.durationSeconds) {
        shouldFinish = true;
      }
      if (this.winCondition === 'barrier_damage') {
        const barriers = this.obstacles.filter(o => o.kind === 'barrier');
        if (barriers.length && barriers.every(o => o.broken)) shouldFinish = true;
      }

      if (shouldFinish && !this.isFinished) {
        this.isFinished = true;
        let winnerTeam = null;
        let loserTeam = null;
        if (t0 && t1) {
          const m0 = this._getTeamMetric(t0);
          const m1 = this._getTeamMetric(t1);
          if (this.scoringVersion === 2 && m0 === m1) {
            // A tied race is a draw, not an arbitrary left-side victory.
          } else if (m0 >= m1) {
            winnerTeam = t0;
            loserTeam = t1;
          } else {
            winnerTeam = t1;
            loserTeam = t0;
          }
        } else if (t0) {
          winnerTeam = t0;
        }

        this.winner = winnerTeam ? winnerTeam.id : null;
        this.result = {
          gameType: 'marble_lab',
          mode: this.mode,
          winner: winnerTeam ? winnerTeam.label : null,
          winnerId: winnerTeam ? winnerTeam.id : null,
          winnerSide: winnerTeam ? winnerTeam.lane : null,
          winnerColor: winnerTeam ? winnerTeam.color : '#ffffff',
          winningScore: winnerTeam ? this._getTeamMetric(winnerTeam) : (t0 ? this._getTeamMetric(t0) : 0),
          losingScore: loserTeam ? this._getTeamMetric(loserTeam) : (t1 ? this._getTeamMetric(t1) : 0),
          isDraw: !winnerTeam,
          leadChanges: this.leadChanges,
          finishTime: Number(this.simTime.toFixed(3)),
          isFinished: true
        };

        this.emitEvent('finish', {
          teamId: this.winner,
          x: 540,
          y: 960,
          intensity: 1.0,
          lane: winnerTeam ? winnerTeam.lane : 'center',
          data: this.result
        });
      }
    }

    observe() {
      return {
        simTime: Number(this.simTime.toFixed(4)),
        frameIndex: this.frameIndex,
        mode: this.mode,
        durationSeconds: this.durationSeconds,
        winCondition: this.winCondition,
        scoringVersion: this.scoringVersion,
        gravity: { x: this.chaosGravityX, y: this.chaosGravityY },
        finishTarget: this.winCondition === 'first_to_finish' && this.teams.length >= 2
          ? Math.max(2, Math.floor(Math.min(this.teams[0].initialCount, this.teams[1].initialCount) * 0.5)) : null,
        arena: this.arena,
        teams: this.teams.map(t => ({
          id: t.id,
          label: t.label,
          color: t.color,
          lane: t.lane,
          initialCount: t.initialCount,
          radius: t.radius,
          mass: t.mass,
          speedMultiplier: t.speedMultiplier,
          material: t.material,
          abilities: t.abilities.slice(),
          metric: this._getTeamMetric(t),
          activeCount: t.activeCount,
          totalSpawned: t.totalSpawned,
          eliminatedCount: t.eliminatedCount,
          finishedCount: t.finishedCount,
          score: t.score,
          comebackTriggered: t.comebackTriggered
        })),
        balls: this.pool.active.map(b => ({
          id: b.id,
          teamId: b.teamId,
          lane: b.lane,
          x: b.x,
          y: b.y,
          vx: b.vx,
          vy: b.vy,
          angle: Number(b.angle.toFixed(4)),
          spin: Number(b.spin.toFixed(3)),
          radius: b.radius,
          mass: b.mass,
          material: b.material,
          color: b.color,
          shield: b.shield,
          hp: b.hp
        })),
        obstacles: this.obstacles,
        gates: this.gates,
        hazards: this.hazards,
        leader: this.leader,
        isFinished: this.isFinished,
        result: this.result
      };
    }
  }

  return { MarbleLabSimulation };
});
