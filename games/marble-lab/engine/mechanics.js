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

  const Reactive = typeof MarbleLabReactiveTiles !== 'undefined' ? MarbleLabReactiveTiles
    : (typeof require === 'function' ? require('./reactive-tiles.js') : null);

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

  const MATERIAL_PROPERTIES = Object.freeze({
    glass: { restitution: 0.90, friction: 0.14, airDrag: 0.08, spinDrag: 0.35 },
    ceramic: { restitution: 0.86, friction: 0.20, airDrag: 0.10, spinDrag: 0.45 },
    metal: { restitution: 0.84, friction: 0.18, airDrag: 0.09, spinDrag: 0.40 },
    stone: { restitution: 0.78, friction: 0.28, airDrag: 0.12, spinDrag: 0.55 }
  });

  function getMaterialProps(material) {
    return MATERIAL_PROPERTIES[material] || MATERIAL_PROPERTIES.glass;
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
        prevX: 0,
        prevY: 0,
        vx: 0,
        vy: 0,
        angle: 0,
        spin: 0,
        radius: 14,
        mass: 1,
        inertia: 98,
        restitution: 0.88,
        friction: 0.16,
        material: 'glass',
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
      b.prevX = b.x;
      b.prevY = b.y;
      b.vx = props.vx || 0;
      b.vy = props.vy || 0;
      b.angle = props.angle != null ? props.angle : 0;
      b.spin = props.spin != null ? props.spin : 0;
      b.radius = props.radius || 14;
      b.mass = props.mass || 1;
      b.inertia = 0.5 * b.mass * b.radius * b.radius;
      b.material = props.material || 'glass';
      const mat = getMaterialProps(b.material);
      b.restitution = props.restitution != null ? props.restitution : mat.restitution;
      b.friction = props.friction != null ? props.friction : mat.friction;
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
      b._hazardContacts = null;
      b._hazardFrames = null;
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
        { id: 'left', label: 'MULTIPLY', color: '#cb72ff', material: 'glass', initialCount: 1, radius: 16, mass: 1.2, speedMultiplier: 0.9, abilities: ['multiply_on_hit'] },
        { id: 'right', label: 'HYPER SPEED', color: '#38bdf8', material: 'ceramic', initialCount: 4, radius: 13, mass: 1.0, speedMultiplier: 1.85, abilities: ['speed_surge'] }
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
        { id: 'left', label: 'TITAN', color: '#f97316', material: 'metal', initialCount: 1, radius: 46, mass: 18.0, speedMultiplier: 1.15, abilities: ['giant', 'barrier_crusher'] },
        { id: 'right', label: 'SWARM', color: '#79ef43', material: 'glass', initialCount: 28, radius: 10, mass: 0.45, speedMultiplier: 1.1, abilities: ['swarm_agility'] }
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
        { id: 'left', label: 'SPLITTER', color: '#e879f9', material: 'glass', initialCount: 3, radius: 18, mass: 1.3, speedMultiplier: 1.15, abilities: ['split_on_hit'] },
        { id: 'right', label: 'AEGIS', color: '#22d3ee', material: 'metal', initialCount: 6, radius: 19, mass: 1.8, speedMultiplier: 1.0, abilities: ['shield'] }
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
        { id: 'left', label: 'ORDER', color: '#60a5fa', material: 'ceramic', initialCount: 6, radius: 15, mass: 1.2, speedMultiplier: 1.0, abilities: ['steady_gravity'] },
        { id: 'right', label: 'CHAOS', color: '#f43f5e', material: 'stone', initialCount: 6, radius: 15, mass: 1.2, speedMultiplier: 1.25, abilities: ['chaos_gravity'] }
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
        { id: 'left', label: 'CRIMSON', color: '#fb7185', material: 'stone', initialCount: 10, radius: 15, mass: 1.2, speedMultiplier: 1.08, abilities: ['survivor'] },
        { id: 'right', label: 'EMERALD', color: '#34d399', material: 'ceramic', initialCount: 10, radius: 15, mass: 1.2, speedMultiplier: 1.08, abilities: ['survivor'] }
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
        { id: 'left', label: 'UNDERDOG', color: '#a855f7', material: 'glass', initialCount: 2, radius: 15, mass: 1.1, speedMultiplier: 0.95, abilities: ['comeback_boost', 'multiply_on_hit'] },
        { id: 'right', label: 'FAVORITE', color: '#facc15', material: 'ceramic', initialCount: 10, radius: 15, mass: 1.1, speedMultiplier: 1.15, abilities: ['frontrunner'] }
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
        { id: 'left', label: 'PRECISION', color: '#38bdf8', material: 'glass', initialCount: 6, radius: 14, mass: 1.1, speedMultiplier: 1.1, abilities: ['precision'] },
        { id: 'right', label: 'FORCE', color: '#fb923c', material: 'stone', initialCount: 8, radius: 16, mass: 1.6, speedMultiplier: 1.2, abilities: ['force'] }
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
        { id: 'left', label: 'PHANTOM', color: '#c084fc', material: 'glass', initialCount: 8, radius: 14, mass: 1.0, speedMultiplier: 1.2, abilities: ['one_life'] },
        { id: 'right', label: 'VANGUARD', color: '#4ade80', material: 'metal', initialCount: 8, radius: 14, mass: 1.2, speedMultiplier: 1.05, abilities: ['one_life'] }
      ]
    }
  };

  function resolveModeDefinition(mode) {
    if (!Object.prototype.hasOwnProperty.call(MODE_DEFINITIONS, mode)) throw new Error('Unknown Marble Lab mode: ' + mode);
    return MODE_DEFINITIONS[mode];
  }

  function buildScenario(config, pool, rng) {
    const mode = config.mode || 'multiplication_vs_speed';
    const def = resolveModeDefinition(mode);
    const rules = config.rules || {};
    const v4 = rules.arenaRevision === 4;
    const v3 = rules.arenaRevision === 3 || v4;
    if (v4 && !Reactive) throw new Error('Reactive tile engine missing');
    const arena = {
      width: 1080,
      height: 1920,
      revision: rules.arenaRevision || 2,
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
        radius: v3 && mode === 'one_life_challenge' ? 820 : (v3 && mode === 'split_vs_shield' ? 780 : 620),
        minRadius: v3 && (mode === 'one_life_challenge' || mode === 'split_vs_shield') ? 260 : 180,
        shrinkRate: v4 && (mode === 'split_vs_shield' || mode === 'one_life_challenge') ? 5.5
          : (v3 && mode === 'last_marble_standing' ? 12
          : (v3 && (mode === 'split_vs_shield' || mode === 'one_life_challenge') ? 9
          : (mode === 'last_marble_standing' ? 22 : 14)))
      }
    };

    if (rules.courseLayout === 'factory_run') {
      if (!v4 || mode !== 'multiplication_vs_speed' || !arena.splitLanes || arena.safeZone.active ||
          rules.winCondition !== 'most_laps') throw new Error('Unsupported factory course configuration');
      arena.bottomY = 4480;
      arena.height = 4680;
      arena.course = {
        id: 'factory_run',
        stages: [
          { id: 'feed', label: 'THE FACTORY', startY: 280, endY: 1510 },
          { id: 'power', label: 'POWER CHAMBER', startY: 1510, endY: 2940 },
          { id: 'final', label: 'FINAL DESCENT', startY: 2940, endY: 4480 }
        ]
      };
    }

    if (config.competitors != null && (!Array.isArray(config.competitors) || config.competitors.length !== 2)) {
      throw new Error('Marble Lab requires exactly two competitors');
    }
    const rawCompetitors = config.competitors ?? def.competitors;
    if (rawCompetitors.some(c => !c || typeof c !== 'object' || Array.isArray(c))) throw new Error('Invalid competitor');

    const teams = rawCompetitors.map((c, idx) => {
      const fallback = def.competitors[idx] || def.competitors[0];
      const lane = idx === 0 ? 'left' : (idx === 1 ? 'right' : 'center');
      return {
        id: c.id || fallback.id,
        label: c.label || fallback.label,
        color: c.color || fallback.color,
        material: c.material || fallback.material || 'glass',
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

    if (new Set(teams.map(t => t.id)).size !== 2) throw new Error('Competitor IDs must be distinct');
    for (const t of teams) {
      if (!Number.isInteger(t.initialCount) || t.initialCount < 1 ||
          !Number.isFinite(t.radius) || t.radius < 6 || t.radius > 48 ||
          !Number.isFinite(t.mass) || t.mass <= 0 ||
          !Number.isFinite(t.speedMultiplier) || t.speedMultiplier <= 0 || t.speedMultiplier > 3) {
        throw new RangeError('Invalid competitor physics or population for ' + t.id);
      }
    }
    if (teams.reduce((n, t) => n + t.initialCount, 0) > pool.maxCapacity) {
      throw new Error('Entity cap cannot accommodate the declared initial matchup');
    }
    const obstacles = [];
    const gates = [];
    const hazards = [];

    // Build peg grid / rotating bars / breakable barriers
    const pegRows = v4 || (v3 && mode === 'giant_vs_swarm') ? 0 : mode === 'last_marble_standing' ? 4 : 6;
    if (v4) obstacles.push(...Reactive.buildLayout(mode, arena, teams));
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
          const offset = (r % 2 === 1 && !(v3 && mode === 'gravity_vs_chaos')) ? step * 0.35 : 0;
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

    // Low-gravity survival chamber: moving paddles physically return marbles
    // toward the center before the shrinking ring overtakes them.
    if (v3 && (mode === 'last_marble_standing' || mode === 'split_vs_shield' || (v4 && mode === 'one_life_challenge'))) {
      for (let side = 0; side < 2; side++) {
        obstacles.push({ id: 'survival_paddle_' + side, kind: 'rotator',
          x: side === 0 ? 335 : 745, y: 1350, length: mode === 'split_vs_shield' || mode === 'one_life_challenge' ? 240 : 260, thickness: 24,
          angle: side === 0 ? -0.35 : 0.35, angularVelocity: side === 0 ? 1.3 : -1.3,
          restitution: 0.94, lane: 'center', pulse: 0, hitCount: 0 });
      }
    }

    // For a controlled gravity experiment, both lanes have the same geometry.
    if (v3 && mode === 'gravity_vs_chaos') {
      for (const ob of obstacles.filter(o => o.kind === 'rotator')) {
        obstacles.push({ ...ob, id: ob.id + '_matched', x: ob.x - 480, lane: 'left' });
      }
    }

    // Breakable barriers for giant_vs_swarm or breakable gateMode
    if (v3 && mode === 'giant_vs_swarm') {
      // A fortress of individual blocks rather than three thin full-width bars.
      // Keep a gap wide enough for the titan at alternating sides. Both teams
      // can damage the same physical blocks, and every removed HP is scored.
      for (let row = 0; row < 3; row++) {
        const y = 690 + row * 350;
        const start = row % 2 === 0 ? 255 : 185;
        for (let col = 0; col < 4; col++) {
          const hp = 115 + row * 25;
          obstacles.push({ id: 'fortress_' + row + '_' + col, kind: 'barrier',
            x: start + col * 175, y, width: 166, height: 48, hp, maxHp: hp,
            broken: false, restitution: 0.64, lane: 'center' });
        }
      }
    } else if (mode === 'giant_vs_swarm' || rules.gateMode === 'breakable') {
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
          width: v4 ? 216 - i * 28 : 240 - i * 30,
          minWidth: v4 ? 38 : 36,
          shrinkPerPass: v4 ? 12 : 18,
          height: 22,
          passCount: 0,
          lane: 'center',
          label: 'NARROWING GATE'
        });
      }
    } else if (arena.splitLanes && !(v3 && mode === 'gravity_vs_chaos')) {
      const gateYs = arena.course ? [650, 1810, 3290] : rules.scoringVersion === 2 && (mode === 'multiplication_vs_speed' || mode === 'comeback_machine') ? [520, 920, 1320] : [640, 1020, 1380];
      for (let i = 0; i < gateYs.length; i++) {
        const leftMult = mode === 'multiplication_vs_speed' || (mode === 'comeback_machine' && (!v3 || i === 1));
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
      const spikeHeight = v4 && mode === 'one_life_challenge' ? 240 : (v4 && mode === 'split_vs_shield' ? 260 : (v3 && mode === 'one_life_challenge' ? 360 : (v3 && mode === 'split_vs_shield' ? 420 : 760)));
      const sweeperRadius = v4 && (mode === 'one_life_challenge' || mode === 'split_vs_shield') ? 18 : (v3 && (mode === 'one_life_challenge' || mode === 'split_vs_shield') ? 22 : 34);
      const sweeperVx = v4 && (mode === 'one_life_challenge' || mode === 'split_vs_shield') ? 115 : (v3 && mode === 'one_life_challenge' ? 135 : (v3 && mode === 'split_vs_shield' ? 140 : 220));
      hazards.push({
        id: 'hazard_left_spike',
        kind: 'spike_wall',
        x: arena.leftX + 26,
        y: 1020,
        width: 24,
        height: spikeHeight,
        active: true,
        lane: 'left'
      });
      hazards.push({
        id: 'hazard_right_spike',
        kind: 'spike_wall',
        x: arena.rightX - 26,
        y: 1020,
        width: 24,
        height: spikeHeight,
        active: true,
        lane: 'right'
      });
      hazards.push({
        id: 'hazard_sweeper',
        kind: 'sweeper',
        x: 540,
        y: 1480,
        radius: sweeperRadius,
        vx: sweeperVx,
        active: true,
        lane: 'center'
      });
    }

    if (v4) for (const gate of gates) Reactive.initializeGate(gate);

    // Spawn initial balls for each team without overlapping existing balls or obstacles
    function hasSpawnOverlap(x, y, radius) {
      const balls = pool.active;
      for (let k = 0; k < balls.length; k++) {
        const other = balls[k];
        const minDist = radius + other.radius + 3;
        if (DetMath.distSq(x, y, other.x, other.y) < minDist * minDist) return true;
      }
      for (let o = 0; o < obstacles.length; o++) {
        const obs = obstacles[o];
        if (obs.kind === 'peg') {
          const minDist = radius + obs.radius + 4;
          if (DetMath.distSq(x, y, obs.x, obs.y) < minDist * minDist) return true;
        } else if (v4 && obs.kind === 'rotator') {
          const c = DetMath.cos(obs.angle), sn = DetMath.sin(obs.angle);
          const d = DetMath.clamp((x - obs.x) * c + (y - obs.y) * sn, -obs.length / 2, obs.length / 2);
          const r = radius + obs.thickness / 2 + 4;
          if (DetMath.distSq(x, y, obs.x + c * d, obs.y + sn * d) < r * r) return true;
        } else if (obs.kind === 'barrier') {
          if (DetMath.abs(x - obs.x) < obs.width * 0.5 + radius + 4 &&
              DetMath.abs(y - obs.y) < obs.height * 0.5 + radius + 4) return true;
        }
      }
      return false;
    }

    for (let t = 0; t < teams.length; t++) {
      const team = teams[t];
      const hasShield = team.abilities.includes('shield');
      for (let i = 0; i < team.initialCount; i++) {
        let minX, maxX;
        if (arena.splitLanes) {
          minX = (team.lane === 'left' ? arena.leftX + 32 : arena.centerX + 32) + team.radius;
          maxX = (team.lane === 'left' ? arena.centerX - 32 : arena.rightX - 32) - team.radius;
        } else {
          minX = (team.lane === 'left' ? arena.leftX + 50 : arena.centerX + 26) + team.radius;
          maxX = (team.lane === 'left' ? arena.centerX - 26 : arena.rightX - 50) - team.radius;
        }
        if (maxX < minX) {
          const mid = (minX + maxX) * 0.5;
          minX = mid;
          maxX = mid;
        }

        let bestX = minX + rng.random() * (maxX - minX);
        let bestY = arena.topY + 42 + (i % 4) * 28;
        let placed = false;

        for (let attempt = 0; attempt < 24; attempt++) {
          let cx = minX + rng.random() * (maxX - minX);
          let cy = arena.topY + 34 + (i % 5) * 24 + rng.range(-8, 8) + attempt * 2;
          // Survival participants must start inside the safe circle, not outside it.
          if (arena.safeZone.active) {
            const zone = arena.safeZone;
            cy = zone.y - zone.radius * 0.65 + (i % 5) * 26 + rng.range(-10, 10);
            const safeRadius = Math.max(20, zone.radius - team.radius - 16);
            const dx = Math.sqrt(Math.max(0, safeRadius * safeRadius - (cy - zone.y) * (cy - zone.y)));
            cx = DetMath.clamp(cx, zone.x - dx, zone.x + dx);
          }
          cx = DetMath.clamp(cx, minX, maxX);
          cy = DetMath.clamp(cy, arena.topY + team.radius + 6, arena.bottomY - team.radius - 60);

          if (attempt === 0) {
            bestX = cx;
            bestY = cy;
          }
          if (!hasSpawnOverlap(cx, cy, team.radius)) {
            bestX = cx;
            bestY = cy;
            placed = true;
            break;
          }
        }
        if (!placed && arena.safeZone.active) {
          const zone = arena.safeZone;
          const safeRadius = Math.max(20, zone.radius - team.radius - 16);
          const dx = Math.sqrt(Math.max(0, safeRadius * safeRadius - (bestY - zone.y) * (bestY - zone.y)));
          bestX = DetMath.clamp(bestX, zone.x - dx, zone.x + dx);
        }

        if (!placed) {
          // Deterministic fallback search, rather than emitting a marble
          // overlapping its neighbors or a mechanical body.
          const step = Math.max(7, team.radius * 1.25);
          const yStart = arena.safeZone.active ? arena.safeZone.y - arena.safeZone.radius + team.radius + 10
            : arena.topY + team.radius + 10;
          const yEnd = arena.safeZone.active ? arena.safeZone.y + arena.safeZone.radius - team.radius - 10
            : arena.topY + 300;
          search: for (let cy = Math.max(arena.topY + team.radius + 6, yStart);
              cy <= Math.min(arena.bottomY - team.radius - 60, yEnd); cy += step) {
            for (let cx = minX; cx <= maxX + 1e-7; cx += step) {
              const z = arena.safeZone;
              if (z.active && Math.hypot(cx - z.x, cy - z.y) + team.radius + 6 > z.radius) continue;
              if (!hasSpawnOverlap(cx, cy, team.radius)) {
                bestX = cx; bestY = cy; placed = true; break search;
              }
            }
          }
          if (!placed) throw new Error('No collision-free spawn for ' + team.id + ' marble ' + i);
        }

        const vx = rng.range(-120, 120) * team.speedMultiplier;
        const vy = rng.range(40, 110) * team.speedMultiplier;
        const matProps = getMaterialProps(team.material);

        const ball = pool.acquire({
          teamId: team.id,
          lane: arena.splitLanes ? team.lane : 'center',
          x: bestX,
          y: bestY,
          vx,
          vy,
          angle: rng.range(0, DetMath.TWO_PI),
          spin: rng.range(-2.0, 2.0),
          radius: team.radius,
          mass: team.mass,
          material: team.material,
          restitution: matProps.restitution,
          friction: matProps.friction,
          color: team.color,
          speedMultiplier: team.speedMultiplier,
          abilities: team.abilities,
          hp: team.abilities.includes('one_life') ? 1 : (team.abilities.includes('giant') ? 25 : (v4 && mode === 'split_vs_shield' ? (team.abilities.includes('split_on_hit') ? 7 : 2) : (v3 && mode === 'split_vs_shield' && team.abilities.includes('split_on_hit') ? 4 : 3))),
          shield: hasShield ? (v4 && mode === 'split_vs_shield' ? 1 : (v3 && mode === 'split_vs_shield' ? 2 : 3)) : 0,
          maxShield: hasShield ? (v4 && mode === 'split_vs_shield' ? 1 : (v3 && mode === 'split_vs_shield' ? 2 : 3)) : 0,
          spawnTime: 0
        });
        if (ball) {
          team.activeCount++;
          team.totalSpawned++;
        } else {
          throw new Error('Entity cap cannot accommodate the declared initial matchup');
        }
      }
    }

    // Matched initial state for the controlled gravity experiment. The
    // second lane is a translation, not a separately randomized launch.
    if (v3 && mode === 'gravity_vs_chaos' && arena.splitLanes &&
        teams[0].initialCount === teams[1].initialCount &&
        teams[0].radius === teams[1].radius && teams[0].mass === teams[1].mass &&
        teams[0].speedMultiplier === teams[1].speedMultiplier && teams[0].material === teams[1].material) {
      const left = pool.active.filter(b => b.teamId === teams[0].id);
      const right = pool.active.filter(b => b.teamId === teams[1].id);
      const laneWidth = arena.centerX - arena.leftX;
      for (let i = 0; i < Math.min(left.length, right.length); i++) {
        Object.assign(right[i], { x: left[i].x + laneWidth, y: left[i].y,
          vx: left[i].vx, vy: left[i].vy, angle: left[i].angle, spin: left[i].spin });
      }
    }

    return { arena, teams, obstacles, gates, hazards };
  }

  return {
    DetMath,
    SpatialHashGrid,
    BallPool,
    MATERIAL_PROPERTIES,
    getMaterialProps,
    MODE_DEFINITIONS,
    resolveModeDefinition,
    buildScenario
  };
});
