// Physical, deterministic arena machines. No Canvas, clocks, or random numbers.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MarbleLabReactiveTiles = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const REVISION = 4;
  const EPS = 1e-8;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const round = (v, digits = 3) => Number(v.toFixed(digits));
  // Units follow the engine: pixels, seconds, simulation mass, mass*px²/s².
  // A motor is explicitly powered; passive springs never use the motor budget.
  const TYPES = Object.freeze({
    spring: Object.freeze({ label: 'SPRING', radius: 23, mass: 7, stiffness: 2200, damping: 105,
      travel: 14, restitution: 0.84, friction: 0.18 }),
    motor: Object.freeze({ label: 'BOOST', radius: 25, mass: 12, stiffness: 3900, damping: 175,
      travel: 10, restitution: 0.80, friction: 0.14, capacity: 65000, recharge: 42000,
      kickSpeed: 180, cooldown: 0.30, minImpact: 55 }),
    press: Object.freeze({ label: 'CLONE', radius: 25, mass: 15, stiffness: 4800, damping: 220,
      travel: 9, restitution: 0.78, friction: 0.18, capacity: 1, recharge: 0.8,
      cooldown: 0.50, minImpact: 45 }),
    brittle: Object.freeze({ label: 'BREAK', radius: 24, mass: 8, stiffness: 2800, damping: 120,
      travel: 8, restitution: 0.70, friction: 0.22, hp: 34, damageScale: 0.00020,
      minImpact: 55 })
  });

  function createTile({ id, type, x, y, lane = 'center', radius, allowedTeam = null }) {
    const spec = TYPES[type];
    if (!spec || typeof id !== 'string' || !id || !Number.isFinite(x) || !Number.isFinite(y)) {
      throw new TypeError('Invalid mechanical tile');
    }
    if (radius !== undefined && (!Number.isFinite(radius) || radius < 12 || radius > 40)) {
      throw new RangeError('Invalid mechanical tile radius');
    }
    return { id, kind: 'peg', tileType: type, label: spec.label, lane, allowedTeam,
      x, y, anchorX: x, anchorY: y, vx: 0, vy: 0,
      radius: radius ?? spec.radius, mass: spec.mass, stiffness: spec.stiffness,
      damping: spec.damping, travel: spec.travel, restitution: spec.restitution, friction: spec.friction,
      capacity: spec.capacity || 0, charge: spec.capacity || 0, recharge: spec.recharge || 0,
      cooldown: 0, pulse: 0, hitCount: 0, activationCount: 0, lastEventTime: -Infinity,
      hp: spec.hp || 0, maxHp: spec.hp || 0, broken: false, brokenAt: null,
      energyDelivered: 0, energyRecharged: 0, damageTaken: 0,
      rotorAngle: 0, latchProgress: 1,
      lastTeamId: null, lastAction: null, lastNormalX: 0, lastNormalY: -1 };
  }

  function isReactive(tile) {
    return tile && Object.prototype.hasOwnProperty.call(TYPES, tile.tileType);
  }

  // Design a machine rather than a generic peg grid. Each placement is a real
  // collision circle. Both lanes of the gravity experiment are translations
  // of one another, including the exact spring parameters.
  function buildLayout(mode, arena, teams) {
    const tiles = [];
    const laneWidth = arena.centerX - arena.leftX;
    const spanY = arena.bottomY - arena.topY;
    function add(type, x, fraction, lane, suffix, allowedTeam = null, radius) {
      tiles.push(createTile({ id: 'machine_' + suffix, type, x,
        y: arena.topY + spanY * fraction, lane, allowedTeam, radius }));
    }
    function lanes(rows, chooseType) {
      for (let side = 0; side < 2; side++) {
        const lane = side === 0 ? 'left' : 'right';
        for (let row = 0; row < rows.length; row++) {
          const { y, offsets } = rows[row];
          offsets.forEach((u, col) => {
            const type = chooseType(side, row, col);
            const x = arena.leftX + side * laneWidth + u * laneWidth;
            add(type, x, y, lane, lane + '_' + row + '_' + col,
              type === 'press' ? teams[side].id : null);
          });
        }
      }
    }
    if (arena.course?.id === 'factory_run') {
      // Compose existing machine types. No special collision solver or hidden
      // stage impulse: the machine factory remains the source of truth.
      const rows = [
        { y: 0.055, offsets: [0.30, 0.70] },
        { y: 0.19, offsets: [0.50] },
        { y: 0.30, offsets: [0.25, 0.75] },
        { y: 0.40, offsets: [0.48] },
        { y: 0.51, offsets: [0.25, 0.75] },
        { y: 0.60, offsets: [0.50] },
        { y: 0.72, offsets: [0.28, 0.72] },
        { y: 0.83, offsets: [0.50] },
        { y: 0.91, offsets: [0.30, 0.70] }
      ];
      lanes(rows, (side, row) => row === 4 || row === 6 ? 'brittle' :
        row % 3 === 1 ? 'spring' : side === 0 ? 'press' : 'motor');
      return tiles;
    }
    if (mode === 'giant_vs_swarm') {
      // The twelve destructible fortress blocks are the machines in this mode;
      // no extra pegs interfere with the giant's clearance.
      return tiles;
    }
    if (arena.splitLanes) {
      const stagger = [
        { y: 0.15, offsets: [0.30, 0.70] },
        { y: 0.29, offsets: [0.50] },
        { y: 0.43, offsets: [0.23, 0.77] },
        { y: 0.58, offsets: [0.50] },
        { y: 0.72, offsets: [0.30, 0.70] }
      ];
      if (mode === 'gravity_vs_chaos') {
        lanes(stagger, () => 'spring');
      } else if (mode === 'multiplication_vs_speed') {
        lanes(stagger, (side, row) => row % 2 === 0 ? (side === 0 ? 'press' : 'motor') : 'spring');
      } else if (mode === 'comeback_machine') {
        lanes(stagger, (side, row) => side === 0 && (row === 0 || row === 2) ? 'press'
          : row === 1 || row === 3 ? 'motor' : row === 2 ? 'brittle' : 'spring');
        for (const tile of tiles) if (tile.tileType === 'press') { tile.locked = true; tile.latchProgress = 0; }
      } else {
        lanes(stagger, (_side, row) => row === 2 ? 'brittle' : 'spring');
      }
    } else if (mode === 'split_vs_shield') {
      // Evolution Chamber: clone presses for Splitter, energy motors & spring bumpers
      // for sustained tactical clashes inside the shrinking ring.
      const ring = [
        ['spring', 0.25, 0.26, 'left', 'ev_s0', null, 24],
        ['spring', 0.75, 0.26, 'right', 'ev_s1', null, 24],
        ['press', 0.30, 0.40, 'left', 'ev_p0', teams[0] ? teams[0].id : null, 25],
        ['motor', 0.70, 0.40, 'right', 'ev_m0', null, 25],
        ['brittle', 0.50, 0.34, 'center', 'ev_b0', null, 24],
        ['spring', 0.20, 0.55, 'left', 'ev_s2', null, 25],
        ['spring', 0.80, 0.55, 'right', 'ev_s3', null, 25],
        ['motor', 0.36, 0.65, 'center', 'ev_m1', null, 24],
        ['press', 0.64, 0.65, 'center', 'ev_p1', teams[0] ? teams[0].id : null, 24]
      ];
      ring.forEach(([type, u, y, lane, id, team, r]) =>
        add(type, arena.leftX + u * (arena.rightX - arena.leftX), y, lane, id, team, r));
    } else if (mode === 'one_life_challenge') {
      // Mechanical Gauntlet: staggered recovery springs, brittle safety ledges,
      // and powered kickers that create 1-HP suspense without instant elimination.
      const gauntlet = [
        ['spring', 0.28, 0.24, 'left', 'ga_s0', null, 25],
        ['spring', 0.72, 0.24, 'right', 'ga_s1', null, 25],
        ['brittle', 0.50, 0.33, 'center', 'ga_b0', null, 25],
        ['motor', 0.24, 0.44, 'left', 'ga_m0', null, 24],
        ['motor', 0.76, 0.44, 'right', 'ga_m1', null, 24],
        ['spring', 0.40, 0.54, 'center', 'ga_s2', null, 25],
        ['spring', 0.60, 0.54, 'center', 'ga_s3', null, 25],
        ['brittle', 0.32, 0.66, 'left', 'ga_b1', null, 24],
        ['brittle', 0.68, 0.66, 'right', 'ga_b2', null, 24]
      ];
      gauntlet.forEach(([type, u, y, lane, id, team, r]) =>
        add(type, arena.leftX + u * (arena.rightX - arena.leftX), y, lane, id, team, r));
    } else if (arena.safeZone.active) {
      // Open central space and physical recovery bumpers near the ring edge.
      // The moving paddles and shrinking boundary remain authoritative.
      const positions = [
        ['spring', 0.22, 0.30], ['spring', 0.78, 0.30],
        ['motor', 0.38, 0.41], ['motor', 0.62, 0.41],
        ['spring', 0.20, 0.55], ['spring', 0.80, 0.55],
        ['brittle', 0.34, 0.66], ['brittle', 0.66, 0.66]
      ];
      positions.forEach(([type, u, y], i) => add(type,
        arena.leftX + u * (arena.rightX - arena.leftX), y, 'center', 'ring_' + i, null, 25));
    } else {
      // Precision Machine (Impossible Gate): upper feeder springs & deflectors
      // prevent instant straight-line drops while feeding marbles cleanly toward the jaws.
      const precision = [
        ['spring', 0.34, 0.13, 'left', 'guide_0', null, 24],
        ['spring', 0.66, 0.13, 'right', 'guide_1', null, 24],
        ['brittle', 0.50, 0.19, 'center', 'guide_b0', null, 24],
        ['spring', 0.24, 0.33, 'left', 'guide_2', null, 24],
        ['spring', 0.76, 0.33, 'right', 'guide_3', null, 24],
        ['motor', 0.30, 0.56, 'left', 'guide_m0', null, 23],
        ['motor', 0.70, 0.56, 'right', 'guide_m1', null, 23]
      ];
      precision.forEach(([type, u, y, lane, id, team, r]) =>
        add(type, arena.leftX + u * (arena.rightX - arena.leftX), y, lane, id, team, r));
    }
    return tiles;
  }

  function stepTile(tile, dt) {
    if (!isReactive(tile) || tile.broken) return;
    if (!(dt > 0) || !Number.isFinite(dt)) throw new RangeError('Invalid tile timestep');
    // Semi-implicit integration of an anchored, damped spring.
    const dx = tile.x - tile.anchorX, dy = tile.y - tile.anchorY;
    tile.vx += (-tile.stiffness * dx - tile.damping * tile.vx) / tile.mass * dt;
    tile.vy += (-tile.stiffness * dy - tile.damping * tile.vy) / tile.mass * dt;
    tile.x += tile.vx * dt;
    tile.y += tile.vy * dt;
    const rx = tile.x - tile.anchorX, ry = tile.y - tile.anchorY;
    const distance = Math.sqrt(rx * rx + ry * ry);
    if (distance > tile.travel) {
      const nx = rx / distance, ny = ry / distance;
      tile.x = tile.anchorX + nx * tile.travel;
      tile.y = tile.anchorY + ny * tile.travel;
      const outward = tile.vx * nx + tile.vy * ny;
      if (outward > 0) { tile.vx -= outward * nx; tile.vy -= outward * ny; }
    }
    const before = tile.charge;
    tile.charge = Math.min(tile.capacity, before + tile.recharge * dt);
    tile.energyRecharged += tile.charge - before;
    tile.cooldown = Math.max(0, tile.cooldown - dt);
    tile.pulse = Math.max(0, tile.pulse - dt * 4);
    if (tile.tileType === 'motor') {
      const chargeRatio = tile.capacity > 0 ? clamp(tile.charge / tile.capacity, 0, 1) : 0;
      tile.rotorAngle = ((tile.rotorAngle || 0) + (1.4 + chargeRatio * 3.8 + tile.pulse * 8.0) * dt) % (Math.PI * 2);
    }
    const targetLatch = tile.locked ? 0 : 1;
    const latchCur = tile.latchProgress != null ? tile.latchProgress : targetLatch;
    if (Math.abs(targetLatch - latchCur) > 1e-4) {
      tile.latchProgress = clamp(latchCur + Math.sign(targetLatch - latchCur) * dt * 3.5, 0, 1);
    }
  }

  function kineticEnergy(ball) {
    return 0.5 * ball.mass * (ball.vx * ball.vx + ball.vy * ball.vy);
  }

  // Contact response between two finite masses. Position correction is applied
  // to the ball only, keeping the mount bounded. Momentum is exchanged by the
  // normal impulse, while the mount dissipates energy over subsequent steps.
  function contact(ball, tile) {
    if (!isReactive(tile) || tile.broken) return null;
    const dx = ball.x - tile.x, dy = ball.y - tile.y;
    const distanceSq = dx * dx + dy * dy;
    const radius = ball.radius + tile.radius;
    if (distanceSq >= radius * radius) return null;
    const distance = Math.sqrt(distanceSq);
    const nx = distance > EPS ? dx / distance : 0;
    const ny = distance > EPS ? dy / distance : -1;
    ball.x = tile.x + nx * radius;
    ball.y = tile.y + ny * radius;
    const vn = (ball.vx - tile.vx) * nx + (ball.vy - tile.vy) * ny;
    if (vn >= 0) return { impact: 0, nx, ny, impulse: 0, energy: 0 };
    const inverse = 1 / ball.mass + 1 / tile.mass;
    const impact = -vn;
    const restitution = clamp(((ball.restitution ?? 0.8) + tile.restitution) / 2, 0, 1);
    const e = impact < 18 ? 0 : restitution * Math.min(1, (impact - 18) / 27);
    const impulse = (1 + e) * impact / inverse;
    ball.vx += impulse * nx / ball.mass;
    ball.vy += impulse * ny / ball.mass;
    tile.vx -= impulse * nx / tile.mass;
    tile.vy -= impulse * ny / tile.mass;

    // Tangential impulse transfers marble spin. Tiles are keyed to the mount
    // rather than free-spinning; the mount absorbs the opposite torque.
    const tx = -ny, ty = nx;
    const inertia = ball.inertia || 0.4 * ball.mass * ball.radius * ball.radius;
    const slip = (ball.vx - tile.vx) * tx + (ball.vy - tile.vy) * ty - (ball.spin || 0) * ball.radius;
    const tangentInverse = inverse + ball.radius * ball.radius / inertia;
    const friction = clamp(((ball.friction ?? 0.16) + tile.friction) / 2, 0, 1);
    const jt = clamp(-slip / tangentInverse, -friction * impulse, friction * impulse);
    ball.vx += jt * tx / ball.mass;
    ball.vy += jt * ty / ball.mass;
    ball.spin = clamp((ball.spin || 0) - ball.radius * jt / inertia, -35, 35);
    tile.vx -= jt * tx / tile.mass;
    tile.vy -= jt * ty / tile.mass;
    tile.hitCount++;
    tile.pulse = Math.max(tile.pulse, clamp(impact / 500, 0.12, 1));
    tile.lastTeamId = ball.teamId;
    tile.lastNormalX = nx; tile.lastNormalY = ny;
    return { impact, nx, ny, impulse, energy: 0.5 * impact * impact / inverse };
  }

  function eventData(ball, tile, hit, extra = {}) {
    return { tileId: tile.id, obstacleId: tile.id, tileType: tile.tileType,
      targetMaterial: 'tile', material: ball.material, mass: ball.mass,
      impactSpeed: round(hit.impact, 1), impulse: round(hit.impulse),
      nx: round(hit.nx, 4), ny: round(hit.ny, 4), ...extra };
  }

  // A powered motor spends exactly the added translational kinetic energy.
  // It never supplies more than its reservoir, never exceeds the normal
  // engine speed cap, and recharges from an explicitly declared power source.
  function driveMotor(ball, tile, hit) {
    const spec = TYPES.motor;
    if (tile.cooldown > 0 || hit.impact < spec.minImpact || tile.charge <= 0) return null;
    const before = kineticEnergy(ball);
    const speed = Math.sqrt(2 * before / ball.mass);
    const cap = 1350 * (ball.speedMultiplier || 1);
    if (speed >= cap - EPS) return null;
    const along = ball.vx * hit.nx + ball.vy * hit.ny;
    const budget = Math.min(tile.charge, Math.max(0, 0.5 * ball.mass * (cap * cap - speed * speed)));
    const dv = Math.min(spec.kickSpeed,
      Math.max(0, -along + Math.sqrt(Math.max(0, along * along + 2 * budget / ball.mass))));
    if (dv < 12) return null;
    const vx = ball.vx + dv * hit.nx, vy = ball.vy + dv * hit.ny;
    const cost = Math.max(0, 0.5 * ball.mass * (vx * vx + vy * vy) - before);
    if (cost <= EPS || cost > tile.charge + EPS) return null;
    ball.vx = vx; ball.vy = vy;
    tile.charge = Math.max(0, tile.charge - cost);
    tile.energyDelivered += cost;
    tile.cooldown = spec.cooldown;
    return { deltaSpeed: round(dv), energy: round(cost), remainingCharge: round(tile.charge) };
  }

  function react(ball, tile, hit, context) {
    if (!hit || hit.impact <= 0) return null;
    const spec = TYPES[tile.tileType];
    const now = context.time;
    const emit = (type, data, intensity) => context.emit(type, {
      teamId: ball.teamId, x: tile.x, y: tile.y, lane: ball.lane,
      intensity, data: eventData(ball, tile, hit, data)
    });
    let action = null;
    if (tile.tileType === 'motor') {
      const effect = driveMotor(ball, tile, hit);
      if (effect) {
        action = 'boost';
        emit('tile_boost', effect, 0.82);
      }
    } else if (tile.tileType === 'press' && !tile.locked && tile.cooldown <= 0 && tile.charge >= 0.999999 &&
      hit.impact >= spec.minImpact && (!tile.allowedTeam || tile.allowedTeam === ball.teamId)) {
      // Consume charge only after a real, collision-free clone exists.
      const child = context.clone(ball, hit);
      if (child) {
        tile.charge = 0; tile.cooldown = spec.cooldown;
        action = 'clone';
        emit('multiplication', { source: 'clone_press', delta: 1, label: '+1',
          childId: child.id, count: context.count(ball.teamId) }, 0.90);
      }
    } else if (tile.tileType === 'brittle' && hit.impact >= spec.minImpact) {
      const damage = Math.min(tile.hp, hit.energy * spec.damageScale);
      tile.hp -= damage;
      tile.damageTaken += damage;
      if (tile.hp <= EPS) {
        tile.hp = 0; tile.broken = true; tile.brokenAt = now;
        tile.breakNormalX = -hit.nx; tile.breakNormalY = -hit.ny;
        action = 'break';
        emit('tile_break', { damage: round(damage), hp: 0, maxHp: tile.maxHp }, 0.95);
      } else if (damage >= 1 && now - tile.lastEventTime >= 0.18) {
        emit('tile_impact', { damage: round(damage), hp: round(tile.hp), maxHp: tile.maxHp }, 0.45);
        tile.lastEventTime = now;
      }
    }
    if (action) {
      tile.activationCount++;
      tile.lastAction = action;
      tile.pulse = 1;
      tile.lastEventTime = now;
    } else if (hit.impact >= 95 && now - tile.lastEventTime >= 0.18) {
      tile.lastAction = 'recoil';
      emit('tile_impact', { displacement: round(Math.sqrt((tile.x - tile.anchorX) ** 2 +
        (tile.y - tile.anchorY) ** 2)) }, clamp(hit.impact / 650, 0.25, 0.65));
      tile.lastEventTime = now;
    }
    return action;
  }

  // Crossing machines are optical/induction zones, NOT solid bars. A sensor
  // counts only a successful mechanical effect, not a failed clone or a graze.
  function initializeGate(gate) {
    if (!['multiply', 'add', 'speed', 'narrowing', 'finish'].includes(gate.kind)) return;
    gate.machine = { count: 0, lastTime: null, lastTeamId: null, lastAction: null, amount: 0 };
  }
  function recordGate(gate, time, ball, action, amount) {
    if (!gate.machine) return;
    gate.machine.count++;
    gate.machine.lastTime = time;
    gate.machine.lastTeamId = ball.teamId;
    gate.machine.lastAction = action;
    gate.machine.amount = amount;
  }

  function snapshotTile(tile) {
    // No references to internal mutable data or non-JSON sentinel values.
    const { lastEventTime, ...copy } = tile;
    return copy;
  }

  return { REVISION, TYPES, createTile, isReactive, buildLayout, stepTile,
    kineticEnergy, contact, driveMotor, react, initializeGate, recordGate, snapshotTile };
});
