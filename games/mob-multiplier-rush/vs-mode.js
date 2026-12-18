// Mob Multiplier Rush — VS race ("Can 1 ball beat N?"): a real two-lane physics race.
//
// Every ball the counters report is a simulated body: gravity, air drag, pegs, walls, floor and
// ball-ball contact (spatial hash). Gates are moving bars that cover only part of a lane:
//   ×k gate: each ball that passes through the bar becomes k balls (balls that miss stay single)
//   +k gate: the first ball through it releases k new balls from the bar
// Nothing is scripted: who wins, by how much and when the lead changes all come out of the
// simulation for a given seed. Pick dramatic seeds with scripts/find-vs-seeds.js.
//
// Prototype mix-in: methods run with `this` bound to a MobMultiplierRushGame instance.

(function (root, factory) {
  const methods = factory();
  if (typeof module === 'object' && module.exports) module.exports = methods;
  else root.MobMultiplierRushGame.mixin(methods);
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---- World layout (1080×1920) ------------------------------------------------------------
  const LANE_TOP = 330;
  const HOPPER_FLOOR = 450;     // trapdoor holding the starting balls
  const FIRST_GATE_Y = 580;
  const LAST_GATE_Y = 1250;
  const FLOOR_Y = 1800;
  const LANE_X = { left: [60, 520], right: [560, 1020] };

  // ---- Physics ----------------------------------------------------------------------------
  const BALL_R = 5;              // mean radius
  const RADIUS_JITTER = 0.12;    // ±12%: equal spheres pack into an artificial crystal lattice
  const BALL_R_MAX = BALL_R * (1 + RADIUS_JITTER);
  const PEG_R = 4;
  const GRAVITY = 760;
  const DRAG = 2.6;             // terminal velocity ≈ GRAVITY / DRAG ≈ 290 px/s
  const SUBSTEPS = 3;
  const CONTACT_ITERATIONS = 4; // overlap-correction passes per substep (keeps tall piles from compressing)
  const CELL = 12;              // spatial hash cell (≥ ball diameter)
  const BALL_E = 0.12;          // ball-ball restitution
  const PEG_E = 0.45;
  const WALL_E = 0.4;
  const MAX_BALLS_PER_LANE = 2800;
  const PLUS_SPAWN_PER_FRAME = 24;

  // ---- Presentation timing -------------------------------------------------------------------
  const SLOWMO_SCALE = 0.3;
  const SLOWMO_SECONDS = 1.1;   // wall-clock seconds of slow motion after a lead change
  const SLOWMO_COOLDOWN = 2.5;

  const DEFAULT_GATES = {
    left: [
      { op: '×', val: 3, width: 0.6 },
      { op: '×', val: 3, width: 0.55 },
      { op: '×', val: 4, width: 0.55 },
      { op: '×', val: 4, width: 0.6 },
      { op: '×', val: 5, width: 0.6 },
      { op: '×', val: 5, width: 0.65 }
    ],
    right: [
      { op: '+', val: 100, width: 0.7 },
      { op: '+', val: 100, width: 0.7 },
      { op: '+', val: 100, width: 0.7 },
      { op: '+', val: 100, width: 0.7 },
      { op: '+', val: 100, width: 0.7 },
      { op: '+', val: 100, width: 0.7 }
    ]
  };

  function buildPegs(x0, x1, yTop, yBottom) {
    const pegs = [];
    const spacingX = 46, spacingY = 40;
    let row = 0;
    for (let y = yTop; y <= yBottom; y += spacingY, row++) {
      const offset = (row % 2) * spacingX * 0.5;
      for (let x = x0 + 26 + offset; x <= x1 - 26; x += spacingX) pegs.push({ x, y });
    }
    return pegs;
  }

  return {
    _initVsMode(spec) {
      const gatesSpec = spec.gates || DEFAULT_GATES;
      this.vsDropTime = spec.dropTime ?? 1.0;
      this.vsClock = 0;              // physics time (slows during slow motion)
      this.timeScale = 1;
      this.slowmoRemaining = 0;
      this.slowmoCooldown = 0;
      this.leadChanges = 0;
      this.lastLead = 0;
      this.leadHistory = [];
      this.resultRevealAt = null;
      this.vsBounceBudget = 0;

      const gateYs = (n) => Array.from({ length: n }, (_, i) => n === 1 ? FIRST_GATE_Y : FIRST_GATE_Y + i * (LAST_GATE_Y - FIRST_GATE_Y) / (n - 1));

      const makeLane = (side, start, gateList) => {
        const [x0, x1] = LANE_X[side];
        const ys = gateYs(gateList.length);
        const laneW = x1 - x0;
        const gates = gateList.map((g, i) => {
          const width = Math.min(1, Math.max(0.15, g.width ?? 0.6)) * laneW;
          return {
            idx: i,
            op: g.op === 'x' || g.op === '*' ? '×' : g.op,
            val: g.val,
            y: ys[i],
            w: width,
            amp: (laneW - width) / 2 - 4,
            period: g.period ?? this.rng.range(1.7, 2.9),
            phase: this.rng.range(0, Math.PI * 2),
            x: x0 + laneW / 2 - width / 2,
            fired: false,
            hits: 0,
            flash: 0
          };
        });
        // Peg bands: above the first gate and between consecutive gates
        const bands = [[HOPPER_FLOOR + 40, ys[0] - 38]];
        for (let i = 0; i < ys.length - 1; i++) bands.push([ys[i] + 38, ys[i + 1] - 38]);
        const pegs = bands.flatMap(([a, b]) => b > a ? buildPegs(x0, x1, a, b) : []);
        return { side, x0, x1, start, gates, pegs, balls: [], pending: [], capped: false, pegGrid: null };
      };

      const left = makeLane('left', spec.leftStart ?? 1, gatesSpec.left);
      const right = makeLane('right', spec.rightStart ?? 300, gatesSpec.right);
      this.vsLanes = [left, right];
      for (const lane of this.vsLanes) {
        this._vsBuildPegGrid(lane);
        this._vsFillHopper(lane, lane.start);
        this._vsUpdateGatePositions(lane);
      }

      // Compatibility fields read by the core adapter (getState / getResult / getStats)
      this.leftTrack = { ballCount: left.balls.length, displayCount: left.balls.length };
      this.rightTrack = { ballCount: right.balls.length, displayCount: right.balls.length };
      this.vsBalls = left.balls;
      this.overtakeTriggered = false;
      this.climaxTriggered = false;
    },

    // Starting balls rest in a hex pack on the trapdoor so frame 0 is already physically settled.
    _vsFillHopper(lane, count) {
      const step = BALL_R_MAX * 2 + 0.2;
      const perRow = Math.floor((lane.x1 - lane.x0 - BALL_R * 2 - step / 2) / step);
      const mid = (lane.x0 + lane.x1) / 2;
      for (let i = 0; i < count; i++) {
        const row = Math.floor(i / perRow);
        const inRow = Math.min(perRow, count - row * perRow);
        const col = i % perRow;
        const hexShift = (row % 2 ? 1 : -1) * step / 4;
        const x = mid - ((inRow - 1) * step) / 2 + col * step + (inRow > 1 ? hexShift : 0);
        this._vsAddBall(lane, x, HOPPER_FLOOR - BALL_R_MAX - row * step * 0.87, 0, 0, 0);
      }
    },

    _vsAddBall(lane, x, y, vx, vy, mask) {
      if (lane.balls.length >= MAX_BALLS_PER_LANE) { lane.capped = true; return null; }
      const r = BALL_R * (1 + (this.rng.random() * 2 - 1) * RADIUS_JITTER);
      const b = { x, y, vx, vy, r, mask, id: this.nextBallId++ };
      lane.balls.push(b);
      return b;
    },

    _vsBuildPegGrid(lane) {
      const grid = new Map();
      for (const p of lane.pegs) {
        const key = Math.floor(p.x / CELL) + ',' + Math.floor(p.y / CELL);
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(p);
      }
      lane.pegGrid = grid;
    },

    _vsUpdateGatePositions(lane) {
      const mid = (lane.x0 + lane.x1) / 2;
      for (const g of lane.gates) {
        const cx = mid + g.amp * Math.sin((2 * Math.PI * this.vsClock) / g.period + g.phase);
        g.x = cx - g.w / 2;
      }
    },

    _updateVsMode(dt) {
      // Slow motion is a presentation effect: physics advances by dt * timeScale.
      const target = this.slowmoRemaining > 0 ? SLOWMO_SCALE : 1;
      this.timeScale += (target - this.timeScale) * Math.min(1, dt * 9);
      this.slowmoRemaining = Math.max(0, this.slowmoRemaining - dt);
      this.slowmoCooldown = Math.max(0, this.slowmoCooldown - dt);

      const simDt = dt * this.timeScale;
      this.vsClock += simDt;
      this.vsBounceBudget = 2;

      for (const lane of this.vsLanes) {
        for (const g of lane.gates) g.flash = Math.max(0, g.flash - dt * 3);
        this._vsSpawnPending(lane);
      }

      const h = simDt / SUBSTEPS;
      for (let s = 0; s < SUBSTEPS; s++) {
        for (const lane of this.vsLanes) {
          this._vsUpdateGatePositions(lane);
          this._vsIntegrate(lane, h);
          this._vsCollideBalls(lane);
        }
      }

      const [left, right] = this.vsLanes;
      this.leftTrack.ballCount = this.leftTrack.displayCount = left.balls.length;
      this.rightTrack.ballCount = this.rightTrack.displayCount = right.balls.length;
      this.score = left.balls.length;
      this.maxSwarmSize = Math.max(this.maxSwarmSize, left.balls.length, right.balls.length);

      this._vsTrackLead(dt);
      this._vsCheckFinish();
    },

    _vsSpawnPending(lane) {
      for (const p of lane.pending) {
        const n = Math.min(PLUS_SPAWN_PER_FRAME, p.remaining);
        for (let i = 0; i < n; i++) {
          const x = p.x0 + BALL_R + this.rng.random() * (p.x1 - p.x0 - BALL_R * 2);
          this._vsAddBall(lane, x, p.y + BALL_R + 2 + this.rng.random() * 6, this.rng.range(-60, 60), this.rng.range(40, 110), p.mask);
        }
        p.remaining -= n;
      }
      lane.pending = lane.pending.filter(p => p.remaining > 0);
    },

    _vsIntegrate(lane, h) {
      const open = this.vsClock >= this.vsDropTime;
      const drag = 1 - DRAG * h;
      const born = [];
      const balls = lane.balls;

      for (let i = 0; i < balls.length; i++) {
        const b = balls[i];
        b.vy += GRAVITY * h;
        b.vx *= drag;
        b.vy *= drag;
        const prevY = b.y;
        b.x += b.vx * h;
        b.y += b.vy * h;

        // Trapdoor (closed until drop time)
        if (!open && b.y > HOPPER_FLOOR - b.r) {
          b.y = HOPPER_FLOOR - b.r;
          if (b.vy > 0) b.vy = -b.vy * 0.1;
        }

        // Gates: detect the downward crossing of each gate bar
        for (const g of lane.gates) {
          if (prevY < g.y && b.y >= g.y && b.x >= g.x && b.x <= g.x + g.w) {
            const bit = 1 << g.idx;
            if (b.mask & bit) continue;
            b.mask |= bit;
            g.hits++;
            g.flash = 1;
            if (g.op === '×') {
              for (let k = 1; k < g.val; k++) {
                const a = (k / (g.val - 1)) * Math.PI - Math.PI; // fan out upward-sideways, then fall
                born.push([b.x + Math.cos(a) * BALL_R * 2.2, g.y + 1 + Math.abs(Math.sin(a)) * BALL_R, b.vx + Math.cos(a) * 110, b.vy * 0.55 + 20, b.mask]);
              }
              if (g.hits <= 3 || g.hits % 25 === 0) this._emitAudio('multiplication', 520 + g.idx * 70, 0.12, 1.0);
            } else if (g.op === '+' && !g.fired) {
              g.fired = true;
              lane.pending.push({ remaining: g.val, x0: g.x, x1: g.x + g.w, y: g.y, mask: b.mask });
              this._emitAudio('gate', g.idx, 0.3, 1.2);
            }
            if (g.hits === 1 && g.op === '×') this._emitAudio('gate', g.idx, 0.3, 1.2);
          }
        }

        // Pegs
        const cx = Math.floor(b.x / CELL), cy = Math.floor(b.y / CELL);
        for (let gx = cx - 1; gx <= cx + 1; gx++) {
          for (let gy = cy - 1; gy <= cy + 1; gy++) {
            const list = lane.pegGrid.get(gx + ',' + gy);
            if (!list) continue;
            for (const p of list) {
              const dx = b.x - p.x, dy = b.y - p.y;
              const d2 = dx * dx + dy * dy;
              const min = b.r + PEG_R;
              if (d2 >= min * min || d2 === 0) continue;
              const d = Math.sqrt(d2);
              const nx = dx / d, ny = dy / d;
              b.x = p.x + nx * min;
              b.y = p.y + ny * min;
              const vn = b.vx * nx + b.vy * ny;
              if (vn < 0) {
                b.vx -= (1 + PEG_E) * vn * nx;
                b.vy -= (1 + PEG_E) * vn * ny;
                // tiny seeded tangential kick: pegs are never perfectly symmetric
                const kick = this.rng.range(-18, 18);
                b.vx += -ny * kick;
                b.vy += nx * kick;
                if (vn < -140 && this.vsBounceBudget > 0) {
                  this.vsBounceBudget--;
                  this._emitAudio('bounce', lane.side === 'left' ? 700 : 520, 0.04, 0.6);
                }
              }
            }
          }
        }

        // Walls and floor
        const x0 = lane.x0 + b.r, x1 = lane.x1 - b.r;
        if (b.x < x0) { b.x = x0; if (b.vx < 0) b.vx = -b.vx * WALL_E; }
        else if (b.x > x1) { b.x = x1; if (b.vx > 0) b.vx = -b.vx * WALL_E; }
        if (b.y > FLOOR_Y - b.r) {
          b.y = FLOOR_Y - b.r;
          if (b.vy > 0) b.vy = -b.vy * 0.15;
          b.vx *= 0.92;
        }
      }

      for (const [x, y, vx, vy, mask] of born) this._vsAddBall(lane, x, y, vx, vy, mask);
    },

    // Ball-ball contact via a counting-sort spatial hash (deterministic order).
    _vsCollideBalls(lane) {
      const balls = lane.balls;
      const n = balls.length;
      if (n < 2) return;
      const ox = lane.x0, oy = LANE_TOP - 200;
      const cols = Math.ceil((lane.x1 - lane.x0) / CELL) + 1;
      const rows = Math.ceil((FLOOR_Y - oy) / CELL) + 2;
      const nCells = cols * rows;
      if (!lane._cellStart || lane._cellStart.length < nCells + 1) lane._cellStart = new Int32Array(nCells + 1);
      if (!lane._cellOf || lane._cellOf.length < n) { lane._cellOf = new Int32Array(Math.max(n, 512) * 2); lane._order = new Int32Array(Math.max(n, 512) * 2); }
      const start = lane._cellStart, cellOf = lane._cellOf, order = lane._order;
      start.fill(0, 0, nCells + 1);
      for (let i = 0; i < n; i++) {
        const b = balls[i];
        let cx = Math.floor((b.x - ox) / CELL), cy = Math.floor((b.y - oy) / CELL);
        cx = cx < 0 ? 0 : (cx >= cols ? cols - 1 : cx);
        cy = cy < 0 ? 0 : (cy >= rows ? rows - 1 : cy);
        const c = cy * cols + cx;
        cellOf[i] = c;
        start[c + 1]++;
      }
      for (let c = 0; c < nCells; c++) start[c + 1] += start[c];
      const cursor = lane._cursor && lane._cursor.length >= nCells ? lane._cursor : (lane._cursor = new Int32Array(nCells));
      cursor.set(start.subarray(0, nCells));
      for (let i = 0; i < n; i++) order[cursor[cellOf[i]]++] = i;

      const trapClosed = this.vsClock < this.vsDropTime;
      for (let iter = 0; iter < CONTACT_ITERATIONS; iter++) {
      const applyImpulse = iter === 0;
      for (let i = 0; i < n; i++) {
        const bi = balls[i];
        const c = cellOf[i];
        const cx = c % cols, cy = (c - cx) / cols;
        for (let yy = cy - 1; yy <= cy + 1; yy++) {
          if (yy < 0 || yy >= rows) continue;
          for (let xx = cx - 1; xx <= cx + 1; xx++) {
            if (xx < 0 || xx >= cols) continue;
            const cc = yy * cols + xx;
            for (let k = start[cc]; k < start[cc + 1]; k++) {
              const j = order[k];
              if (j <= i) continue;
              const bj = balls[j];
              let dx = bj.x - bi.x, dy = bj.y - bi.y;
              let d2 = dx * dx + dy * dy;
              const D = bi.r + bj.r;
              if (d2 >= D * D) continue;
              if (d2 < 1e-6) { dx = (i & 1) ? 0.01 : -0.01; dy = 0.01; d2 = dx * dx + dy * dy; }
              const d = Math.sqrt(d2);
              const nx = dx / d, ny = dy / d;
              // Shock propagation: in vertical contacts the upper ball takes most of the correction,
              // so a tall pile is not squashed by the weight of the balls above it.
              const overlap = Math.min(D - d, BALL_R);
              const upperShare = 0.5 + 0.45 * Math.abs(ny);
              const shareI = ny > 0 ? upperShare : 1 - upperShare; // ny > 0: j is below i
              bi.x -= nx * overlap * shareI; bi.y -= ny * overlap * shareI;
              bj.x += nx * overlap * (1 - shareI); bj.y += ny * overlap * (1 - shareI);
              const rvn = (bj.vx - bi.vx) * nx + (bj.vy - bi.vy) * ny;
              if (applyImpulse && rvn < 0) {
                const imp = -(1 + BALL_E) * rvn * 0.5;
                bi.vx -= imp * nx; bi.vy -= imp * ny;
                bj.vx += imp * nx; bj.vy += imp * ny;
              }
            }
          }
        }
      }
      // Re-apply walls and floor so corrections never push balls out of the lane
      for (let i = 0; i < n; i++) {
        const b = balls[i];
        if (b.x < lane.x0 + b.r) b.x = lane.x0 + b.r; else if (b.x > lane.x1 - b.r) b.x = lane.x1 - b.r;
        if (b.y > FLOOR_Y - b.r) b.y = FLOOR_Y - b.r;
        if (trapClosed && b.y > HOPPER_FLOOR - b.r) b.y = HOPPER_FLOOR - b.r;
      }
      }
    },

    _vsTrackLead(dt) {
      if (this.vsClock < this.vsDropTime) return;
      const [left, right] = this.vsLanes;
      const diff = left.balls.length - right.balls.length;
      const lead = diff > 0 ? 1 : (diff < 0 ? -1 : 0);
      if (lead !== 0 && this.lastLead !== 0 && lead !== this.lastLead) {
        this.leadChanges++;
        this.leadHistory.push({ time: this.simTime, leader: lead > 0 ? 'left' : 'right', left: left.balls.length, right: right.balls.length });
        if (lead > 0) this.overtakeTriggered = true;
        if (this.slowmoCooldown <= 0 && !this.finished) {
          this.slowmoRemaining = SLOWMO_SECONDS;
          this.slowmoCooldown = SLOWMO_COOLDOWN;
        }
        this._emitAudio('gate', 6, 0.45, 1.6);
      }
      if (lead !== 0) this.lastLead = lead;
    },

    // The race is decided once no ball can reach another gate and nothing is left to spawn.
    _vsCheckFinish() {
      if (this.finished) return;
      if (this.vsClock < this.vsDropTime + 0.5) return;
      const decided = this.vsLanes.every(l => l.pending.length === 0 && l.balls.every(b => b.y > LAST_GATE_Y + b.r * 2));
      const timeUp = this.simTime >= this.matchDuration - 2.0;
      if (!decided && !timeUp) return;

      const [left, right] = this.vsLanes;
      const L = left.balls.length, R = right.balls.length;
      this.finished = true;
      this.climaxTriggered = true;
      this.finishTime = this.simTime;
      this.finishReason = decided ? 'RACE_DECIDED' : 'TIME_LIMIT_REACHED';
      this.resultRevealAt = this.simTime + 0.35;
      const leftName = `${left.start.toLocaleString()} ${left.start === 1 ? 'ball' : 'balls'}`;
      const rightName = `${right.start.toLocaleString()} balls`;
      this.winner = {
        name: L === R ? 'DRAW' : (L > R ? leftName : rightName),
        side: L === R ? 'draw' : (L > R ? 'left' : 'right'),
        score: Math.max(L, R),
        margin: Math.abs(L - R),
        leftFinal: L,
        rightFinal: R,
        finishTime: this.simTime,
        isComplete: decided
      };
      this._emitAudio('finish', 1.0, 1.0);
    }
  };
});
