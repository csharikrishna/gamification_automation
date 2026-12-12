// Internal component; loaded before its consumer in the browser and required in Node.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory;
  else root.createObstacleArt = factory;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (dependencies) {
  'use strict';
  const { clamp, hexToRgba, drawRoundedRect, hashStr, MachineArt } = dependencies;
  function _drawHazards(renderer, ctx, simState, tok, simTime) {
      const hazards = Array.isArray(simState.hazards) ? simState.hazards : [];
      if (hazards.length === 0) return;

      ctx.save();
      for (let i = 0; i < hazards.length; i++) {
        const hz = hazards[i];
        if (!hz || hz.active === false) continue;

        const accent = hz.color || tok.hazardStroke;
        if (typeof hz.radius === 'number') {
          const r = hz.radius;
          // Contact shadow
          ctx.fillStyle = tok.obstacleShadow;
          ctx.beginPath();
          ctx.arc(hz.x + 5, hz.y + 7, r, 0, Math.PI * 2);
          ctx.fill();

          // Metallic sweeper core
          ctx.fillStyle = tok.hazardMetal;
          ctx.beginPath();
          ctx.arc(hz.x, hz.y, r, 0, Math.PI * 2);
          ctx.fill();

          // Hazard danger ring
          ctx.fillStyle = hexToRgba(accent, 0.28);
          ctx.beginPath();
          ctx.arc(hz.x, hz.y, r * 0.78, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = accent;
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.arc(hz.x, hz.y, r - 1.5, 0, Math.PI * 2);
          ctx.stroke();

          // Rotating indicator spokes
          const spin = (simTime || 0) * 3.2;
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
          ctx.lineWidth = 2;
          for (let k = 0; k < 4; k++) {
            const a = spin + k * (Math.PI * 0.5);
            ctx.beginPath();
            ctx.moveTo(hz.x + Math.cos(a) * r * 0.25, hz.y + Math.sin(a) * r * 0.25);
            ctx.lineTo(hz.x + Math.cos(a) * r * 0.72, hz.y + Math.sin(a) * r * 0.72);
            ctx.stroke();
          }

          // Center hub
          ctx.fillStyle = accent;
          ctx.beginPath();
          ctx.arc(hz.x, hz.y, Math.max(4, r * 0.22), 0, Math.PI * 2);
          ctx.fill();
        } else {
          const hw = hz.w || hz.width || 80;
          const hh = hz.h || hz.height || 24;
          const x0 = hz.x - hw * 0.5;
          const y0 = hz.y - hh * 0.5;

          ctx.fillStyle = tok.obstacleShadow;
          drawRoundedRect(ctx, x0 + 3, y0 + 4, hw, hh, 6);
          ctx.fill();

          drawRoundedRect(ctx, x0, y0, hw, hh, 6);
          ctx.fillStyle = hz.color ? hexToRgba(hz.color, 0.25) : tok.hazardFill;
          ctx.fill();
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = accent;
          ctx.stroke();

          // Spike teeth & riveted mounting rail along vertical spike walls
          if (hh > hw * 2) {
            const isLeft = hz.lane === 'left' || hz.x < 540;
            const toothStep = 36;

            // Metallic mounting rail inside the spike_wall hitbox
            ctx.fillStyle = tok.hazardMetal;
            ctx.fillRect(x0 + 3, y0 + 6, Math.max(4, hw - 6), Math.max(8, hh - 12));

            ctx.fillStyle = accent;
            ctx.beginPath();
            for (let ty = y0 + 12; ty < y0 + hh - 12; ty += toothStep) {
              if (isLeft) {
                ctx.moveTo(x0 + hw, ty - 8);
                ctx.lineTo(x0 + hw + 10, ty);
                ctx.lineTo(x0 + hw, ty + 8);
              } else {
                ctx.moveTo(x0, ty - 8);
                ctx.lineTo(x0 - 10, ty);
                ctx.lineTo(x0, ty + 8);
              }
            }
            ctx.fill();

            // Rivets along mounting rail
            ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
            for (let ry = y0 + 24; ry < y0 + hh - 16; ry += 54) {
              ctx.beginPath();
              ctx.arc(hz.x, ry, 2.2, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
      }
      ctx.restore();
    }

  function _drawGates(renderer, ctx, simState, tok) {
      const gates = [];
      if (Array.isArray(simState.gates)) {
        for (let i = 0; i < simState.gates.length; i++) gates.push(simState.gates[i]);
      }
      if (Array.isArray(simState.tiles)) {
        for (let i = 0; i < simState.tiles.length; i++) gates.push(simState.tiles[i]);
      }
      if (simState.lanes && typeof simState.lanes === 'object') {
        const keys = Object.keys(simState.lanes);
        for (let i = 0; i < keys.length; i++) {
          const lane = simState.lanes[keys[i]];
          if (lane && Array.isArray(lane.tiles)) {
            for (let j = 0; j < lane.tiles.length; j++) gates.push(lane.tiles[j]);
          }
          if (lane && Array.isArray(lane.gates)) {
            for (let j = 0; j < lane.gates.length; j++) gates.push(lane.gates[j]);
          }
        }
      }
      if (gates.length === 0) return;

      const arena = simState.arena || {};
      const arenaLeft = typeof arena.leftX === 'number' ? arena.leftX : 60;
      const arenaRight = typeof arena.rightX === 'number' ? arena.rightX : 1020;

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (let i = 0; i < gates.length; i++) {
        const g = gates[i];
        if (!g || g.broken || g.destroyed) continue;

        const gw = g.w || g.width || 120;
        const gh = Math.max(26, g.h || g.height || 34);
        const gx = typeof g.x === 'number' ? g.x : 540;
        const gy = typeof g.y === 'number' ? g.y : 600;
        const flash = g.id ? (renderer._impactFlashes.get(g.id) || 0) : 0;

        if (g.kind === 'finish') {
          renderer._drawFinishStrip(ctx, gx, gy, gw - 16, Math.max(18, gh * 0.75), tok);
          continue;
        }

        if (g.kind === 'narrowing') {
          if (simState.arenaRevision === 4 && MachineArt?.drawJaw?.(ctx, g, arenaLeft, arenaRight, flash, tok)) {
            continue;
          }
          // Physical collision is the two walls outside [gx - gw/2, gx + gw/2]
          const openLeft = gx - gw * 0.5;
          const openRight = gx + gw * 0.5;
          const leftWallW = Math.max(0, openLeft - arenaLeft);
          const rightWallW = Math.max(0, arenaRight - openRight);
          const jawH = Math.max(24, gh);

          // Left & right mechanical jaws
          const jaws = [
            { x: arenaLeft, w: leftWallW },
            { x: openRight, w: rightWallW }
          ];
          for (let j = 0; j < jaws.length; j++) {
            const jaw = jaws[j];
            if (jaw.w <= 4) continue;
            ctx.fillStyle = tok.obstacleShadow;
            drawRoundedRect(ctx, jaw.x + 2, gy - jawH * 0.5 + 4, jaw.w, jawH, 6);
            ctx.fill();

            drawRoundedRect(ctx, jaw.x, gy - jawH * 0.5, jaw.w, jawH, 6);
            ctx.fillStyle = tok.jawFill;
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = tok.obstacleStroke;
            ctx.stroke();

            // Top bevel highlight
            ctx.fillStyle = tok.obstacleBevel;
            ctx.fillRect(jaw.x + 4, gy - jawH * 0.5 + 2, Math.max(0, jaw.w - 8), 3);
          }

          // Opening threshold indicator + gap readout
          const gapColor = flash > 0 ? '#facc15' : '#38bdf8';
          ctx.strokeStyle = hexToRgba(gapColor, 0.55 + flash * 0.4);
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(openLeft, gy);
          ctx.lineTo(openRight, gy);
          ctx.stroke();

          // Jaw bumper endcaps
          ctx.fillStyle = gapColor;
          ctx.fillRect(openLeft - 4, gy - jawH * 0.5 - 2, 6, jawH + 4);
          ctx.fillRect(openRight - 2, gy - jawH * 0.5 - 2, 6, jawH + 4);
          continue;
        }

        if (simState.arenaRevision === 4 && MachineArt?.drawSensor(ctx, g, simState.simTime, !tok.isDark)) {
          renderer._diagnostics.sensorDraws++;
          continue;
        }
        // Standard / Multiplier / Speed / Add Gate or Tile
        const borderColor = g.color || (g.kind === 'multiply' ? '#c084fc' : (g.kind === 'speed' ? '#4ade80' : '#38bdf8'));
        const drawH = Math.max(36, gh);
        const x0 = gx - gw * 0.5;
        const y0 = gy - drawH * 0.5;

        // Shadow
        ctx.fillStyle = tok.obstacleShadow;
        drawRoundedRect(ctx, x0 + 3, y0 + 5, gw, drawH, 10);
        ctx.fill();

        // Translucent gate body
        drawRoundedRect(ctx, x0, y0, gw, drawH, 10);
        ctx.fillStyle = tok.gateBg;
        ctx.fill();

        // Tinted energy fill
        ctx.fillStyle = hexToRgba(borderColor, 0.16 + flash * 0.24);
        ctx.fill();

        ctx.lineWidth = 2.5 + flash * 1.5;
        ctx.strokeStyle = borderColor;
        ctx.stroke();

        // Top bevel highlight
        ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.fillRect(x0 + 10, y0 + 2, Math.max(0, gw - 20), 2);

        // Mode-specific gate internals (100% aligned to [x0, x0 + gw] aperture)
        if (g.kind === 'multiply') {
          // Cloning chamber: dual mitosis rings flanking center badge
          ctx.strokeStyle = hexToRgba(borderColor, 0.55);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(x0 + 28, gy, 9, 0, Math.PI * 2);
          ctx.arc(x0 + gw - 28, gy, 9, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = hexToRgba(borderColor, 0.65);
          ctx.beginPath();
          ctx.arc(x0 + 24, gy, 3.2, 0, Math.PI * 2);
          ctx.arc(x0 + 32, gy, 3.2, 0, Math.PI * 2);
          ctx.arc(x0 + gw - 32, gy, 3.2, 0, Math.PI * 2);
          ctx.arc(x0 + gw - 24, gy, 3.2, 0, Math.PI * 2);
          ctx.fill();
        } else if (g.kind === 'speed') {
          // Turbo speed gate: downward accelerator chevrons flanking TURBO label
          ctx.strokeStyle = hexToRgba(borderColor, 0.72);
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          for (const cx of [x0 + 26, x0 + gw - 26]) {
            ctx.moveTo(cx - 8, gy - 7);
            ctx.lineTo(cx, gy);
            ctx.lineTo(cx + 8, gy - 7);
            ctx.moveTo(cx - 8, gy + 1);
            ctx.lineTo(cx, gy + 8);
            ctx.lineTo(cx + 8, gy + 1);
          }
          ctx.stroke();
        }

        // Side mechanical pylons
        ctx.fillStyle = borderColor;
        drawRoundedRect(ctx, x0 - 4, y0 - 2, 8, drawH + 4, 4);
        ctx.fill();
        drawRoundedRect(ctx, x0 + gw - 4, y0 - 2, 8, drawH + 4, 4);
        ctx.fill();

        const label = g.label || (g.op ? `${g.op}${g.value ?? ''}` : (typeof g.hp === 'number' ? `HP ${Math.ceil(g.hp)}` : 'GATE'));
        const maxLabelW = Math.max(20, gw - 64);
        if (gw >= 110) {
          const pillW = Math.min(maxLabelW + 18, gw - 44);
          ctx.fillStyle = 'rgba(2, 6, 23, 0.72)';
          drawRoundedRect(ctx, gx - pillW * 0.5, gy - 16, pillW, 32, 10);
          ctx.fill();
        }
        ctx.fillStyle = tok.gateText;
        ctx.font = '800 28px "Inter", "Segoe UI", Arial, sans-serif';
        ctx.fillText(String(label), gx, gy + 1, maxLabelW);
      }

      ctx.restore();
    }

  function _drawObstaclesAndPegs(renderer, ctx, simState, tok) {
      const pegs = Array.isArray(simState.pegs) ? simState.pegs : [];
      const obstacles = Array.isArray(simState.obstacles) ? simState.obstacles : [];
      if (pegs.length === 0 && obstacles.length === 0) return;

      ctx.save();
      for (let i = 0; i < obstacles.length; i++) {
        const ob = obstacles[i];
        if (!ob) continue;
        if (simState.arenaRevision === 4 && ob.tileType && MachineArt?.drawMachine(ctx, ob)) {
          renderer._diagnostics.machineDraws++;
          if (ob.pulse > 0.05) renderer._diagnostics.machineReactionDraws++;
          continue;
        }
        if (ob.broken) continue;
        const flash = ob.id ? (renderer._impactFlashes.get(ob.id) || 0) : 0;

        if (ob.kind === 'rotator') {
          if (simState.arenaRevision === 4 && MachineArt?.drawGearRotator?.(ctx, ob, tok, flash)) {
            renderer._diagnostics.machineDraws++;
            if (ob.pulse > 0.05) renderer._diagnostics.machineReactionDraws++;
            continue;
          }
          renderer._drawRotator(ctx, ob, tok, flash);
          continue;
        }

        if (ob.kind === 'peg' || typeof ob.radius === 'number') {
          renderer._drawPeg(ctx, ob, tok, flash);
          continue;
        }

        // Rectangular obstacle or breakable barrier
        const ow = ob.w || ob.width || 90;
        const oh = ob.h || ob.height || 24;
        const x0 = ob.x - ow * 0.5;
        const y0 = ob.y - oh * 0.5;

        // Contact shadow
        ctx.fillStyle = tok.obstacleShadow;
        drawRoundedRect(ctx, x0 + 4, y0 + 6, ow, oh, 6);
        ctx.fill();

        // Beveled body gradient
        const barGrad = ctx.createLinearGradient(x0, y0, x0, y0 + oh);
        barGrad.addColorStop(0, ob.color || tok.obstacleTop);
        barGrad.addColorStop(1, tok.obstacleBottom);
        drawRoundedRect(ctx, x0, y0, ow, oh, 6);
        ctx.fillStyle = barGrad;
        ctx.fill();

        if (flash > 0) {
          ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.35).toFixed(3)})`;
          ctx.fill();
        }

        ctx.strokeStyle = flash > 0 ? '#facc15' : tok.obstacleStroke;
        ctx.lineWidth = 2;
        ctx.stroke();

        // Top-left bevel highlight
        ctx.fillStyle = tok.obstacleBevel;
        ctx.fillRect(x0 + 6, y0 + 2, Math.max(0, ow - 12), 2.5);

        if (ob.kind === 'barrier' && ob.maxHp > 0) {
          const fraction = clamp(ob.hp / ob.maxHp, 0, 1);

          // Layered stone/metal fortress block armor plate + rivets
          if (ow >= 80 && oh >= 32) {
            drawRoundedRect(ctx, x0 + 5, y0 + 5, ow - 10, oh - 12, 4);
            ctx.fillStyle = tok.isDark ? 'rgba(15, 23, 42, 0.28)' : 'rgba(255, 255, 255, 0.22)';
            ctx.fill();
            ctx.strokeStyle = tok.isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(15, 23, 42, 0.18)';
            ctx.lineWidth = 1.2;
            ctx.stroke();

            // Subtle masonry/armor plate seam
            ctx.strokeStyle = tok.isDark ? 'rgba(2, 6, 23, 0.35)' : 'rgba(51, 65, 85, 0.22)';
            ctx.beginPath();
            ctx.moveTo(ob.x, y0 + 6);
            ctx.lineTo(ob.x, y0 + oh - 12);
            ctx.stroke();

            // 4 corner metallic rivets
            ctx.fillStyle = tok.isDark ? 'rgba(226, 232, 240, 0.55)' : 'rgba(51, 65, 85, 0.55)';
            const rxOff = 10;
            const ryOff = 9;
            for (const [rx, ry] of [
              [x0 + rxOff, y0 + ryOff],
              [x0 + ow - rxOff, y0 + ryOff],
              [x0 + rxOff, y0 + oh - 13],
              [x0 + ow - rxOff, y0 + oh - 13]
            ]) {
              ctx.beginPath();
              ctx.arc(rx, ry, 2.2, 0, Math.PI * 2);
              ctx.fill();
            }
          }

          // Procedural surface cracks as barrier takes damage
          if (fraction < 0.88) {
            renderer._drawBarrierCracks(ctx, ob, x0, y0, ow, oh, fraction);
          }

          // Integrated high-contrast framed health bar
          const hpColor = fraction > 0.55 ? '#fbbf24' : (fraction > 0.25 ? '#f97316' : '#ef4444');
          ctx.fillStyle = 'rgba(2, 6, 23, 0.72)';
          ctx.fillRect(x0 + 5, y0 + oh - 9, Math.max(0, ow - 10), 6);
          ctx.fillStyle = hpColor;
          ctx.fillRect(x0 + 6, y0 + oh - 8, Math.max(0, (ow - 12) * fraction), 4);

          // Crisp HP label centered inside the solid block so piling marbles never obscure it
          const hpLabel = String(Math.ceil(ob.hp));
          ctx.font = '800 24px "Inter", "Segoe UI", Arial, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const labelY = ob.y - 3;
          ctx.fillStyle = 'rgba(2, 6, 23, 0.74)';
          drawRoundedRect(ctx, ob.x - 28, labelY - 13, 56, 26, 7);
          ctx.fill();
          ctx.fillStyle = tok.gateText;
          ctx.fillText(hpLabel, ob.x, labelY + 1, Math.max(24, ow - 16));
        }
      }

      for (let i = 0; i < pegs.length; i++) {
        const peg = pegs[i];
        if (!peg) continue;
        const flash = peg.id ? (renderer._impactFlashes.get(peg.id) || 0) : 0;
        renderer._drawPeg(ctx, peg, tok, flash);
      }
      ctx.restore();
    }

  function _drawRotator(renderer, ctx, ob, tok, flash) {
      const len = ob.length || 180;
      const thick = ob.thickness || 18;
      const rad = thick * 0.5;
      const angle = ob.angle || 0;

      // Shadow in world space
      ctx.save();
      ctx.translate(ob.x + 4, ob.y + 6);
      if (typeof ctx.rotate === 'function') ctx.rotate(angle);
      ctx.fillStyle = tok.obstacleShadow;
      drawRoundedRect(ctx, -len * 0.5, -thick * 0.5, len, thick, rad);
      ctx.fill();
      ctx.restore();

      // Rotator bar
      ctx.save();
      ctx.translate(ob.x, ob.y);
      if (typeof ctx.rotate === 'function') ctx.rotate(angle);

      const barGrad = ctx.createLinearGradient(0, -thick * 0.5, 0, thick * 0.5);
      barGrad.addColorStop(0, tok.obstacleTop);
      barGrad.addColorStop(1, tok.obstacleBottom);
      ctx.fillStyle = barGrad;
      drawRoundedRect(ctx, -len * 0.5, -thick * 0.5, len, thick, rad);
      ctx.fill();

      ctx.strokeStyle = flash > 0 ? '#facc15' : tok.obstacleStroke;
      ctx.lineWidth = 2;
      ctx.stroke();

      // Top edge specular strip
      ctx.fillStyle = tok.obstacleBevel;
      ctx.fillRect(-len * 0.5 + rad, -thick * 0.5 + 2, Math.max(0, len - thick), 2.5);

      // Mechanical survival paddle end-bumpers
      if (ob.id && String(ob.id).startsWith('survival_paddle_')) {
        ctx.fillStyle = '#f59e0b';
        drawRoundedRect(ctx, -len * 0.5 + 3, -thick * 0.5 + 3, 22, thick - 6, 4);
        ctx.fill();
        drawRoundedRect(ctx, len * 0.5 - 25, -thick * 0.5 + 3, 22, thick - 6, 4);
        ctx.fill();
      }

      // Center axle hub
      ctx.fillStyle = tok.pegCore;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(5, thick * 0.38), 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = tok.obstacleStroke;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.restore();
    }

  function _drawPeg(renderer, ctx, peg, tok, flash) {
      const r = peg.radius || 10;
      // Contact shadow (down-right)
      ctx.fillStyle = tok.pegShadow;
      ctx.beginPath();
      ctx.arc(peg.x + r * 0.25, peg.y + r * 0.32, r, 0, Math.PI * 2);
      ctx.fill();

      // Machined peg body
      if (typeof ctx.createRadialGradient === 'function') {
        const g = ctx.createRadialGradient(peg.x - r * 0.3, peg.y - r * 0.3, Math.max(1, r * 0.1), peg.x, peg.y, r);
        g.addColorStop(0, peg.color || tok.pegCore);
        g.addColorStop(0.7, peg.color || tok.pegFill);
        g.addColorStop(1, tok.obstacleBottom);
        ctx.fillStyle = g;
      } else {
        ctx.fillStyle = peg.color || tok.pegFill;
      }
      ctx.beginPath();
      ctx.arc(peg.x, peg.y, r, 0, Math.PI * 2);
      ctx.fill();

      // Impact flash overlay
      if (flash > 0) {
        ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.55).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(peg.x, peg.y, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Crisp specular pip + outer rim
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.beginPath();
      ctx.arc(peg.x - r * 0.3, peg.y - r * 0.3, Math.max(1.5, r * 0.22), 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = flash > 0 ? '#facc15' : tok.pegStroke;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(peg.x, peg.y, r, 0, Math.PI * 2);
      ctx.stroke();
    }

  function _drawBarrierCracks(renderer, ctx, ob, x0, y0, ow, oh, fraction) {
      const seed = hashStr(ob.id || `${ob.x}_${ob.y}`);
      const crackCount = fraction < 0.30 ? 7 : (fraction < 0.58 ? 4 : 2);
      ctx.save();
      ctx.strokeStyle = fraction < 0.30 ? 'rgba(239, 68, 68, 0.65)' : 'rgba(15, 23, 42, 0.78)';
      ctx.lineWidth = fraction < 0.30 ? 2.5 : 2;
      ctx.beginPath();
      for (let c = 0; c < crackCount; c++) {
        const h = (seed + c * 2654435761) >>> 0;
        const cx = x0 + 20 + ((h % 100) / 100) * Math.max(10, ow - 40);
        const cy = (c % 2 === 0) ? y0 + 2 : y0 + oh - 10;
        const dir = (c % 2 === 0) ? 1 : -1;
        const dx = (((h >>> 8) % 26) - 13);
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + dx * 0.5, cy + dir * oh * 0.38);
        ctx.lineTo(cx + dx, cy + dir * oh * 0.68);
      }
      ctx.stroke();
      ctx.restore();
    }


  return { _drawHazards, _drawGates, _drawObstaclesAndPegs, _drawRotator, _drawPeg, _drawBarrierCracks };
});
