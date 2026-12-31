// Internal component; loaded before its consumer in the browser and required in Node.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory;
  else root.createArenaArt = factory;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (dependencies) {
  'use strict';
  const { clamp, hexToRgba, drawRoundedRect, MODE_ENVIRONMENTS } = dependencies;
  const backgroundCache=new WeakMap();
  // Muted distinct floor palettes preserve team/ball contrast. Geometry and
  // collision boundaries are unchanged; use the qualified light-theme tokens.
  const MODE_FLOORS=Object.freeze({
    multiplication_vs_speed:['#243044','#111c2b'],
    giant_vs_swarm:['#352c27','#1e191c'],
    gravity_vs_chaos:['#163a3e','#14212c'],
    last_marble_standing:['#32283e','#1e182c'],
    comeback_machine:['#303c32','#192422'],
    split_vs_shield:['#26354b','#192139'],
    impossible_gate:['#343027','#202126'],
    one_life_challenge:['#203546','#142331'],
    factory_run:['#303e46','#17252f']
  });
  function _drawBackground(renderer, ctx, w, h, tok) {
      ctx.save();
      // CanvasGradient is reusable; cache only one size/theme per context.
      // No 1080x1920 bitmap allocation and no extra GPU readback.
      const key=JSON.stringify([w,h,tok.bgTop,tok.bgBottom,tok.vignette]);
      let cached=backgroundCache.get(ctx);
      if(!cached||cached.key!==key){
        const grad=ctx.createLinearGradient(0,0,0,h);
        grad.addColorStop(0,tok.bgTop);grad.addColorStop(1,tok.bgBottom);
        let vig=null;
        if(typeof ctx.createRadialGradient==='function'){
          vig=ctx.createRadialGradient(w*.5,h*.5,w*.28,w*.5,h*.5,h*.72);
          vig.addColorStop(0,'rgba(0, 0, 0, 0)');vig.addColorStop(1,tok.vignette);
        }
        cached={key,grad,vig};backgroundCache.set(ctx,cached);
      }
      ctx.fillStyle = cached.grad;
      ctx.fillRect(0, 0, w, h);

      // Subtle architectural grid for spatial scale without visual clutter
      ctx.strokeStyle = tok.grid;
      ctx.lineWidth = 1;
      const step = 96;
      ctx.beginPath();
      for (let x = step; x < w; x += step) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      for (let y = step; y < h; y += step) {
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();

      // Gentle radial vignette to separate background from foreground playfield
      if (cached.vig) {
        ctx.fillStyle = cached.vig;
        ctx.fillRect(0, 0, w, h);
      }
      ctx.restore();
    }

  function _drawArena(renderer, ctx, w, h, simState, tok) {
      const arena = simState.arena || {};
      const topY = typeof arena.topY === 'number' ? arena.topY : (simState.topY || 256);
      const bottomY = typeof arena.bottomY === 'number' ? arena.bottomY : (simState.bottomY || h - 120);
      const leftX = typeof arena.leftX === 'number' ? arena.leftX : 48;
      const rightX = typeof arena.rightX === 'number' ? arena.rightX : w - 48;
      const aw = rightX - leftX;
      const ah = bottomY - topY;

      ctx.save();

      // Outer drop shadow (consistent top-left light -> shadow down-right)
      drawRoundedRect(ctx, leftX + 8, topY + 12, aw, ah, 26);
      ctx.fillStyle = tok.arenaShadow;
      ctx.fill();

      // Machined outer wall bezel
      drawRoundedRect(ctx, leftX - 6, topY - 6, aw + 12, ah + 12, 30);
      ctx.fillStyle = tok.wallOuter;
      ctx.fill();

      // Arena floor with subtle depth gradient
      drawRoundedRect(ctx, leftX, topY, aw, ah, 24);
      const floorGrad = ctx.createLinearGradient(leftX, topY, leftX, bottomY);
      const modeFloor=simState.arenaRevision===4 && tok.isDark
        ? MODE_FLOORS[arena.course?'factory_run':simState.mode] : null;
      floorGrad.addColorStop(0, modeFloor?.[0] || tok.laneBgTop);
      floorGrad.addColorStop(1, modeFloor?.[1] || tok.laneBgBottom);
      ctx.fillStyle = floorGrad;
      ctx.fill();

      // Recessed floor lip: static depth cue, no extra collision geometry.
      if (simState.arenaRevision===4) {
        ctx.save();
        const depth = ctx.createLinearGradient(leftX, topY, rightX, topY);
        depth.addColorStop(0, 'rgba(2,6,16,0.28)');
        depth.addColorStop(0.045, 'rgba(2,6,16,0)');
        depth.addColorStop(0.955, 'rgba(2,6,16,0)');
        depth.addColorStop(1, 'rgba(2,6,16,0.30)');
        ctx.fillStyle=depth;
        drawRoundedRect(ctx,leftX,topY,aw,ah,24);ctx.fill();ctx.restore();
        drawRoundedRect(ctx,leftX,topY,aw,ah,24);
      }
      // Inner top-left bevel highlight + crisp perimeter stroke
      ctx.lineWidth = 3;
      ctx.strokeStyle = tok.wallStroke;
      ctx.stroke();

      ctx.strokeStyle = tok.wallBevelLight;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(leftX + 24, topY + 2);
      ctx.lineTo(rightX - 24, topY + 2);
      ctx.stroke();

      // Optional split lanes with subtle team tint + beveled center rail
      if (arena.splitLanes) {
        const center = arena.centerX || (leftX + rightX) / 2;
        const teams = simState.teams || [];
        ctx.save();
        drawRoundedRect(ctx, leftX, topY, aw, ah, 24);
        if (typeof ctx.clip === 'function') ctx.clip();

        for (let i = 0; i < Math.min(2, teams.length); i++) {
          const lx = i === 0 ? leftX : center;
          const lw = i === 0 ? (center - leftX) : (rightX - center);
          ctx.fillStyle = hexToRgba(teams[i].color, simState.arenaRevision===4 ? (tok.isDark ? 0.12 : 0.09) : (tok.isDark ? 0.055 : 0.065));
          ctx.fillRect(lx, topY, lw, ah);
        }
        ctx.restore();

        renderer._drawModeBackdrop(ctx, leftX, topY, rightX, bottomY, aw, ah, simState, tok);

        // Center divider rail shadow + beveled body
        ctx.fillStyle = tok.obstacleShadow;
        ctx.fillRect(center - 1, topY + 6, 8, ah - 12);

        ctx.fillStyle = tok.dividerFill;
        ctx.fillRect(center - 4, topY + 2, 8, ah - 4);

        ctx.fillStyle = tok.dividerHighlight;
        ctx.fillRect(center - 3, topY + 2, 2, ah - 4);

        // Mechanical factory rivets along center rail in cloning/gauntlet modes
        if (simState.mode === 'multiplication_vs_speed' || simState.mode === 'comeback_machine') {
          ctx.fillStyle = tok.wallStroke;
          for (let ry = topY + 48; ry < bottomY - 32; ry += 72) {
            ctx.beginPath();
            ctx.arc(center, ry, 2.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else {
        renderer._drawModeBackdrop(ctx, leftX, topY, rightX, bottomY, aw, ah, simState, tok);
      }

      // Shrinking safe zone (survival modes)
      if (arena.safeZone && arena.safeZone.active) {
        const zone = arena.safeZone;
        ctx.save();
        drawRoundedRect(ctx, leftX, topY, aw, ah, 24);
        if (typeof ctx.clip === 'function') ctx.clip();

        ctx.fillStyle = tok.dangerZone;
        ctx.beginPath();
        if (typeof ctx.rect === 'function') ctx.rect(leftX, topY, aw, ah);
        ctx.arc(zone.x, zone.y, zone.radius, 0, Math.PI * 2, true);
        ctx.fill('evenodd');

        // Subtle inner minimum-radius target ring so players see final chamber size
        if (typeof zone.minRadius === 'number' && zone.minRadius > 10 && zone.radius > zone.minRadius + 12) {
          ctx.strokeStyle = hexToRgba(tok.hazardStroke, 0.25);
          ctx.lineWidth = 2;
          if (typeof ctx.setLineDash === 'function') ctx.setLineDash([8, 8]);
          ctx.beginPath();
          ctx.arc(zone.x, zone.y, zone.minRadius, 0, Math.PI * 2);
          ctx.stroke();
          if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);
        }

        // Crisp safe-zone mechanical containment ring
        ctx.strokeStyle = tok.hazardStroke;
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.arc(zone.x, zone.y, zone.radius, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(zone.x, zone.y, Math.max(4, zone.radius - 3.5), 0, Math.PI * 2);
        ctx.stroke();

        // 4 cardinal mechanical clamp markers on safe-zone perimeter
        ctx.fillStyle = tok.hazardStroke;
        for (let k = 0; k < 4; k++) {
          const ang = k * Math.PI * 0.5;
          const mx = zone.x + Math.cos(ang) * zone.radius;
          const my = zone.y + Math.sin(ang) * zone.radius;
          ctx.beginPath();
          ctx.arc(mx, my, 5.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Finish line if specified directly on simState or arena
      const finishY = simState.finishY || arena.finishY;
      if (typeof finishY === 'number') {
        renderer._drawFinishStrip(ctx, (leftX + rightX) * 0.5, finishY, aw - 20, 18, tok);
      }

      ctx.restore();
    }

  function _drawCourseChambers(renderer, ctx, state, tok) {
      const a=state.arena;
      ctx.save();
      const palettes=[
        { name:'industrial_foundry', tint:'#b8804a', band:'rgba(184, 128, 74, 0.07)' },
        { name:'brushed_steel',      tint:'#658ba4', band:'rgba(101, 139, 164, 0.07)' },
        { name:'scientific_chamber', tint:'#4f9184', band:'rgba(79, 145, 132, 0.07)' }
      ];
      a.course.stages.forEach((stage,i)=>{
        const x=a.leftX+14,y=stage.startY+18,width=a.rightX-a.leftX-28,sh=stage.endY-stage.startY-36;
        const pal=palettes[i%palettes.length];
        ctx.fillStyle=hexToRgba(pal.tint,tok.isDark?0.14:0.11);
        ctx.fillRect(x,y,width,sh);
        // Subtle architectural floor ribs
        ctx.strokeStyle=pal.band;ctx.lineWidth=1.5;
        ctx.beginPath();
        for(let ry=y+180;ry<y+sh-80;ry+=220){ctx.moveTo(x+16,ry);ctx.lineTo(x+width-16,ry);}
        ctx.stroke();
        ctx.strokeStyle=hexToRgba(pal.tint,0.72);ctx.lineWidth=4;
        ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+width,y);ctx.stroke();
        ctx.font='800 20px Inter, Arial, sans-serif';ctx.textAlign='left';ctx.textBaseline='top';
        ctx.fillStyle=tok.isDark?'rgba(170, 188, 203, 0.40)':'rgba(65, 87, 107, 0.42)';
        ctx.fillText(stage.label,x+16,y+10,width*0.45);
      });
      ctx.restore();
    }

  function _drawModeBackdrop(renderer, ctx, leftX, topY, rightX, bottomY, aw, ah, simState, tok) {
      const mode = simState.mode;
      if (!mode) return;
      const arena = simState.arena || {};
      const center = arena.centerX || (leftX + rightX) * 0.5;
      const teams = simState.teams || [];

      ctx.save();
      drawRoundedRect(ctx, leftX, topY, aw, ah, 24);
      if (typeof ctx.clip === 'function') ctx.clip();

      if (mode === 'multiplication_vs_speed') {
        const leftMid = (leftX + center) * 0.5;
        const rightMid = (center + rightX) * 0.5;
        const leftColor = teams[0]?.color || '#c084fc';
        const rightColor = teams[1]?.color || '#38bdf8';

        // Left lane: Mechanical cloning factory bays
        ctx.strokeStyle = hexToRgba(leftColor, tok.isDark ? 0.14 : 0.16);
        ctx.lineWidth = 2;
        for (const by of (arena.course ? [650,1810,3290] : [520, 920, 1320])) {
          ctx.fillStyle = hexToRgba(leftColor, tok.isDark ? 0.045 : 0.055);
          ctx.fillRect(leftX + 18, by - 64, (center - leftX) - 36, 128);
          ctx.beginPath();
          ctx.moveTo(leftX + 26, by - 64);
          ctx.lineTo(leftX + 26, by - 46);
          ctx.moveTo(center - 26, by - 64);
          ctx.lineTo(center - 26, by - 46);
          ctx.moveTo(leftX + 26, by + 64);
          ctx.lineTo(leftX + 26, by + 46);
          ctx.moveTo(center - 26, by + 64);
          ctx.lineTo(center - 26, by + 46);
          ctx.stroke();
        }

        // Right lane: Turbo speed track guide rails & downward flow chevrons
        ctx.strokeStyle = hexToRgba(rightColor, tok.isDark ? 0.15 : 0.18);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(rightMid - 64, topY + 36);
        ctx.lineTo(rightMid - 64, bottomY - 72);
        ctx.moveTo(rightMid + 64, topY + 36);
        ctx.lineTo(rightMid + 64, bottomY - 72);
        ctx.stroke();

        ctx.lineWidth = 3;
        for (let cy = topY + 120; cy < bottomY - 120; cy += 140) {
          ctx.beginPath();
          ctx.moveTo(rightMid - 28, cy - 10);
          ctx.lineTo(rightMid, cy + 12);
          ctx.lineTo(rightMid + 28, cy - 10);
          ctx.stroke();
        }
      } else if (mode === 'giant_vs_swarm') {
        // Destructible 12-block fortress: siege floor armor-plate grid & fortification bands
        ctx.strokeStyle = tok.isDark ? 'rgba(148, 163, 184, 0.08)' : 'rgba(51, 65, 85, 0.09)';
        ctx.lineWidth = 1.5;
        for (let x = leftX + 120; x < rightX; x += 120) {
          ctx.beginPath();
          ctx.moveTo(x, topY + 24);
          ctx.lineTo(x, bottomY - 24);
          ctx.stroke();
        }
        for (const rowY of [690, 1040, 1390]) {
          ctx.fillStyle = tok.isDark ? 'rgba(249, 115, 22, 0.04)' : 'rgba(217, 119, 6, 0.05)';
          ctx.fillRect(leftX + 16, rowY - 46, aw - 32, 92);
          ctx.strokeStyle = tok.isDark ? 'rgba(251, 191, 36, 0.14)' : 'rgba(217, 119, 6, 0.18)';
          ctx.beginPath();
          ctx.moveTo(leftX + 16, rowY - 46);
          ctx.lineTo(rightX - 16, rowY - 46);
          ctx.moveTo(leftX + 16, rowY + 46);
          ctx.lineTo(rightX - 16, rowY + 46);
          ctx.stroke();
        }
      } else if (mode === 'gravity_vs_chaos') {
        // Scientific gravity chamber: calibration scale ticks along walls & center divider
        ctx.strokeStyle = tok.isDark ? 'rgba(148, 163, 184, 0.18)' : 'rgba(51, 65, 85, 0.18)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let ty = topY + 60; ty < bottomY - 60; ty += 50) {
          const tickLen = ((ty - topY) % 100 === 0) ? 14 : 7;
          ctx.moveTo(leftX + 2, ty);
          ctx.lineTo(leftX + 2 + tickLen, ty);
          ctx.moveTo(rightX - 2, ty);
          ctx.lineTo(rightX - 2 - tickLen, ty);
          ctx.moveTo(center - tickLen, ty);
          ctx.lineTo(center + tickLen, ty);
        }
        ctx.stroke();
      } else if (mode === 'comeback_machine') {
        const underdog = teams[0];
        const leftMid = (leftX + center) * 0.5;
        const leftColor = underdog?.color || '#a855f7';
        const surge = Boolean(underdog && underdog.comebackTriggered);

        // Progressive power-up gauntlet chevrons in underdog lane
        ctx.strokeStyle = hexToRgba(leftColor, surge ? 0.28 : 0.13);
        ctx.lineWidth = surge ? 3.5 : 2.2;
        for (let cy = topY + 210; cy < bottomY - 120; cy += 150) {
          ctx.beginPath();
          ctx.moveTo(leftMid - 38, cy - 12);
          ctx.lineTo(leftMid, cy + 12);
          ctx.lineTo(leftMid + 38, cy - 12);
          ctx.stroke();
        }
        if (surge) {
          ctx.strokeStyle = hexToRgba(leftColor, 0.36);
          ctx.lineWidth = 4;
          drawRoundedRect(ctx, leftX + 10, topY + 10, (center - leftX) - 20, ah - 20, 12);
          ctx.stroke();
        }
      } else {
        const env = MODE_ENVIRONMENTS[mode];
        if (env) {
          // Mode-specific brushed-steel / scientific-chamber floor striations
          ctx.strokeStyle = env.line;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          for (let ry = topY + 90; ry < bottomY - 90; ry += 130) {
            ctx.moveTo(leftX + 18, ry);
            ctx.lineTo(leftX + 36, ry);
            ctx.moveTo(rightX - 18, ry);
            ctx.lineTo(rightX - 36, ry);
          }
          ctx.stroke();

          if (mode === 'last_marble_standing' || mode === 'one_life_challenge') {
            ctx.fillStyle = env.plate;
            ctx.beginPath();
            ctx.arc(center, (topY + bottomY) * 0.5, Math.min(aw, ah) * 0.36, 0, Math.PI * 2);
            ctx.fill();
          } else if (mode === 'split_vs_shield') {
            ctx.fillStyle = env.plate;
            ctx.fillRect(leftX + 16, topY + 24, (center - leftX) - 32, ah - 48);
          }
        }
      }

      ctx.restore();
    }

  function _drawGravityField(renderer, ctx, state, tok) {
      const a = state.arena;
      if (!a?.splitLanes || !state.gravity) return;
      // Non-colliding directional field indicators, beneath the gameplay.
      // Use actual gravity vector, never a scripted fake reversal.
      const fields = [
        { x: (a.leftX + a.centerX) / 2, gx: 0, gy: 1, color: state.teams?.[0]?.color || '#60a5fa', tag: '1.0G' },
        { x: (a.centerX + a.rightX) / 2, gx: state.gravity.x, gy: state.gravity.y, color: state.teams?.[1]?.color || '#f43f5e', tag: 'CHAOS' }
      ];
      ctx.save();
      const stations = [a.topY + 230, (a.topY + a.bottomY) / 2, a.bottomY - 230];
      for (const field of fields) {
        const magnitude = Math.hypot(field.gx, field.gy);
        if (magnitude < 0.01) continue;
        const ux = field.gx / magnitude;
        const uy = field.gy / magnitude;
        const px = -uy;
        const py = ux;
        const accent = field.color;

        for (const y of stations) {
          const x = field.x;
          // Scientific gimbal sensor ring
          ctx.strokeStyle = hexToRgba(accent, tok && !tok.isDark ? 0.34 : 0.36);
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(x, y, 58, 0, Math.PI * 2);
          ctx.stroke();

          // Vector shaft + dual directional chevrons aligned to actual gravity vector
          ctx.strokeStyle = hexToRgba(accent, tok && !tok.isDark ? 0.72 : 0.86);
          ctx.lineWidth = 9;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x - ux * 40, y - uy * 40);
          ctx.lineTo(x + ux * 40, y + uy * 40);
          // Lead chevron
          ctx.moveTo(x + ux * 16 + px * 20, y + uy * 16 + py * 20);
          ctx.lineTo(x + ux * 40, y + uy * 40);
          ctx.lineTo(x + ux * 16 - px * 20, y + uy * 16 - py * 20);
          // Trailing chevron
          ctx.moveTo(x - ux * 4 + px * 15, y - uy * 4 + py * 15);
          ctx.lineTo(x + ux * 14, y + uy * 14);
          ctx.lineTo(x - ux * 4 - px * 15, y - uy * 4 - py * 15);
          ctx.stroke();
        }
        // Clear top-of-lane badge showing which gravity law governs each side.
        const gRatio = (magnitude / 980).toFixed(1) + 'G';
        const badgeText = field.tag === 'CHAOS' ? (field.gy < 0 ? 'FLIP! ' + gRatio : 'CHAOS ' + gRatio) : field.tag;
        const by = a.topY + 128;
        ctx.font = '800 28px Inter, Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const bw = ctx.measureText ? Math.min(280, ctx.measureText(badgeText).width + 32) : 168;
        ctx.fillStyle = tok && !tok.isDark ? 'rgba(255,255,255,0.90)' : 'rgba(10,16,27,0.86)';
        drawRoundedRect(ctx, field.x - bw / 2, by - 22, bw, 44, 10);
        ctx.fill();
        ctx.strokeStyle = hexToRgba(accent, 0.78);
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.fillStyle = tok && !tok.isDark ? '#0f172a' : '#f1f5f9';
        ctx.fillText(badgeText, field.x, by + 1, bw - 16);
      }
      ctx.restore();
    }

  function _drawComebackMeter(renderer, ctx, simState, tok) {
      const a = simState.arena;
      const teams = simState.teams || [];
      if (!a || !a.splitLanes || teams.length < 2) return;

      const t0 = teams[0];
      const t1 = teams[1];
      const m0 = typeof t0.metric === 'number' ? t0.metric : ((t0.activeCount || 0) + (t0.score || 0));
      const m1 = typeof t1.metric === 'number' ? t1.metric : ((t1.activeCount || 0) + (t1.score || 0));
      const deficit = Math.max(0, m1 - m0);
      const threshold = simState.comebackThreshold != null
        ? simState.comebackThreshold
        : (simState.scoringVersion === 2 ? 0.25 : 4);
      const rawRatio = simState.scoringVersion === 2
        ? (m1 > 0 ? deficit / m1 : 0)
        : deficit;
      const surge = Boolean(t0.comebackTriggered);
      const charge = surge ? 1 : clamp(threshold > 0 ? rawRatio / threshold : 0, 0, 1);

      const laneLeft = a.leftX + 22;
      const laneRight = (a.centerX || 540) - 22;
      const mw = Math.max(180, laneRight - laneLeft);
      const mh = 34;
      const mx = laneLeft;
      const my = (a.topY || 280) + 18;
      const accent = t0.color || '#a855f7';

      ctx.save();
      drawRoundedRect(ctx, mx, my, mw, mh, 9);
      ctx.fillStyle = tok.isDark ? 'rgba(15, 23, 42, 0.86)' : 'rgba(255, 255, 255, 0.92)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = surge ? '#facc15' : hexToRgba(accent, 0.72);
      ctx.stroke();

      // Progress bar fill inside meter
      const barX = mx + 6;
      const barY = my + mh - 9;
      const barW = Math.max(20, mw - 12);
      ctx.fillStyle = tok.isDark ? 'rgba(30, 41, 59, 0.9)' : 'rgba(226, 232, 240, 0.95)';
      ctx.fillRect(barX, barY, barW, 5);
      ctx.fillStyle = surge ? '#facc15' : accent;
      ctx.fillRect(barX, barY, barW * charge, 5);

      ctx.fillStyle = surge ? '#facc15' : tok.gateText;
      ctx.font = '800 18px "Inter", "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label = surge
        ? 'SURGE ACTIVE ×1.4'
        : `COMEBACK ${Math.round(charge * 100)}%`;
      ctx.fillText(label, mx + mw * 0.5, my + 13, mw - 16);
      ctx.restore();
    }

  function _drawFinishStrip(renderer, ctx, cx, cy, width, height, tok) {
      const x0 = cx - width * 0.5;
      const y0 = cy - height * 0.5;
      const cols = Math.max(8, Math.floor(width / 28));
      const cellW = width / cols;
      const cellH = height * 0.5;

      ctx.save();
      ctx.fillStyle = tok.obstacleShadow;
      ctx.fillRect(x0 + 2, y0 + 4, width, height);

      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < cols; c++) {
          ctx.fillStyle = ((r + c) % 2 === 0) ? tok.finishLight : tok.finishDark;
          ctx.fillRect(x0 + c * cellW, y0 + r * cellH, cellW + 0.5, cellH + 0.5);
        }
      }

      ctx.strokeStyle = tok.finishAccent;
      ctx.lineWidth = 2.5;
      drawRoundedRect(ctx, x0, y0, width, height, 2);
      ctx.stroke();
      ctx.restore();
    }


  return { _drawBackground, _drawArena, _drawCourseChambers, _drawModeBackdrop, _drawGravityField, _drawComebackMeter, _drawFinishStrip };
});
