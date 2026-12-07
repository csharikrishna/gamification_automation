// Multiplying Ball Race PREMIUM — physical simulation.
//
// Extends the locked v1 SimulationEngine (games/multiplying-ball-race, v1.0.0): race rules, gates,
// multiplication, drama, leader tracking and the result are v1's, unchanged. Only the motion is new:
//
//   v1 (arcade)                          premium (physical)
//   point balls, no rotation             spheres with spin: friction at every contact makes them roll
//   random kicks on every bounce         no random kicks: bounce direction comes from surface normals
//   one bounce factor per surface        materials: restitution + friction (glass, steel, acrylic, wood)
//   gravity 880, 2 substeps              gravity 1500 (weightier), 6 substeps, 2 contact iterations
//   tiles push balls toward the centre   tiles are spring-loaded kicker plates on a real funnel curve
//
// Determinism: like v1, only + − × ÷ and sqrt touch simulation state, so the race planned in Node
// replays bit-for-bit in Chrome. Event list: 'impact' events (material, speed, x) feed premium audio.

(function (root) {
  const Base = (typeof SimulationEngine !== 'undefined' && SimulationEngine) ||
    (typeof require !== 'undefined' ? require('../../multiplying-ball-race/engine/simulation').SimulationEngine : null);
  if (!Base) throw new Error('PremiumSimulation needs the v1 SimulationEngine (games/multiplying-ball-race)');

  // Materials the marbles touch. e = restitution, mu = Coulomb friction, rest = below this approach
  // speed (px/s) a contact is treated as resting (no bounce) so piles settle instead of buzzing.
  const MAT = {
    wall:  { e: 0.62, mu: 0.12, rest: 40 },   // glass side panels
    peg:   { e: 0.58, mu: 0.20, rest: 30 },   // steel pins
    tile:  { e: 0.55, mu: 0.25, rest: 0 },    // acrylic kicker plates (always bounce: see kick)
    floor: { e: 0.28, mu: 0.45, rest: 70 },   // wooden finish tray
    ball:  { e: 0.86, mu: 0.08 }              // glass on glass
  };
  const SPIN_K = 2.5;            // 1 / (2/5): solid sphere, I = 2/5 m r²
  const AIR = 0.03;              // linear air drag per second
  const SPIN_DAMP = 0.35;        // rolling resistance on spin per second
  const KICK = 470;              // px/s minimum launch speed off a gate plate (apex ≈ 74 px at g = 1500)
  const FUNNEL_DIP = 16;         // px: the gate top dips towards its centre (v1: 7, a near-flat shelf)

  const sqrt = Math.sqrt;
  const abs = (x) => (x < 0 ? -x : x);

  class PremiumSimulation extends Base {
    constructor(config = {}) {
      super(config);
      const phys = config.physics || {};
      this.gravity = phys.gravity ?? 1500;
      this.substeps = phys.substeps ?? 6;
      this.contactIterations = phys.contactIterations ?? 2;
      this.premium = true;
      this._impactGate = { left: {}, right: {} };
    }

    addBall(lane, props) {
      super.addBall(lane, props);
      const b = lane.balls[lane.balls.length - 1];
      b.w = 0;                                   // angular velocity (rad/s), + = clockwise on screen
      b.ang = (b.id * 2.399963) % 6.283185;      // starting orientation (golden angle): marbles look different
      b.m = b.radius * b.radius * b.radius;      // mass ∝ volume
      b.px = b.x; b.py = b.y; b.pang = b.ang;    // previous-frame pose, for motion blur
    }

    update(frameDt = 1 / 60) {
      // Remember each ball's pose at the start of the frame (renderer interpolates for motion blur)
      for (const side of ['left', 'right']) {
        for (const b of this.lanes[side].balls) { b.px = b.x; b.py = b.y; b.pang = b.ang; }
      }
      super.update(frameDt);
    }

    // Impact sound events: per lane and material, at most one per 14 ms, loudest wins the slot
    impact(side, mat, speed, x, y) {
      if (speed < 70) return;
      const gate = this._impactGate[side];
      const last = gate[mat];
      if (last && this.simTime - last.t < 0.014) {
        if (speed > last.ev.speed) { last.ev.speed = speed; last.ev.x = x; }
        return;
      }
      const ev = { time: this.videoTime, type: 'impact', lane: side, mat, speed, x, y };
      this.events.push(ev);
      gate[mat] = { t: this.simTime, ev };
    }

    // Static contact: n points from the surface into the ball (unit). Returns the approach speed.
    contact(b, nx, ny, m, kick = 0) {
      const vn = b.vx * nx + b.vy * ny;
      if (vn >= 0) return 0;                                   // already separating
      const approach = -vn;
      let vnOut = approach < m.rest ? 0 : approach * m.e;
      if (vnOut < kick) vnOut = kick;
      const dvn = vnOut + approach;                            // normal velocity change (per unit mass)
      // Friction at the contact point: slip velocity = v·t − ω r
      const tx = -ny, ty = nx;
      const slip = b.vx * tx + b.vy * ty - b.w * b.radius;
      let dvt = -slip / (1 + SPIN_K);
      const cap = m.mu * dvn;
      if (dvt > cap) dvt = cap; else if (dvt < -cap) dvt = -cap;
      b.vx += dvn * nx + dvt * tx;
      b.vy += dvn * ny + dvt * ty;
      b.w -= SPIN_K * dvt / b.radius;
      return approach;
    }

    // Gate plate top surface: y = top + dip·(1 − |u|^1.5), u = (x − centre)/halfWidth
    plateTop(tile, x) {
      const half = tile.width / 2;
      const c = (tile.minX + tile.maxX) / 2;
      let u = (x - c) / half;
      if (u > 1) u = 1; else if (u < -1) u = -1;
      const au = abs(u), su = sqrt(au);
      const top = tile.y - tile.height / 2 + FUNNEL_DIP * (1 - au * su);
      // slope dy/dx = −1.5·dip·√|u|·sign(u) / half
      const slope = -1.5 * FUNNEL_DIP * su * (u < 0 ? -1 : 1) / half;
      return { top, slope, u };
    }

    updatePhysicsSubstep(dt) {
      this.isUpdatingPhysics = true;
      const g = this.gravity;
      const drag = 1 - AIR * dt;
      const spinDrag = 1 - SPIN_DAMP * dt;
      const floorY = this.bottomY - 14;

      for (const side of ['left', 'right']) {
        const lane = this.lanes[side];
        const balls = lane.balls;
        const minX = lane.minX + 16, maxX = lane.maxX - 16;
        const centreX = (lane.minX + lane.maxX) / 2;
        const swarmWeight = Math.max(1, lane.exactScore / Math.max(1, balls.length));

        // 1. Integrate
        for (const b of balls) {
          if (b._dead) continue;
          b.vy += g * dt;
          b.vx *= drag; b.vy *= drag; b.w *= spinDrag;
          b.x += b.vx * dt; b.y += b.vy * dt;
          b.ang += b.w * dt;
        }

        // 2. Contacts (static surfaces, then ball–ball), iterated so stacks resolve cleanly
        for (let it = 0; it < this.contactIterations; it++) {
          const first = it === 0;
          for (const b of balls) {
            if (b._dead) continue;
            const r = b.radius;

            // Glass side walls
            if (b.x - r < minX) {
              b.x = minX + r;
              const s = this.contact(b, 1, 0, MAT.wall);
              if (first) this.impact(side, 'wall', s, b.x, b.y);
            } else if (b.x + r > maxX) {
              b.x = maxX - r;
              const s = this.contact(b, -1, 0, MAT.wall);
              if (first) this.impact(side, 'wall', s, b.x, b.y);
            }

            // Gate plates (intact tiles)
            for (const tile of lane.tiles) {
              if (!tile.intact || b.x + r <= tile.minX || b.x - r >= tile.maxX) continue;
              const bottom = tile.y + tile.height / 2;
              const p = this.plateTop(tile, b.x);
              if (b.y + r < p.top || b.y > bottom) continue;
              // Surface normal from the funnel slope (points up, out of the plate)
              const inv = 1 / sqrt(1 + p.slope * p.slope);
              const nx = p.slope * inv, ny = -inv;
              b.y = p.top - r;
              const s = this.contact(b, nx, ny, MAT.tile, KICK);
              if (s > 0) {
                tile.triggerPulse = 1.0;
                tile.kick = 1.0;
                const near = abs(b.x - centreX) < 56;
                if (!tile.recentImpacts) tile.recentImpacts = [];
                tile.recentImpacts.push({ x: b.x, y: p.top, time: this.simTime, intensity: Math.min(1, s / 600 + 0.3) });
                if (tile.recentImpacts.length > 8) tile.recentImpacts.shift();
                if (!this.winner) {
                  tile.hits++;
                  tile.currentHP = Math.max(0, tile.currentHP - swarmWeight * (near ? 1.4 : 1.1));
                  tile.crackAmount = Math.min(1, Math.max(0, 1 - tile.currentHP / tile.maxHP));
                  tile.glowIntensity = 1.0;
                  if (first) this.impact(side, 'tile', s, b.x, p.top);
                  if (tile.currentHP <= 0 && tile.intact) this.shatterTile(lane, tile);
                } else if (first) this.impact(side, 'tile', s * 0.6, b.x, p.top);
              }
            }

            // Steel pins
            for (const peg of lane.pegs) {
              const dx = b.x - peg.x, dy = b.y - peg.y;
              const min = r + peg.radius;
              const d2 = dx * dx + dy * dy;
              if (d2 >= min * min) continue;
              const d = sqrt(d2) || 0.001;
              const nx = dx / d, ny = dy / d;
              b.x = peg.x + nx * min; b.y = peg.y + ny * min;
              const s = this.contact(b, nx, ny, MAT.peg);
              if (s > 0) {
                peg.glow = Math.min(1, s / 500);
                if (first) this.impact(side, 'peg', s, peg.x, peg.y);
              }
            }

            // Wooden finish tray: a shallow bowl
            let u = (b.x - centreX) / (lane.width * 0.48);
            if (u > 1) u = 1; else if (u < -1) u = -1;
            const trayY = floorY - 8 * (1 - u * u);
            if (b.y + r > trayY) {
              const slope = 16 * u / (lane.width * 0.48);       // d/dx of −8(1 − u²)
              const inv = 1 / sqrt(1 + slope * slope);
              b.y = trayY - r;
              const s = this.contact(b, slope * inv, -inv, MAT.floor);
              if (first) this.impact(side, 'floor', s, b.x, b.y);
              if (!lane.reachedBottom && lane.tiles.every(t => !t.intact)) {
                lane.reachedBottom = true;
                lane.finishedTime = this.videoTime;
              }
            }
          }
          this.resolveElasticBallCollisions(lane, first);
        }

        lane.balls = lane.balls.filter(b => !b._dead);
      }
      this.isUpdatingPhysics = false;
    }

    // Ball–ball: mass-weighted impulses with friction, so touching marbles spin each other
    resolveElasticBallCollisions(lane, withSound = false) {
      const balls = lane.balls;
      const len = balls.length;
      if (len < 2) return;
      const cell = 30;
      const grid = new Map();
      for (let i = 0; i < len; i++) {
        const b = balls[i];
        if (b._dead) continue;
        const key = (Math.floor(b.x / cell) << 16) | (Math.floor(b.y / cell) & 0xFFFF);
        let list = grid.get(key);
        if (!list) grid.set(key, (list = []));
        list.push(b);
      }
      const e = MAT.ball.e, mu = MAT.ball.mu;
      for (let i = 0; i < len; i++) {
        const a = balls[i];
        if (a._dead) continue;
        const cx = Math.floor(a.x / cell), cy = Math.floor(a.y / cell);
        for (let ox = -1; ox <= 1; ox++) {
          for (let oy = -1; oy <= 1; oy++) {
            const list = grid.get(((cx + ox) << 16) | ((cy + oy) & 0xFFFF));
            if (!list) continue;
            for (let k = 0; k < list.length; k++) {
              const c = list[k];
              if (c._dead || a.id >= c.id) continue;
              let dx = c.x - a.x, dy = c.y - a.y;
              let d2 = dx * dx + dy * dy;
              const min = a.radius + c.radius;
              if (d2 >= min * min) continue;
              if (d2 < 1e-6) { dx = (a.id % 2 ? -0.5 : 0.5); dy = 0.5; d2 = 0.5; }
              const d = sqrt(d2);
              const nx = dx / d, ny = dy / d;
              const ia = 1 / a.m, ic = 1 / c.m, isum = ia + ic;
              // Push apart in proportion to inverse mass (heavier marbles move less)
              const corr = (min - d) / isum;
              a.x -= nx * corr * ia; a.y -= ny * corr * ia;
              c.x += nx * corr * ic; c.y += ny * corr * ic;
              const vn = (c.vx - a.vx) * nx + (c.vy - a.vy) * ny;
              if (vn >= 0) continue;
              const jn = -(1 + (-vn < 25 ? 0 : e)) * vn / isum;
              a.vx -= jn * ia * nx; a.vy -= jn * ia * ny;
              c.vx += jn * ic * nx; c.vy += jn * ic * ny;
              // Friction + spin transfer: relative slip at the contact point
              const tx = -ny, ty = nx;
              const slip = (a.vx - c.vx) * tx + (a.vy - c.vy) * ty + a.w * a.radius + c.w * c.radius;
              let jt = -slip / ((1 + SPIN_K) * isum);
              const cap = mu * jn;
              if (jt > cap) jt = cap; else if (jt < -cap) jt = -cap;
              a.vx += jt * ia * tx; a.vy += jt * ia * ty;
              c.vx -= jt * ic * tx; c.vy -= jt * ic * ty;
              a.w += SPIN_K * jt * ia / a.radius;
              c.w += SPIN_K * jt * ic / c.radius;
              if (withSound && -vn > 140) this.impact(lane.side, 'ball', -vn, (a.x + c.x) / 2, (a.y + c.y) / 2);
            }
          }
        }
      }
    }
  }

  PremiumSimulation.MATERIALS = MAT;
  root.PremiumSimulation = PremiumSimulation;
  if (typeof module !== 'undefined' && module.exports) module.exports = { PremiumSimulation };
})(typeof self !== 'undefined' ? self : this);
