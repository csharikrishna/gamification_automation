// Internal component; loaded before its consumer in the browser and required in Node.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory;
  else root.createCollisionSolver = factory;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (dependencies) {
  'use strict';
  if (!dependencies || !dependencies.DetMath || !dependencies.getMaterialProps) {
    throw new Error('collision-solver missing required dependencies');
  }
  const { DetMath, Reactive, getMaterialProps } = dependencies;
  function _stepPhysics(sim, dt) {
      const balls = sim.pool.active;
      const arena = sim.arena;

      // 0. Advance rotating obstacles per substep to prevent high-speed blade tunneling
      for (let o = 0; o < sim.obstacles.length; o++) {
        const obs = sim.obstacles[o];
        if (Reactive?.isReactive(obs)) Reactive.stepTile(obs, dt);
        else if (obs.kind === 'rotator') {
          obs.angle += obs.angularVelocity * dt;
          if (obs.pulse > 0) obs.pulse = Math.max(0, obs.pulse - dt * 4);
        }
      }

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
        const usesChaos = (sim.gravityMode === 'chaos' || sim.gravityMode === 'alternating') &&
          (sim.mode !== 'gravity_vs_chaos' || b.abilities.includes('chaos_gravity'));
        const gx = usesChaos ? sim.chaosGravityX : sim.gravityX;
        const gy = usesChaos ? sim.chaosGravityY : sim.gravityY;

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
        // A bounded travel distance also protects against impulses and
        // custom configurations that exceed the adaptive substep budget.
        const maxSpd = Math.min(1350 * b.speedMultiplier, (2 * b.radius) / dt);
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
          sim._resolveStaticSurfaceBounce(b, 1, 0, 0, 0, 0.82, 0.16);
        } else if (b.x > maxX) {
          b.x = maxX;
          sim._resolveStaticSurfaceBounce(b, -1, 0, 0, 0, 0.82, 0.16);
        }

        if (b.y < arena.topY + b.radius) {
          b.y = arena.topY + b.radius;
          sim._resolveStaticSurfaceBounce(b, 0, 1, 0, 0, 0.78, 0.16);
        }

        // Bottom wrap / finish / bounce
        if (b.y > arena.bottomY - b.radius) {
          if (sim.winCondition === 'last_standing') {
            b.y = arena.bottomY - b.radius;
            sim._resolveStaticSurfaceBounce(b, 0, -1, 0, 0, 0.85, 0.18);
          } else {
            // Recycle to top for continuous race modes unless already finished
            b.y = arena.topY + b.radius + 10;
            b.prevY = b.y;
            if (sim.arenaRevision === 4 && sim.mode === 'impossible_gate' && !b.finished) {
              b.gatesPassed = 0; b._lastGateId = null;
            }
            if (sim.winCondition === 'most_laps') {
              b.finished = false;
              b._lastGateId = null;
            }
            b.vy = 180 * b.speedMultiplier;
            b.vx += sim.rng.range(-80, 80);
          }
        }
      }

      // 2. Spatial Hash Grid broadphase & ball-to-ball collisions
      sim.grid.clear();
      for (let i = 0; i < balls.length; i++) {
        if (balls[i].active && !balls[i].eliminated) {
          sim.grid.insert(balls[i]);
        }
      }

      for (let i = 0; i < balls.length; i++) {
        const a = balls[i];
        if (!a.active || a.eliminated) continue;
        const neighbors = sim.grid.query(a.x, a.y, a.radius + sim.maxBallRadius + 6, sim._queryBuf);
        for (let j = 0; j < neighbors.length; j++) {
          const b = neighbors[j];
          if (b.id <= a.id || !b.active || b.eliminated) continue;
          sim._resolveBallCollision(a, b);
        }
      }

      // 3. Obstacles (pegs, rotators, barriers)
      for (let i = 0; i < balls.length; i++) {
        const b = balls[i];
        if (!b.active || b.eliminated) continue;
        for (let o = 0; o < sim.obstacles.length; o++) {
          const obs = sim.obstacles[o];
          if (obs.kind === 'peg' && !obs.broken) {
            if (Reactive?.isReactive(obs)) sim._resolveMachineCollision(b, obs);
            else sim._resolvePegCollision(b, obs);
          } else if (obs.kind === 'rotator') {
            sim._resolveRotatorCollision(b, obs);
          } else if (obs.kind === 'barrier' && !obs.broken) {
            sim._resolveBarrierCollision(b, obs);
          }
        }
      }

      // 4. Gates. Shared narrowing gates need chronological arbitration;
      // preserve the original per-ball order for ordinary independent gates.
      if (sim.gates.some(g => g.kind === 'narrowing')) {
        for (const gate of sim.gates) {
          if (gate.kind === 'narrowing') sim._checkNarrowingGate(gate, balls);
          else for (const b of balls) {
            if (b.active && !b.eliminated) sim._checkGate(b, gate);
          }
        }
      } else {
        for (let i = 0; i < balls.length; i++) {
          const b = balls[i];
          if (!b.active || b.eliminated) continue;
          for (const gate of sim.gates) sim._checkGate(b, gate);
        }
      }

      // 5. Hazards & Safe Zone
      for (let i = 0; i < balls.length; i++) {
        const b = balls[i];
        if (!b.active || b.eliminated) continue;
        sim._checkHazards(b);
      }

      // 6. Lightweight position-only relaxation for ball-ball overlaps introduced by obstacle pushes
      sim.grid.clear();
      for (let i = 0; i < balls.length; i++) {
        if (balls[i].active && !balls[i].eliminated) {
          sim.grid.insert(balls[i]);
        }
      }
      for (let i = 0; i < balls.length; i++) {
        const a = balls[i];
        if (!a.active || a.eliminated) continue;
        const neighbors = sim.grid.query(a.x, a.y, a.radius + sim.maxBallRadius + 4, sim._queryBuf);
        for (let j = 0; j < neighbors.length; j++) {
          const b = neighbors[j];
          if (b.id <= a.id || !b.active || b.eliminated) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const minDist = a.radius + b.radius;
          const dSq = dx * dx + dy * dy;
          if (dSq < minDist * minDist) {
            let nx, ny, d;
            if (dSq < 1e-8) {
              nx = 1; ny = 0; d = 0;
            } else {
              d = Math.sqrt(dSq);
              nx = dx / d; ny = dy / d;
            }
            const overlap = minDist - d;
            if (overlap > 0.05) {
              const totalMass = a.mass + b.mass;
              const ratioA = b.mass / totalMass;
              const ratioB = a.mass / totalMass;
              const corr = (overlap - 0.02) * 0.65;
              a.x -= nx * corr * ratioA;
              a.y -= ny * corr * ratioA;
              b.x += nx * corr * ratioB;
              b.y += ny * corr * ratioB;
              sim._clampBallToArena(a);
              sim._clampBallToArena(b);
            }
          }
        }
      }

      // Clean up eliminated balls from active pool
      for (let i = balls.length - 1; i >= 0; i--) {
        if (balls[i].eliminated) {
          sim.pool.release(balls[i]);
        }
      }
    }

  function _clampBallToArena(sim, b) {
      const arena = sim.arena;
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

  function _resolveStaticSurfaceBounce(sim, b, nx, ny, obsVx, obsVy, obsRestitution, obsFriction = 0.18) {
      const rvx = b.vx - obsVx;
      const rvy = b.vy - obsVy;
      const vn = rvx * nx + rvy * ny;
      if (vn >= 0) return 0;

      const impactSpeed = DetMath.abs(vn);
      const baseE = 0.5 * (b.restitution + (obsRestitution != null ? obsRestitution : 0.85));
      const e = impactSpeed < 18 ? 0 : (impactSpeed < 45 ? baseE * ((impactSpeed - 18) / 27) : baseE);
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

  function _resolveBallCollision(sim, a, b) {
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
      sim._clampBallToArena(a);
      sim._clampBallToArena(b);

      const rvx = b.vx - a.vx;
      const rvy = b.vy - a.vy;
      const velAlongNormal = rvx * nx + rvy * ny;
      if (velAlongNormal > 0) return;

      const impactSpeed = DetMath.abs(velAlongNormal);
      const baseE = 0.5 * (a.restitution + b.restitution);
      const restitution = impactSpeed < 18 ? 0 : (impactSpeed < 45 ? baseE * ((impactSpeed - 18) / 27) : baseE);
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

      if (impactSpeed > 260 && sim.frameIndex - sim.lastBounceEventFrame >= 3) {
        sim.lastBounceEventFrame = sim.frameIndex;
        const primary = a.mass >= b.mass ? a : b;
        sim.emitEvent('bounce', {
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
        sim._handleAbilityCollision(a, b, impactSpeed);
        sim._handleAbilityCollision(b, a, impactSpeed);
      }
    }

  function _handleAbilityCollision(sim, attacker, defender, impactSpeed) {
      const teamD = sim._teamMap.get(defender.teamId);
      const teamA = sim._teamMap.get(attacker.teamId);

      // Split on hit (attacker ability: still triggers on shielded impacts, with spawn grace)
      if (attacker.abilities.includes('split_on_hit') && attacker.multiplyCooldown <= 0 && (sim.simTime - attacker.spawnTime) > 0.4) {
        if (attacker.radius >= 11) {
          const offset = attacker.radius * 1.15;
          const child = sim._spawnBallFromTeam(teamA, attacker.x + offset, attacker.y - 8, DetMath.max(10, attacker.radius * 0.85), 1.0);
          if (child) {
            attacker.multiplyCooldown = (sim.arenaRevision === 4 && sim.mode === 'split_vs_shield') ? 0.7 : 1.4;
            child.vx = -attacker.vx * 0.85;
            child.vy = attacker.vy;
            child.spin = -attacker.spin * 0.8;
            if (teamA) teamA.multiplications++;
            sim.emitEvent('multiplication', {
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

      // Shield absorption protects defender from HP/one-life elimination
      if (defender.shield > 0) {
        defender.shield--;
        defender.shieldCooldown = 2.6;
        if (teamD) teamD.shieldBlocks++;
        sim.emitEvent('shield_block', {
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

      // Unshielded heavy collision HP damage in split_vs_shield
      if (sim.mode === 'split_vs_shield' && defender.shield <= 0 && impactSpeed > 260 && (sim.simTime - defender.spawnTime) > 0.6) {
        defender.hp = Math.max(0, defender.hp - 1);
        if (defender.hp <= 0) {
          sim._eliminateBall(defender, 'collision');
          return;
        }
      }

      // One-life elimination on heavy collision (with spawn grace & asymmetric momentum check)
      if (defender.abilities.includes('one_life') && (sim.simTime - defender.spawnTime) > 1.2 && impactSpeed > 380) {
        if (attacker.abilities.includes('one_life')) {
          const keDef = defender.mass * (defender.vx * defender.vx + defender.vy * defender.vy);
          const keAtk = attacker.mass * (attacker.vx * attacker.vx + attacker.vy * attacker.vy);
          if (keDef <= keAtk * 1.15) {
            sim._eliminateBall(defender, 'collision');
          }
        } else {
          sim._eliminateBall(defender, 'collision');
        }
      }
    }

  function _resolveMachineCollision(sim, b, tile) {
      if (!Reactive) return;
      const hit = Reactive.contact(b, tile);
      if (!hit) return;
      sim._clampBallToArena(b);
      if (!hit.impact) return;
      b.hitCount++;
      Reactive.react(b, tile, hit, {
        time: sim.simTime,
        emit: (type, options) => sim.emitEvent(type, options),
        count: teamId => sim._teamMap.get(teamId)?.activeCount || 0,
        clone: (ball, contact) => {
          if ((!ball.abilities.includes('multiply_on_hit') && !ball.abilities.includes('split_on_hit')) || ball.multiplyCooldown > 0) return null;
          if (sim.mode === 'comeback_machine' && !sim._teamMap.get(ball.teamId)?.comebackTriggered) return null;
          const team = sim._teamMap.get(ball.teamId);
          const child = sim._spawnBallFromTeam(team,
            ball.x + contact.nx * (ball.radius * 2 + 4),
            ball.y + contact.ny * (ball.radius * 2 + 4), ball.radius, 1);
          if (!child) return null;
          ball.multiplyCooldown = 0.65;
          child.vx = ball.vx * 0.8; child.vy = ball.vy * 0.8;
          if (team) team.multiplications++;
          return child;
        }
      });
    }

  function _resolvePegCollision(sim, b, peg) {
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
      sim._clampBallToArena(b);

      const impact = sim._resolveStaticSurfaceBounce(b, nx, ny, 0, 0, peg.restitution, 0.16);
      if (impact > 0) {
        b.hitCount++;

        if (impact > 180 && sim.frameIndex - sim.lastBounceEventFrame >= 3) {
          sim.lastBounceEventFrame = sim.frameIndex;
          sim.emitEvent('bounce', {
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
          const team = sim._teamMap.get(b.teamId);
          const child = sim._spawnBallFromTeam(team, b.x + nx * (b.radius + 6), b.y + ny * (b.radius + 6), b.radius, 1.0);
          if (child) {
            b.multiplyCooldown = 1.6;
            child.vx = -b.vx * 0.9;
            child.vy = b.vy * 0.95;
            child.spin = -b.spin * 0.85;
            if (team) team.multiplications++;
            sim.emitEvent('multiplication', {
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

  function _resolveRotatorCollision(sim, b, rot) {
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
        const perpDot = b.vx * (-sinA) + b.vy * cosA;
        if (perpDot <= 0) {
          nx = -sinA;
          ny = cosA;
        } else {
          nx = sinA;
          ny = -cosA;
        }
      } else {
        const d = Math.sqrt(dSq);
        nx = dx / d;
        ny = dy / d;
      }
      b.x = closestWorldX + nx * minDist;
      b.y = closestWorldY + ny * minDist;
      sim._clampBallToArena(b);
      rot.hitCount = (rot.hitCount || 0) + 1;
      rot.pulse = 1;

      // Tangential velocity of rotating bar at the exact surface contact point
      const halfThick = rot.thickness * 0.5;
      const contactRelX = closestWorldX + nx * halfThick - rot.x;
      const contactRelY = closestWorldY + ny * halfThick - rot.y;
      const barVx = -rot.angularVelocity * contactRelY;
      const barVy = rot.angularVelocity * contactRelX;
      const impact = sim._resolveStaticSurfaceBounce(b, nx, ny, barVx, barVy, rot.restitution, 0.22);
      if (impact > 0 && sim.frameIndex - sim.lastBounceEventFrame >= 3) {
        sim.lastBounceEventFrame = sim.frameIndex;
        sim.emitEvent('bounce', {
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

  function _resolveAABBOverlap(sim, b, minX, maxX, minY, maxY) {
      if (minX > maxX || minY > maxY) return null;
      // A fast marble can end beyond the mid-plane of a thin wall.
      // Resolve a swept face entry on the approach side, not the nearest
      // (exit) face. Ordinary overlap handling remains unchanged.
      const dxTravel = b.x - b.prevX, dyTravel = b.y - b.prevY;
      const midX = (minX + maxX) * .5, midY = (minY + maxY) * .5;
      let hitT = Infinity, hitNX = 0, hitNY = 0;
      if (b.prevY <= minY-b.radius && b.y >= midY && dyTravel > 0 && b.vy > 0) {
        const t = (minY-b.radius-b.prevY)/dyTravel, cross = b.prevX+dxTravel*t;
        if (cross >= minX && cross <= maxX) { hitT=t; hitNY=-1; }
      } else if (b.prevY >= maxY+b.radius && b.y <= midY && dyTravel < 0 && b.vy < 0) {
        const t = (maxY+b.radius-b.prevY)/dyTravel, cross = b.prevX+dxTravel*t;
        if (cross >= minX && cross <= maxX) { hitT=t; hitNY=1; }
      }
      if (b.prevX <= minX-b.radius && b.x >= midX && dxTravel > 0 && b.vx > 0) {
        const t = (minX-b.radius-b.prevX)/dxTravel, cross = b.prevY+dyTravel*t;
        if (t < hitT && cross >= minY && cross <= maxY) { hitT=t; hitNX=-1; hitNY=0; }
      } else if (b.prevX >= maxX+b.radius && b.x <= midX && dxTravel < 0 && b.vx < 0) {
        const t = (maxX+b.radius-b.prevX)/dxTravel, cross = b.prevY+dyTravel*t;
        if (t < hitT && cross >= minY && cross <= maxY) { hitT=t; hitNX=1; hitNY=0; }
      }
      if (hitT <= 1) {
        b.x = b.prevX+dxTravel*hitT;
        b.y = b.prevY+dyTravel*hitT;
        sim._clampBallToArena(b);
        return { nx: hitNX, ny: hitNY };
      }
      const closestX = DetMath.clamp(b.x, minX, maxX);
      const closestY = DetMath.clamp(b.y, minY, maxY);
      const dx = b.x - closestX;
      const dy = b.y - closestY;
      const dSq = dx * dx + dy * dy;
      if (dSq >= b.radius * b.radius) return null;

      let nx, ny;
      if (dSq < 1e-8) {
        // Ball center is inside the AABB: push out along the minimum-penetration face
        const penLeft = b.x - minX;
        const penRight = maxX - b.x;
        const penTop = b.y - minY;
        const penBottom = maxY - b.y;
        const minPen = Math.min(penLeft, penRight, penTop, penBottom);
        if (minPen === penLeft) {
          nx = -1; ny = 0;
          b.x = minX - b.radius;
        } else if (minPen === penRight) {
          nx = 1; ny = 0;
          b.x = maxX + b.radius;
        } else if (minPen === penTop) {
          nx = 0; ny = -1;
          b.y = minY - b.radius;
        } else {
          nx = 0; ny = 1;
          b.y = maxY + b.radius;
        }
      } else {
        const d = Math.sqrt(dSq);
        nx = dx / d;
        ny = dy / d;
        b.x = closestX + nx * b.radius;
        b.y = closestY + ny * b.radius;
      }
      sim._clampBallToArena(b);
      return { nx, ny };
    }

  function _resolveBarrierCollision(sim, b, bar) {
      const halfW = bar.width * 0.5;
      const halfH = bar.height * 0.5;
      const hit = sim._resolveAABBOverlap(b, bar.x - halfW, bar.x + halfW, bar.y - halfH, bar.y + halfH);
      if (!hit) return;
      const { nx, ny } = hit;

      const vn = b.vx * nx + b.vy * ny;
      if (vn < 0) {
        const impactSpeed = DetMath.abs(vn);
        // Resting contacts (< 18 px/s) should not deal phantom per-substep damage
        if (impactSpeed >= 18) {
          const crusherMult = (b.abilities.includes('barrier_crusher') || b.abilities.includes('barrier_crush')) ? 2.2 : 1.0;
          const rawDamage = (b.mass * impactSpeed * crusherMult) / 320;
          const damageScoring = sim.winCondition === 'barrier_damage' || sim.winCondition === 'score_threshold';
          const dmg = damageScoring ? DetMath.max(0.25, Math.round(rawDamage * 10) / 10) : DetMath.max(0.5, rawDamage);
          const previousHp = bar.hp;
          bar.hp = Math.max(0, bar.hp - dmg);
          if (damageScoring) {
            const team = sim._teamMap.get(b.teamId);
            const credited = previousHp - bar.hp;
            if (team) {
              team.score += sim.winCondition === 'barrier_damage' ? credited : credited * 0.5;
            }
            if (credited >= 2 || Math.floor(previousHp / 10) !== Math.floor(bar.hp / 10)) {
              sim.emitEvent('barrier_hit', {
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
        }
        if (bar.hp <= 0) {
          bar.hp = 0;
          bar.broken = true;
          if (sim.arenaRevision === 4) {
            bar.brokenAt = sim.simTime; bar.breakNormalX = -nx; bar.breakNormalY = -ny;
          }
          const team = sim._teamMap.get(b.teamId);
          if (team && sim.winCondition !== 'barrier_damage') team.score += 15;
          const damp = (b.abilities.includes('barrier_crusher') || b.abilities.includes('barrier_crush')) ? 0.86 : 0.72;
          b.vx *= damp;
          b.vy *= damp;
          sim.emitEvent('barrier_break', {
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
          sim._resolveStaticSurfaceBounce(b, nx, ny, 0, 0, bar.restitution, 0.22);
        }
      }
    }

  function _resolveAABBWall(sim, b, minX, maxX, minY, maxY, restitution = 0.82, friction = 0.18) {
      const hit = sim._resolveAABBOverlap(b, minX, maxX, minY, maxY);
      if (!hit) return false;
      sim._resolveStaticSurfaceBounce(b, hit.nx, hit.ny, 0, 0, restitution, friction);
      return true;
    }


  return { _stepPhysics, _clampBallToArena, _resolveStaticSurfaceBounce, _resolveBallCollision, _handleAbilityCollision, _resolveMachineCollision, _resolvePegCollision, _resolveRotatorCollision, _resolveAABBOverlap, _resolveBarrierCollision, _resolveAABBWall };
});
