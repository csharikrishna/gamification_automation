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

  const Reactive = typeof MarbleLabReactiveTiles !== 'undefined' ? MarbleLabReactiveTiles
    : (typeof require === 'function' ? require('./reactive-tiles.js') : null);

  if (!_PRNG) throw new Error('PRNG not found for MarbleLabSimulation');
  if (!_Mech) throw new Error('MarbleLabMechanics not found for MarbleLabSimulation');

  const { DetMath, SpatialHashGrid, BallPool, getMaterialProps, resolveModeDefinition, buildScenario } = _Mech;

  const createCollisionSolver = typeof module === 'object' && module.exports
    ? require('./collision-solver') : root.createCollisionSolver;
  if (!createCollisionSolver) throw new Error('Marble Lab collision solver missing');
  const collisionSolver = createCollisionSolver({ DetMath, Reactive, getMaterialProps });

  class MarbleLabSimulation {
    constructor(config = {}) {
      this.config = config || {};
      config = this.config;
      this.seed = config.seed != null ? config.seed : 1337;
      this.rng = new _PRNG(this.seed);

      this.mode = config.mode || 'multiplication_vs_speed';
      this.modeDef = resolveModeDefinition(this.mode);
      const rules = config.rules || {};

      this.fps = config.fps || 60;
      this.durationSeconds = config.durationSeconds ?? rules.targetDurationSeconds ?? this.modeDef.defaultDuration ?? 18;
      if (!Number.isFinite(this.durationSeconds) || this.durationSeconds <= 0) throw new RangeError('Invalid simulation duration');
      this.maxEntities = rules.maxEntities ?? config.maxEntities ?? 240;
      if (!Number.isInteger(this.maxEntities) || this.maxEntities < 2 || this.maxEntities > 2000) {
        throw new RangeError('maxEntities must be an integer between 2 and 2000');
      }
      this.winCondition = rules.winCondition || this.modeDef.winCondition || 'highest_count';
      // Optional finish line for modes that otherwise stop only on the clock.
      // Absent means the historical timer-only behaviour, bit for bit.
      this.targetScore = rules.targetScore ?? null;
      if (this.targetScore !== null && (!Number.isFinite(this.targetScore) || this.targetScore <= 0 ||
          !['most_laps', 'barrier_damage'].includes(this.winCondition))) {
        throw new RangeError('targetScore requires a positive number and a most_laps or barrier_damage mode');
      }
      this.scoringVersion = rules.scoringVersion === 2 || (rules.arenaRevision === 4 && rules.scoringVersion == null) ? 2 : 1;
      if (rules.arenaRevision === 4 && this.scoringVersion !== 2) throw new Error('V4 requires scoringVersion 2');
      // Explicit legacy scoring retains historical tie behavior only for pre-V4 replays.
      this.legacyTie = rules.scoringVersion === 1 && (rules.arenaRevision || 2) < 4;
      this.arenaRevision = rules.arenaRevision || 2;
      if (this.arenaRevision === 4 && !Reactive) throw new Error('Reactive tile engine missing');
      this.gravityMode = rules.gravityMode || this.modeDef.gravityMode || 'normal';
      this.comebackThreshold = rules.comebackThreshold != null ? rules.comebackThreshold : (this.modeDef.comebackThreshold || 4);

      this.baseGravity = config.gravity != null ? config.gravity : (this.scoringVersion === 2 && this.winCondition === 'last_standing' ? (rules.arenaRevision >= 3 && this.mode === 'last_marble_standing' ? 130 : 560) : 780);
      if (!Number.isFinite(this.baseGravity)) throw new RangeError('Invalid gravity');
      this.gravityX = 0;
      this.gravityY = this.baseGravity;
      this.chaosGravityX = 0;
      this.chaosGravityY = this.baseGravity;
      this.nextGravityShiftTime = 0.9;

      this.minSubsteps = Math.max(2, config.substeps ?? 3);
      this.maxSubsteps = config.maxSubsteps ?? 10;
      if (!Number.isInteger(this.minSubsteps) || !Number.isInteger(this.maxSubsteps) ||
          this.maxSubsteps < this.minSubsteps || this.maxSubsteps > 32) {
        throw new RangeError('Invalid physics substep limits');
      }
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
      this.lastNonTiedLeader = null;
      this.leadChanges = 0;
      this.lastTensionTime = -10;
      this.lastBounceEventFrame = -10;
      this.competitionTrace = [];
      this._nextTraceTime = 0;

      this.pool = new BallPool(this.maxEntities);
      this.grid = new SpatialHashGrid(1080, 1920, 64);
      this._queryBuf = [];

      const scenario = buildScenario(this.config, this.pool, this.rng);
      this.arena = scenario.arena;
      if (this.arena.course) this.grid = new SpatialHashGrid(this.arena.width, this.arena.height, 64);
      this.courseProgress = new Map();
      this.teams = scenario.teams;
      this.obstacles = scenario.obstacles;
      this.gates = scenario.gates;
      this.hazards = scenario.hazards;

      this._teamMap = new Map();
      for (let i = 0; i < this.teams.length; i++) {
        this._teamMap.set(this.teams[i].id, this.teams[i]);
      }

      if (this.arenaRevision === 4) this._sampleCompetition(true);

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
      if (!Number.isFinite(dt) || dt <= 0 || dt > 1 / 30 + 1e-9) {
        throw new RangeError('Physics step must be positive and at most 1/30 second');
      }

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
      if (this.arena.course) this._updateCourseProgress();
      this._checkWinCondition();
      if (this.arenaRevision === 4) this._sampleCompetition(this.isFinished);
    }

    _updateCourseProgress() {
      // Stage milestone only when an actual marble reaches the boundary.
      // No extra score, no camera influence, no scripted outcome.
      for (const team of this.teams) {
        const current = this.pool.active.filter(b => b.active && !b.eliminated && b.teamId === team.id);
        const front = current.reduce((max,b) => Math.max(max,b.y), this.arena.topY);
        const previous = this.courseProgress.get(team.id) || 0;
        let reached = previous;
        for (let i = previous + 1; i < this.arena.course.stages.length; i++) {
          const stage = this.arena.course.stages[i];
          if (front < stage.startY && team.finishedCount === 0) break;
          this.emitEvent('course_stage', { teamId: team.id, lane: team.lane,
            x: team.lane === 'left' ? 300 : 780, y: stage.startY, intensity: 0.75,
            data: { stageId: stage.id, index: i, label: stage.label } });
          reached = i;
        }
        this.courseProgress.set(team.id, reached);
      }
    }

    _sampleCompetition(force = false) {
      if (!force && this.simTime + 1e-8 < this._nextTraceTime) return;
      const previous = this.competitionTrace[this.competitionTrace.length - 1];
      const time = Number(this.simTime.toFixed(4));
      if (previous?.time === time) return;
      const round = n => Number(n.toFixed(5));
      const tiles = this.obstacles.filter(o => Reactive.isReactive(o));
      const machines = tiles.map(t => ({
        id: t.id, type: t.tileType, hits: t.hitCount, activations: t.activationCount,
        charge: round(t.charge), capacity: t.capacity, recharged: round(t.energyRecharged),
        delivered: round(t.energyDelivered), hp: round(t.hp), maxHp: t.maxHp,
        broken: t.broken, locked: t.locked === true,
        travel: round(Math.hypot(t.x - t.anchorX, t.y - t.anchorY)), maxTravel: t.travel
      }));
      let stalled = 0, active = 0;
      for (const b of this.pool.active) {
        if (!b.active || b.eliminated) continue;
        active++;
        if (b.vx * b.vx + b.vy * b.vy < 35 * 35) stalled++;
      }
      this.competitionTrace.push({
        time, finished: this.isFinished,
        teams: this.teams.map(t => ({ id: t.id, score: this._getTeamMetric(t), alive: t.activeCount,
          spawned: t.totalSpawned, laps: t.finishedCount })),
        active, stalled, machines,
        barriers: this.obstacles.filter(o => o.kind === 'barrier').map(o => ({
          id: o.id, hp: round(o.hp), maxHp: o.maxHp, broken: o.broken
        })),
        gates: this.gates.filter(g => g.machine).map(g => ({
          id: g.id, type: g.kind, activations: g.machine.count, width: g.width
        }))
      });
      this._nextTraceTime = Math.floor((this.simTime + 1e-8) * 2 + 1) / 2;
    }

    getCompetitionTrace() {
      return JSON.parse(JSON.stringify(this.competitionTrace));
    }

    _updateModeSystems(dt) {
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
          this.nextGravityShiftTime = this.simTime + (this.gravityMode === 'chaos' ? (this.arenaRevision === 4 ? 1.75 : 1.6) : 2.5);
          if (this.gravityMode === 'alternating') {
            this.chaosGravityY = -this.chaosGravityY;
            this.chaosGravityX = this.rng.range(-260, 260);
          } else {
            const v4Chaos = this.arenaRevision === 4 && this.mode === 'gravity_vs_chaos';
            const angle = this.rng.range(v4Chaos ? -0.8 : -1.1, v4Chaos ? 0.8 : 1.1);
            const gScale = v4Chaos ? 1.35 : 1.0;
            this.chaosGravityX = DetMath.sin(angle) * this.baseGravity * 0.9 * gScale;
            const flipChance = v4Chaos ? 0.06 : (this.arenaRevision === 4 ? 0.18 : 0.25);
            const flipFactor = v4Chaos ? -0.55 : -0.65;
            this.chaosGravityY = DetMath.cos(angle) * this.baseGravity * gScale * (this.rng.random() < flipChance ? flipFactor : 1.0);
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
        const minComebackTime = this.scoringVersion === 2 ? Math.max(4.5, this.durationSeconds * 0.25) : 2.5;
        if (deficit >= this.comebackThreshold && !t0.comebackTriggered && this.simTime >= minComebackTime) {
          t0.comebackTriggered = true;
          if (this.arenaRevision === 4) {
            // A real machine bank unlocks, and a one-shot reinforcement
            // magazine releases up to ten collision-free marbles.
            let unlocked = 0;
            for (const tile of this.obstacles) {
              if (tile.tileType === 'press' && tile.allowedTeam === t0.id && tile.locked) {
                tile.locked = false; tile.pulse = 1; unlocked++;
              }
            }
            const balls = this.pool.active;
            for (const ball of balls) {
              if (ball.teamId === t0.id && !ball.eliminated) {
                ball.speedMultiplier *= 1.4; ball.vy += 120;
              }
            }
            let released = 0;
            for (let k = 0; k < 10; k++) {
              if (this._spawnBallFromTeam(t0, 160 + (k % 4) * 85,
                  this.arena.topY + 70 + Math.floor(k / 4) * 45, t0.radius, 1.35)) released++;
            }
            this.emitEvent('comeback_trigger', {
              teamId: t0.id, x: 300, y: 900, intensity: 0.95, lane: t0.lane,
              data: { deficit: diff, deficitRatio: deficit, boost: 1.4,
                unlockedPresses: unlocked, reinforcements: released }
            });
            return;
          }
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

    _stepPhysics(dt) { return collisionSolver._stepPhysics(this, dt); }
    _clampBallToArena(b) { return collisionSolver._clampBallToArena(this, b); }
    _resolveStaticSurfaceBounce(b, nx, ny, obsVx, obsVy, obsRestitution, obsFriction = 0.18) { return collisionSolver._resolveStaticSurfaceBounce(this, b, nx, ny, obsVx, obsVy, obsRestitution, obsFriction); }
    _resolveBallCollision(a, b) { return collisionSolver._resolveBallCollision(this, a, b); }
    _handleAbilityCollision(attacker, defender, impactSpeed) { return collisionSolver._handleAbilityCollision(this, attacker, defender, impactSpeed); }
    _resolveMachineCollision(b, tile) { return collisionSolver._resolveMachineCollision(this, b, tile); }
    _resolvePegCollision(b, peg) { return collisionSolver._resolvePegCollision(this, b, peg); }
    _resolveRotatorCollision(b, rot) { return collisionSolver._resolveRotatorCollision(this, b, rot); }
    _resolveAABBOverlap(b, minX, maxX, minY, maxY) { return collisionSolver._resolveAABBOverlap(this, b, minX, maxX, minY, maxY); }
    _resolveBarrierCollision(b, bar) { return collisionSolver._resolveBarrierCollision(this, b, bar); }
    _resolveAABBWall(b, minX, maxX, minY, maxY, restitution = 0.82, friction = 0.18) { return collisionSolver._resolveAABBWall(this, b, minX, maxX, minY, maxY, restitution, friction); }

    // For a shared narrowing gate, process crossings by swept time. Exact
    // simultaneous crossings share the pre-group opening; all credited passes
    // shrink it for subsequent (later) crossings, independent of pool order.
    _checkNarrowingGate(gate, balls) {
      const crossing = [], others = [];
      for (const b of balls) {
        if (!b.active || b.eliminated || (gate.teamId && gate.teamId !== b.teamId)) continue;
        if (b.prevY <= gate.y && b.y > gate.y) {
          crossing.push({ b, time: (gate.y - b.prevY) / (b.y - b.prevY) });
        } else others.push(b);
      }
      crossing.sort((a, b) => a.time - b.time || a.b.id - b.b.id);
      for (let i = 0; i < crossing.length;) {
        const width = gate.width;
        const time = crossing[i].time;
        do {
          this._checkGate(crossing[i++].b, gate, width);
        } while (i < crossing.length && Math.abs(crossing[i].time - time) <= 1e-9);
      }
      for (const b of others) this._checkGate(b, gate);
    }

    _checkGate(b, gate, openingWidth = gate.width) {
      if (gate.teamId && gate.teamId !== b.teamId) return;
      const halfH = gate.height * 0.5;
      const halfW = openingWidth * 0.5;

      if (gate.kind === 'narrowing') {
        const gateMinY = gate.y - halfH;
        const gateMaxY = gate.y + halfH;
        const leftWallMaxX = gate.x - halfW;
        const rightWallMinX = gate.x + halfW;

        if (b.y + b.radius >= gateMinY && b.y - b.radius <= gateMaxY) {
          this._resolveAABBWall(b, this.arena.leftX, leftWallMaxX, gateMinY, gateMaxY, 0.82, 0.18);
          this._resolveAABBWall(b, rightWallMinX, this.arena.rightX, gateMinY, gateMaxY, 0.82, 0.18);
        }

        // Physical swept crossing verification: center crossed gate.y downward while fitting inside the opening
        const crossedDown = b.prevY <= gate.y && b.y > gate.y;
        if (!crossedDown) return;
        const dyCross = b.y - b.prevY;
        const tCross = dyCross > 1e-8 ? DetMath.clamp((gate.y - b.prevY) / dyCross, 0, 1) : 1;
        const crossX = b.prevX + (b.x - b.prevX) * tCross;
        const fitsOpening = DetMath.abs(crossX - gate.x) <= halfW - b.radius * (this.arenaRevision === 4 ? 1 : 0.5);
        if (this.arenaRevision === 4 && this.mode === 'impossible_gate' &&
            (b.finished || gate.id !== 'narrow_gate_' + b.gatesPassed)) return;
        if (!fitsOpening) return;
        if (b._lastGateId === gate.id) return;
        b._lastGateId = gate.id;
        b.gatesPassed++;
        gate.passCount++;
        Reactive?.recordGate(gate, this.simTime, b, 'narrow', 1);
        const clearance = halfW - DetMath.abs(crossX - gate.x) - b.radius;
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

      // Swept forward (downward) crossing check so grazing or upward bounces never trigger gates
      const crossedDown = b.prevY <= gate.y && b.y > gate.y;
      if (!crossedDown) return;
      const dyCross = b.y - b.prevY;
      const tCross = dyCross > 1e-8 ? DetMath.clamp((gate.y - b.prevY) / dyCross, 0, 1) : 1;
      const crossX = b.prevX + (b.x - b.prevX) * tCross;

      const inOpening = DetMath.abs(crossX - gate.x) <= halfW;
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
        Reactive?.recordGate(gate, this.simTime, b, 'clone', spawned);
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
        Reactive?.recordGate(gate, this.simTime, b, 'add', spawned);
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
        Reactive?.recordGate(gate, this.simTime, b, 'boost', gate.value || 1.2);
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
          if (this.arenaRevision === 4 && this.mode === 'impossible_gate' &&
              b.gatesPassed !== this.gates.filter(g => g.kind === 'narrowing').length) return;
          b.finished = true;
          b.finishTime = this.simTime;
          if (team) {
            team.finishedCount++;
            team.score += this.winCondition === 'most_laps' ? 1 : 10;
          }
          Reactive?.recordGate(gate, this.simTime, b, 'lap', 1);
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
        if (d < sz.radius - b.radius - 2) b._hazardContacts?.delete('safe_zone');
        if (d > sz.radius + b.radius * 0.5) {
          this._handleHazardContact(b, 'safe_zone', -(b.x - sz.x) / d, -(b.y - sz.y) / d,
            d - Math.max(0, sz.radius - b.radius - 1));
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
          if (Math.abs(b.x-h.x) > h.width*.5+b.radius+2 ||
              Math.abs(b.y-h.y) > h.height*.5+b.radius+2) b._hazardContacts?.delete(h.id);
          if (DetMath.abs(b.x - h.x) < h.width * 0.5 + b.radius &&
              DetMath.abs(b.y - h.y) < h.height * 0.5 + b.radius) {
            const dx = b.x - h.x, dy = b.y - h.y;
            const ox = h.width * .5 + b.radius - Math.abs(dx);
            const oy = h.height * .5 + b.radius - Math.abs(dy);
            this._handleHazardContact(b, h.id, ox <= oy ? (Math.sign(dx) || 1) : 0,
              ox <= oy ? 0 : (Math.sign(dy) || 1), Math.min(ox, oy) + 1);
            return;
          }
        } else if (h.kind === 'sweeper') {
          const d = DetMath.dist(b.x, b.y, h.x, h.y);
          if (d > h.radius + b.radius + 2) b._hazardContacts?.delete(h.id);
          if (d < h.radius + b.radius) {
            const nx = d > 1e-8 ? (b.x - h.x) / d : 1;
            const ny = d > 1e-8 ? (b.y - h.y) / d : 0;
            this._handleHazardContact(b, h.id, nx, ny, h.radius + b.radius - d + 1);
            return;
          }
        }
      }
    }

    _handleHazardContact(b, reason, nx, ny, separation) {
      // A shield absorbs one hazard impact, not one hit per solver substep.
      // Resolve the contact along its normal so a lateral safe-ring impact
      // returns the marble inward rather than repeatedly stripping shields.
      if (b._hazardContacts?.has(reason) || b._hazardFrames?.get(reason) === this.frameIndex) {
        b.x += nx * separation; b.y += ny * separation;
        return;
      }
      if (b.shield <= 0) { this._eliminateBall(b, reason); return; }
      (b._hazardContacts ??= new Set()).add(reason);
      (b._hazardFrames ??= new Map()).set(reason, this.frameIndex);
      this._eliminateBall(b, reason, false);
      b.x += nx * separation; b.y += ny * separation;
      const normalSpeed = b.vx * nx + b.vy * ny;
      if (normalSpeed < 180) {
        b.vx += (180 - normalSpeed) * nx;
        b.vy += (180 - normalSpeed) * ny;
      }
    }

    _eliminateBall(b, reason, legacyBounce = true) {
      if (b.eliminated) return;
      if (b.shield > 0) {
        b.shield--;
        b.shieldCooldown = 2.5;
        if (legacyBounce) b.vy = -DetMath.abs(b.vy) - 180;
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

    _getSpawnBounds(radius, lane) {
      const arena = this.arena;
      let minX = arena.leftX + radius;
      let maxX = arena.rightX - radius;
      if (arena.splitLanes) {
        if (lane === 'left') maxX = arena.centerX - 6 - radius;
        else minX = arena.centerX + 6 + radius;
      }
      if (maxX < minX) {
        const mid = (minX + maxX) * 0.5;
        minX = mid;
        maxX = mid;
      }
      return {
        minX,
        maxX,
        minY: arena.topY + radius,
        maxY: arena.bottomY - radius
      };
    }

    _minClearanceAt(x, y, radius) {
      let minClearance = Infinity;
      const zone = this.arena.safeZone;
      if (zone?.active) minClearance = Math.min(minClearance, zone.radius - radius - 2 - Math.hypot(x-zone.x,y-zone.y));
      for (const h of this.hazards) {
        if (!h.active) continue;
        if (h.kind === 'sweeper') minClearance = Math.min(minClearance, Math.hypot(x-h.x,y-h.y) - h.radius - radius - 2);
        else if (h.kind === 'spike_wall') {
          const dx = Math.max(0, Math.abs(x-h.x)-h.width/2), dy = Math.max(0, Math.abs(y-h.y)-h.height/2);
          minClearance = Math.min(minClearance, Math.hypot(dx,dy)-radius-2);
        }
      }
      const balls = this.pool.active;
      for (let i = 0; i < balls.length; i++) {
        const other = balls[i];
        if (!other.active || other.eliminated) continue;
        const d = DetMath.dist(x, y, other.x, other.y);
        const clearance = d - (radius + other.radius + 2);
        if (clearance < minClearance) minClearance = clearance;
      }
      for (let o = 0; o < this.obstacles.length; o++) {
        const obs = this.obstacles[o];
        if (obs.kind === 'peg' && !obs.broken) {
          const clearance = DetMath.dist(x, y, obs.x, obs.y) - (radius + obs.radius + 2);
          if (clearance < minClearance) minClearance = clearance;
        } else if (obs.kind === 'barrier' && !obs.broken) {
          const halfW = obs.width * 0.5;
          const halfH = obs.height * 0.5;
          const cx = DetMath.clamp(x, obs.x - halfW, obs.x + halfW);
          const cy = DetMath.clamp(y, obs.y - halfH, obs.y + halfH);
          const d = DetMath.dist(x, y, cx, cy);
          const inside = (x >= obs.x - halfW && x <= obs.x + halfW && y >= obs.y - halfH && y <= obs.y + halfH);
          const clearance = inside ? -(radius + 2) : (d - (radius + 2));
          if (clearance < minClearance) minClearance = clearance;
        } else if (obs.kind === 'rotator') {
          const cosA = DetMath.cos(obs.angle);
          const sinA = DetMath.sin(obs.angle);
          const halfLen = obs.length * 0.5;
          const rx = x - obs.x;
          const ry = y - obs.y;
          const clampedX = DetMath.clamp(rx * cosA + ry * sinA, -halfLen, halfLen);
          const cx = obs.x + clampedX * cosA;
          const cy = obs.y + clampedX * sinA;
          const clearance = DetMath.dist(x, y, cx, cy) - (radius + obs.thickness * 0.5 + 2);
          if (clearance < minClearance) minClearance = clearance;
        }
      }
      for (let g = 0; g < this.gates.length; g++) {
        const gate = this.gates[g];
        if (gate.kind === 'narrowing') {
          const halfH = gate.height * 0.5;
          const halfW = gate.width * 0.5;
          if (y + radius + 2 >= gate.y - halfH && y - radius - 2 <= gate.y + halfH) {
            if (DetMath.abs(x - gate.x) > halfW - radius - 2) {
              const clearance = (halfW - radius - 2) - DetMath.abs(x - gate.x);
              if (clearance < minClearance) minClearance = clearance;
            }
          }
        }
      }
      return minClearance;
    }

    _findCollisionFreeSpawnPos(x, y, radius, lane) {
      const bounds = this._getSpawnBounds(radius, lane);
      const baseX = DetMath.clamp(x, bounds.minX, bounds.maxX);
      const baseY = DetMath.clamp(y, bounds.minY, bounds.maxY);

      if (this._minClearanceAt(baseX, baseY, radius) >= 0) {
        return { x: baseX, y: baseY };
      }

      const stepDist = radius * 1.15 + 4;
      const numAngles = 12;
      for (let ring = 1; ring <= 6; ring++) {
        const dist = ring * stepDist;
        for (let a = 0; a < numAngles; a++) {
          const theta = (a / numAngles) * DetMath.TWO_PI + ring * 0.26;
          const cx = DetMath.clamp(baseX + DetMath.cos(theta) * dist, bounds.minX, bounds.maxX);
          const cy = DetMath.clamp(baseY + DetMath.sin(theta) * dist, bounds.minY, bounds.maxY);
          const clearance = this._minClearanceAt(cx, cy, radius);
          if (clearance >= 0) {
            return { x: cx, y: cy };
          }
        }
      }
      return null;
    }

    _spawnBallFromTeam(team, x, y, radius, speedScale = 1.0) {
      if (!team) return null;
      // Enforce controlled entity caps across all scoring versions
      const perTeamCap = Math.max(team.initialCount, Math.min(80, Math.floor(this.maxEntities / Math.max(1, this.teams.length))));
      if (team.activeCount >= perTeamCap) return null;
      if (this.pool.active.length >= this.maxEntities) return null;

      const r = radius || team.radius;
      if (!Number.isFinite(r) || r < 6 || r > 48) return null;
      const arena = this.arena;
      const lane = arena.splitLanes ? team.lane : 'center';
      const pos = this._findCollisionFreeSpawnPos(x, y, r, lane);
      if (!pos) return null;
      if (r > this.maxBallRadius) this.maxBallRadius = r;
      const sx = pos.x;
      const sy = pos.y;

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
        if (this.arenaRevision === 4) return team.finishedCount;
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

      const currentLeader = m0 > m1 ? t0.id : m1 > m0 ? t1.id : null;
      this.leader = currentLeader;
      if (currentLeader && currentLeader !== this.lastNonTiedLeader) {
        if (this.lastNonTiedLeader !== null) this.leadChanges++;
        this.lastNonTiedLeader = currentLeader;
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

    _getFinishTarget() {
      const t0 = this.teams[0], t1 = this.teams[1];
      if (!t0 || !t1) return 2;
      const base = Math.min(t0.initialCount, t1.initialCount);
      if (this.arenaRevision === 4 && this.winCondition === 'first_to_finish') {
        return Math.max(4, base - 1);
      }
      return Math.max(2, Math.floor(base * 0.5));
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
        const target = this._getFinishTarget();
        if (t0.finishedCount >= target || t1.finishedCount >= target) {
          shouldFinish = true;
        }
      }

      let finishReason = null;
      if (this.targetScore !== null && t0 && t1 &&
          (this._getTeamMetric(t0) >= this.targetScore || this._getTeamMetric(t1) >= this.targetScore)) {
        shouldFinish = true;
        finishReason = 'target';
      }
      if (this.simTime >= this.durationSeconds) {
        shouldFinish = true;
        finishReason = finishReason || 'time_limit';
      }
      if (this.winCondition === 'barrier_damage') {
        const barriers = this.obstacles.filter(o => o.kind === 'barrier');
        if (barriers.length && barriers.every(o => o.broken)) {
          shouldFinish = true;
          finishReason = finishReason || 'all_broken';
        }
      }

      if (shouldFinish && !this.isFinished) {
        this.isFinished = true;
        let winnerTeam = null;
        let loserTeam = null;
        if (t0 && t1) {
          const m0 = this._getTeamMetric(t0);
          const m1 = this._getTeamMetric(t1);
          if (!this.legacyTie && m0 === m1) {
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
          isFinished: true,
          // Only target races carry these, so timer-only results stay unchanged.
          ...(this.targetScore !== null ? { targetScore: this.targetScore, finishReason } : {})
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
        arenaRevision: this.arenaRevision,
        gravity: { x: this.chaosGravityX, y: this.chaosGravityY },
        finishTarget: this.winCondition === 'first_to_finish' && this.teams.length >= 2
          ? this._getFinishTarget() : null,
        targetScore: this.targetScore,
        arena: this.arenaRevision === 4 ? { ...this.arena, safeZone: { ...this.arena.safeZone },
          ...(this.arena.course ? { course: { ...this.arena.course, stages: this.arena.course.stages.map(s => ({ ...s })) } } : {}) } : this.arena,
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
          speedMultiplier: b.speedMultiplier,
          abilities: this.arenaRevision === 4 && Array.isArray(b.abilities) ? b.abilities.slice() : undefined,
          shield: b.shield,
          maxShield: b.maxShield,
          hp: b.hp,
          maxHp: b.maxHp
        })),
        obstacles: this.arenaRevision === 4 ? this.obstacles.map(o => Reactive.isReactive(o) ? Reactive.snapshotTile(o) : { ...o }) : this.obstacles,
        gates: this.arenaRevision === 4 ? this.gates.map(({ cooldownByBall, ...g }) => ({ ...g, machine: g.machine ? { ...g.machine } : null })) : this.gates,
        hazards: this.arenaRevision === 4 ? this.hazards.map(h => ({ ...h })) : this.hazards,
        leader: this.leader,
        isFinished: this.isFinished,
        result: this.result
      };
    }
  }

  return { MarbleLabSimulation };
});
