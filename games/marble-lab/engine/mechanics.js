// Marble Lab Mechanics, Spatial Hash Grid, Entity Pool & Asymmetric Mode Definitions
// Shared between Node.js and Browser via UMD export.

(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.MarbleLabMechanics = api;
    root.DetMath = root.DetMath || api.DetMath;
    root.SpatialHashGrid = api.SpatialHashGrid;
    root.BallPool = api.BallPool;
  }
})(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';

  // Cross-runtime deterministic math (only +, -, *, /, Math.sqrt)
  const DetMath = (function () {
    const PI = 3.141592653589793;
    const TWO_PI = 6.283185307179586;
    const HALF_PI = 1.5707963267948966;

    function sinCore(x) {
      const x2 = x * x;
      return x * (1 - x2 / 6 * (1 - x2 / 20 * (1 - x2 / 42 * (1 - x2 / 72 * (1 - x2 / 110 * (1 - x2 / 156 * (1 - x2 / 210)))))));
    }

    function sin(x) {
      x = x - TWO_PI * Math.round(x / TWO_PI);
      if (x > HALF_PI) x = PI - x;
      else if (x < -HALF_PI) x = -PI - x;
      return sinCore(x);
    }

    function cos(x) {
      return sin(x + HALF_PI);
    }

    function clamp(v, min, max) {
      return v < min ? min : (v > max ? max : v);
    }

    function abs(v) {
      return v < 0 ? -v : v;
    }

    function min(a, b) {
      return a < b ? a : b;
    }

    function max(a, b) {
      return a > b ? a : b;
    }

    function distSq(ax, ay, bx, by) {
      const dx = ax - bx;
      const dy = ay - by;
      return dx * dx + dy * dy;
    }

    function dist(ax, ay, bx, by) {
      return Math.sqrt(distSq(ax, ay, bx, by));
    }

    return { PI, TWO_PI, HALF_PI, sin, cos, clamp, abs, min, max, distSq, dist };
  })();

  // Zero-allocation 2D Spatial Hash Grid for O(N) broadphase collision queries
  class SpatialHashGrid {
    constructor(width = 1080, height = 1920, cellSize = 64) {
      this.width = width;
      this.height = height;
      this.cellSize = cellSize;
      this.cols = Math.ceil(width / cellSize) + 2;
      this.rows = Math.ceil(height / cellSize) + 2;
      this.totalCells = this.cols * this.rows;
      this.cells = new Array(this.totalCells);
      for (let i = 0; i < this.totalCells; i++) {
        this.cells[i] = [];
      }
      this.activeCells = [];
    }

    clear() {
      for (let i = 0; i < this.activeCells.length; i++) {
        this.cells[this.activeCells[i]].length = 0;
      }
      this.activeCells.length = 0;
    }

    _cellCoord(v, maxCoord) {
      const c = Math.floor(v / this.cellSize) + 1;
      return c < 0 ? 0 : (c >= maxCoord ? maxCoord - 1 : c);
    }

    insert(ball) {
      const minX = this._cellCoord(ball.x - ball.radius, this.cols);
      const maxX = this._cellCoord(ball.x + ball.radius, this.cols);
      const minY = this._cellCoord(ball.y - ball.radius, this.rows);
      const maxY = this._cellCoord(ball.y + ball.radius, this.rows);

      for (let cy = minY; cy <= maxY; cy++) {
        const rowOffset = cy * this.cols;
        for (let cx = minX; cx <= maxX; cx++) {
          const idx = rowOffset + cx;
          const bucket = this.cells[idx];
          if (bucket.length === 0) {
            this.activeCells.push(idx);
          }
          bucket.push(ball);
        }
      }
    }

    query(x, y, radius, out) {
      out.length = 0;
      const minX = this._cellCoord(x - radius, this.cols);
      const maxX = this._cellCoord(x + radius, this.cols);
      const minY = this._cellCoord(y - radius, this.rows);
      const maxY = this._cellCoord(y + radius, this.rows);

      for (let cy = minY; cy <= maxY; cy++) {
        const rowOffset = cy * this.cols;
        for (let cx = minX; cx <= maxX; cx++) {
          const bucket = this.cells[rowOffset + cx];
          for (let i = 0; i < bucket.length; i++) {
            const b = bucket[i];
            if (!b._queried) {
              b._queried = true;
              out.push(b);
            }
          }
        }
      }

      for (let i = 0; i < out.length; i++) {
        out[i]._queried = false;
      }
      return out;
    }
  }

  // Fixed-capacity object pool for marble entities
  class BallPool {
    constructor(maxCapacity = 240) {
      this.maxCapacity = maxCapacity;
      this.pool = new Array(maxCapacity);
      this.active = [];
      this.freeList = [];
      this.nextId = 1;

      for (let i = 0; i < maxCapacity; i++) {
        const b = this._createBlank();
        this.pool[i] = b;
        this.freeList.push(b);
      }
    }

    _createBlank() {
      return {
        id: 0,
        active: false,
        teamId: 'left',
        lane: 'left',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        radius: 14,
        mass: 1,
        color: '#cb72ff',
        speedMultiplier: 1,
        abilities: [],
        hp: 1,
        maxHp: 1,
        shield: 0,
        maxShield: 0,
        shieldCooldown: 0,
        multiplyCooldown: 0,
        hitCount: 0,
        gatesPassed: 0,
        eliminated: false,
        finished: false,
        finishTime: null,
        spawnTime: 0,
        _queried: false
      };
    }

    acquire(props) {
      if (this.freeList.length === 0) return null;
      const b = this.freeList.pop();
      b.id = this.nextId++;
      b.active = true;
      b.teamId = props.teamId || 'left';
      b.lane = props.lane || 'left';
      b.x = props.x || 0;
      b.y = props.y || 0;
      b.vx = props.vx || 0;
      b.vy = props.vy || 0;
      b.radius = props.radius || 14;
      b.mass = props.mass || 1;
      b.color = props.color || '#cb72ff';
      b.speedMultiplier = props.speedMultiplier || 1;
      b.abilities = Array.isArray(props.abilities) ? props.abilities.slice() : [];
      b.hp = props.hp != null ? props.hp : 1;
      b.maxHp = props.maxHp != null ? props.maxHp : b.hp;
      b.shield = props.shield != null ? props.shield : 0;
      b.maxShield = props.maxShield != null ? props.maxShield : b.shield;
      b.shieldCooldown = 0;
      b.multiplyCooldown = 0;
      b.hitCount = 0;
      b.gatesPassed = 0;
      b.eliminated = false;
      b.finished = false;
      b.finishTime = null;
      b.spawnTime = props.spawnTime || 0;
      b._queried = false;
      b._lastGateId = null;
      this.active.push(b);
      return b;
    }

    release(ball) {
      if (!ball || !ball.active) return;
      ball.active = false;
      const idx = this.active.indexOf(ball);
      if (idx !== -1) {
        this.active.splice(idx, 1);
      }
      this.freeList.push(ball);
    }

    reset() {
      this.active.length = 0;
      this.freeList.length = 0;
      this.nextId = 1;
      for (let i = 0; i < this.maxCapacity; i++) {
        this.pool[i].active = false;
        this.pool[i]._queried = false;
        this.freeList.push(this.pool[i]);
      }
    }
  }

  const MODE_DEFINITIONS = {
    multiplication_vs_speed: {
      mode: 'multiplication_vs_speed',
      series: 'impossible_races',
      splitLanes: true,
      winCondition: 'highest_count',
      gravityMode: 'normal',
      gateMode: 'standard',
      defaultDuration: 18,
      competitors: [
        { id: 'left', label: 'MULTIPLY', color: '#cb72ff', initialCount: 1, radius: 16, mass: 1.2, speedMultiplier: 0.9, abilities: ['multiply_on_hit'] },
        { id: 'right', label: 'HYPER SPEED', color: '#38bdf8', initialCount: 4, radius: 13, mass: 1.0, speedMultiplier: 1.85, abilities: ['speed_surge'] }
      ]
    },
    giant_vs_swarm: {
      mode: 'giant_vs_swarm',
      series: 'physics_experiments',
      splitLanes: false,
      winCondition: 'score_threshold',
      gravityMode: 'normal',
      gateMode: 'breakable',
      defaultDuration: 18,
      competitors: [
        { id: 'left', label: 'TITAN', color: '#f97316', initialCount: 1, radius: 46, mass: 18.0, speedMultiplier: 1.15, abilities: ['giant', 'barrier_crusher'] },
        { id: 'right', label: 'SWARM', color: '#79ef43', initialCount: 28, radius: 10, mass: 0.45, speedMultiplier: 1.1, abilities: ['swarm_agility'] }
      ]
    },
    split_vs_shield: {
      mode: 'split_vs_shield',
      series: 'physics_experiments',
      splitLanes: false,
      winCondition: 'last_standing',
      gravityMode: 'normal',
      gateMode: 'standard',
      defaultDuration: 20,
      competitors: [
        { id: 'left', label: 'SPLITTER', color: '#e879f9', initialCount: 3, radius: 18, mass: 1.3, speedMultiplier: 1.15, abilities: ['split_on_hit'] },
        { id: 'right', label: 'AEGIS', color: '#22d3ee', initialCount: 6, radius: 19, mass: 1.8, speedMultiplier: 1.0, abilities: ['shield'] }
      ]
    },
    gravity_vs_chaos: {
      mode: 'gravity_vs_chaos',
      series: 'impossible_races',
      splitLanes: true,
      winCondition: 'first_to_finish',
      gravityMode: 'chaos',
      gateMode: 'standard',
      defaultDuration: 18,
      competitors: [
        { id: 'left', label: 'ORDER', color: '#60a5fa', initialCount: 6, radius: 15, mass: 1.2, speedMultiplier: 1.0, abilities: ['steady_gravity'] },
        { id: 'right', label: 'CHAOS', color: '#f43f5e', initialCount: 6, radius: 15, mass: 1.2, speedMultiplier: 1.25, abilities: ['chaos_gravity'] }
      ]
    },
    last_marble_standing: {
      mode: 'last_marble_standing',
      series: 'last_one_standing',
      splitLanes: false,
      winCondition: 'last_standing',
      gravityMode: 'normal',
      gateMode: 'standard',
      defaultDuration: 22,
      competitors: [
        { id: 'left', label: 'CRIMSON', color: '#fb7185', initialCount: 10, radius: 15, mass: 1.2, speedMultiplier: 1.08, abilities: ['survivor'] },
        { id: 'right', label: 'EMERALD', color: '#34d399', initialCount: 10, radius: 15, mass: 1.2, speedMultiplier: 1.08, abilities: ['survivor'] }
      ]
    },
    comeback_machine: {
      mode: 'comeback_machine',
      series: 'impossible_races',
      splitLanes: true,
      winCondition: 'highest_count',
      gravityMode: 'normal',
      gateMode: 'standard',
      defaultDuration: 20,
      comebackThreshold: 4,
      competitors: [
        { id: 'left', label: 'UNDERDOG', color: '#a855f7', initialCount: 2, radius: 15, mass: 1.1, speedMultiplier: 0.95, abilities: ['comeback_boost', 'multiply_on_hit'] },
        { id: 'right', label: 'FAVORITE', color: '#facc15', initialCount: 10, radius: 15, mass: 1.1, speedMultiplier: 1.15, abilities: ['frontrunner'] }
      ]
    },
    impossible_gate: {
      mode: 'impossible_gate',
      series: 'impossible_races',
      splitLanes: false,
      winCondition: 'first_to_finish',
      gravityMode: 'normal',
      gateMode: 'narrowing',
      defaultDuration: 18,
      competitors: [
        { id: 'left', label: 'PRECISION', color: '#38bdf8', initialCount: 6, radius: 14, mass: 1.1, speedMultiplier: 1.1, abilities: ['precision'] },
        { id: 'right', label: 'FORCE', color: '#fb923c', initialCount: 8, radius: 16, mass: 1.6, speedMultiplier: 1.2, abilities: ['force'] }
      ]
    },
    one_life_challenge: {
      mode: 'one_life_challenge',
      series: 'last_one_standing',
      splitLanes: false,
      winCondition: 'last_standing',
      gravityMode: 'normal',
      gateMode: 'standard',
      defaultDuration: 18,
      competitors: [
        { id: 'left', label: 'PHANTOM', color: '#c084fc', initialCount: 8, radius: 14, mass: 1.0, speedMultiplier: 1.2, abilities: ['one_life'] },
        { id: 'right', label: 'VANGUARD', color: '#4ade80', initialCount: 8, radius: 14, mass: 1.2, speedMultiplier: 1.05, abilities: ['one_life'] }
      ]
    }
  };

  function resolveModeDefinition(mode) {
    return MODE_DEFINITIONS[mode] || MODE_DEFINITIONS.multiplication_vs_speed;
  }

  function buildScenario(config, pool, rng) {
    const mode = config.mode || 'multiplication_vs_speed';
    const def = resolveModeDefinition(mode);
    const rules = config.rules || {};
    const arena = {
      width: 1080,
      height: 1920,
      topY: 280,
      bottomY: 1740,
      leftX: 60,
      rightX: 1020,
      centerX: 540,
      splitLanes: config.splitLanes !== undefined ? !!config.splitLanes : def.splitLanes,
      safeZone: {
        active: mode === 'last_marble_standing' || mode === 'one_life_challenge' || (rules.scoringVersion === 2 && mode === 'split_vs_shield'),
        x: 540,
        y: 1010,
        radius: 620,
        minRadius: 180,
        shrinkRate: mode === 'last_marble_standing' ? 22 : 14
      }
    };

    const rawCompetitors = Array.isArray(config.competitors) && config.competitors.length >= 2
      ? config.competitors
      : def.competitors;

    const teams = rawCompetitors.map((c, idx) => {
      const fallback = def.competitors[idx] || def.competitors[0];
      const lane = idx === 0 ? 'left' : (idx === 1 ? 'right' : 'center');
      return {
        id: c.id || fallback.id,
        label: c.label || fallback.label,
        color: c.color || fallback.color,
        lane,
        initialCount: c.initialCount != null ? c.initialCount : fallback.initialCount,
        radius: c.radius != null ? c.radius : fallback.radius,
        mass: c.mass != null ? c.mass : fallback.mass,
        speedMultiplier: c.speedMultiplier != null ? c.speedMultiplier : fallback.speedMultiplier,
        abilities: (Array.isArray(c.abilities) ? c.abilities : fallback.abilities).map(ability =>
          ability === 'split_on_collision' ? 'split_on_hit' : ability),
        activeCount: 0,
        totalSpawned: 0,
        eliminatedCount: 0,
        finishedCount: 0,
        score: 0,
        comebackTriggered: false,
        shieldBlocks: 0,
        multiplications: 0
      };
    });

    const obstacles = [];
    const gates = [];
    const hazards = [];

    // Build peg grid / rotating bars / breakable barriers
    const pegRows = mode === 'last_marble_standing' ? 4 : 6;
    const startPegY = arena.topY + 170;
    const rowSpacing = 175;

    for (let r = 0; r < pegRows; r++) {
      const y = startPegY + r * rowSpacing;
      if (arena.splitLanes) {
        const cols = 4;
        for (let side = 0; side < 2; side++) {
          const minX = side === 0 ? arena.leftX + 55 : arena.centerX + 55;
          const maxX = side === 0 ? arena.centerX - 55 : arena.rightX - 55;
          const step = (maxX - minX) / (cols - 1);
          const offset = (r % 2 === 1) ? step * 0.35 : 0;
          for (let c = 0; c < cols; c++) {
            const px = DetMath.clamp(minX + c * step + (c === cols - 1 ? -offset * 0.5 : offset * 0.5), minX, maxX);
            obstacles.push({
              id: `peg_${r}_${side}_${c}`,
              kind: 'peg',
              x: px,
              y,
              radius: 14,
              restitution: 0.88,
              lane: side === 0 ? 'left' : 'right'
            });
          }
        }
      } else {
        const cols = 6;
        const minX = arena.leftX + 80;
        const maxX = arena.rightX - 80;
        const step = (maxX - minX) / (cols - 1);
        const offset = (r % 2 === 1) ? step * 0.4 : 0;
        for (let c = 0; c < cols; c++) {
          const px = DetMath.clamp(minX + c * step + (c === cols - 1 ? -offset * 0.3 : offset * 0.3), minX, maxX);
          obstacles.push({
            id: `peg_${r}_${c}`,
            kind: 'peg',
            x: px,
            y,
            radius: 15,
            restitution: 0.9,
            lane: 'center'
          });
        }
      }
    }

    // Rotating obstacles for chaos / last_marble_standing / split_vs_shield
    if (mode === 'gravity_vs_chaos' || mode === 'last_marble_standing' || mode === 'split_vs_shield') {
      const rotX = mode === 'gravity_vs_chaos' ? 780 : 540;
      obstacles.push({
        id: 'rotator_1',
        kind: 'rotator',
        x: rotX,
        y: 860,
        length: 210,
        thickness: 18,
        angle: 0,
        angularVelocity: mode === 'gravity_vs_chaos' ? 2.4 : 1.5,
        restitution: 0.92,
        lane: mode === 'gravity_vs_chaos' ? 'right' : 'center'
      });
      obstacles.push({
        id: 'rotator_2',
        kind: 'rotator',
        x: mode === 'gravity_vs_chaos' ? 780 : 540,
        y: 1280,
        length: 190,
        thickness: 18,
        angle: DetMath.HALF_PI,
        angularVelocity: mode === 'gravity_vs_chaos' ? -2.8 : -1.4,
        restitution: 0.92,
        lane: mode === 'gravity_vs_chaos' ? 'right' : 'center'
      });
    }

    // Breakable barriers for giant_vs_swarm or breakable gateMode
    if (mode === 'giant_vs_swarm' || rules.gateMode === 'breakable') {
      const barrierYs = [720, 1080, 1440];
      for (let i = 0; i < barrierYs.length; i++) {
        obstacles.push({
          id: `barrier_${i}`,
          kind: 'barrier',
          x: 540,
          y: barrierYs[i],
          width: 780,
          height: 24,
          hp: rules.scoringVersion === 2 ? 80 + i * 40 : 24 + i * 16,
          maxHp: rules.scoringVersion === 2 ? 80 + i * 40 : 24 + i * 16,
          broken: false,
          restitution: 0.82,
          lane: 'center'
        });
      }
    }

    // Gates (multiply, narrowing, finish)
    if (mode === 'impossible_gate' || rules.gateMode === 'narrowing') {
      const gateYs = [620, 960, 1300];
      for (let i = 0; i < gateYs.length; i++) {
        gates.push({
          id: `narrow_gate_${i}`,
          kind: 'narrowing',
          x: 540,
          y: gateYs[i],
          width: 240 - i * 30,
          minWidth: 42,
          shrinkPerPass: 18,
          height: 22,
          passCount: 0,
          lane: 'center',
          label: 'NARROWING GATE'
        });
      }
    } else if (arena.splitLanes) {
      const gateYs = rules.scoringVersion === 2 && (mode === 'multiplication_vs_speed' || mode === 'comeback_machine') ? [520, 920, 1320] : [640, 1020, 1380];
      for (let i = 0; i < gateYs.length; i++) {
        const leftMult = mode === 'multiplication_vs_speed' || mode === 'comeback_machine';
        gates.push({
          id: `gate_left_${i}`,
          kind: leftMult ? 'multiply' : 'speed',
          x: 300,
          y: gateYs[i],
          width: 190,
          height: 22,
          value: leftMult ? 2 : 1.15,
          lane: 'left',
          teamId: teams[0].id,
          label: leftMult ? '×2' : 'BOOST',
          cooldownByBall: new Map()
        });
        const rightSpeed = mode === 'multiplication_vs_speed' || (rules.scoringVersion === 2 && mode === 'comeback_machine');
        gates.push({
          id: `gate_right_${i}`,
          kind: rightSpeed ? 'speed' : 'add',
          x: 780,
          y: gateYs[i],
          width: 190,
          height: 22,
          value: rightSpeed ? 1.25 : 2,
          lane: 'right',
          teamId: teams[1].id,
          label: rightSpeed ? 'TURBO' : '+2',
          cooldownByBall: new Map()
        });
      }
    }

    // Finish line gate for race modes
    if (rules.winCondition === 'most_laps' || def.winCondition === 'first_to_finish' || def.winCondition === 'highest_count' || mode === 'impossible_gate') {
      gates.push({
        id: 'finish_gate',
        kind: 'finish',
        x: 540,
        y: arena.bottomY - 40,
        width: arena.rightX - arena.leftX,
        height: 26,
        lane: 'center',
        label: 'FINISH'
      });
    }

    // Hazards for last_marble_standing & one_life_challenge
    if (arena.safeZone.active) {
      hazards.push({
        id: 'hazard_left_spike',
        kind: 'spike_wall',
        x: arena.leftX + 26,
        y: 1020,
        width: 24,
        height: 760,
        active: true,
        lane: 'left'
      });
      hazards.push({
        id: 'hazard_right_spike',
        kind: 'spike_wall',
        x: arena.rightX - 26,
        y: 1020,
        width: 24,
        height: 760,
        active: true,
        lane: 'right'
      });
      hazards.push({
        id: 'hazard_sweeper',
        kind: 'sweeper',
        x: 540,
        y: 1480,
        radius: 34,
        vx: 220,
        active: true,
        lane: 'center'
      });
    }

    // Spawn initial balls for each team
    for (let t = 0; t < teams.length; t++) {
      const team = teams[t];
      const hasShield = team.abilities.includes('shield');
      for (let i = 0; i < team.initialCount; i++) {
        let spawnX;
        if (arena.splitLanes) {
          const minX = team.lane === 'left' ? arena.leftX + 70 : arena.centerX + 70;
          const maxX = team.lane === 'left' ? arena.centerX - 70 : arena.rightX - 70;
          spawnX = minX + rng.random() * (maxX - minX);
        } else {
          const span = team.lane === 'left' ? [arena.leftX + 90, arena.centerX - 40] : [arena.centerX + 40, arena.rightX - 90];
          spawnX = span[0] + rng.random() * (span[1] - span[0]);
        }
        let spawnY = arena.topY + 45 + (i % 4) * 26 + rng.range(-6, 6);
        // Survival participants must start inside the safe circle, not outside it.
        if (arena.safeZone.active) {
          const zone = arena.safeZone;
          spawnY = zone.y - zone.radius * 0.65 + (i % 4) * 26;
          const safeRadius = zone.radius - team.radius - 12;
          const dx = Math.sqrt(Math.max(0, safeRadius * safeRadius - (spawnY - zone.y) ** 2));
          spawnX = DetMath.clamp(spawnX, zone.x - dx, zone.x + dx);
        }
        const vx = rng.range(-120, 120) * team.speedMultiplier;
        const vy = rng.range(40, 110) * team.speedMultiplier;

        const ball = pool.acquire({
          teamId: team.id,
          lane: arena.splitLanes ? team.lane : 'center',
          x: spawnX,
          y: spawnY,
          vx,
          vy,
          radius: team.radius,
          mass: team.mass,
          color: team.color,
          speedMultiplier: team.speedMultiplier,
          abilities: team.abilities,
          hp: team.abilities.includes('one_life') ? 1 : (team.abilities.includes('giant') ? 25 : 3),
          shield: hasShield ? 3 : 0,
          maxShield: hasShield ? 3 : 0,
          spawnTime: 0
        });
        if (ball) {
          team.activeCount++;
          team.totalSpawned++;
        }
      }
    }

    return { arena, teams, obstacles, gates, hazards };
  }

  return {
    DetMath,
    SpatialHashGrid,
    BallPool,
    MODE_DEFINITIONS,
    resolveModeDefinition,
    buildScenario
  };
});
