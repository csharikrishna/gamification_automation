// Multiplying Ball Race - Obstacles & Tiles Rendering Layer
// Renders 3D metallic chrome pachinko pegs, crystal energy gates, anchor pylons,
// durability rails, multiplier rule capsules, kinetic impact starbursts, and gateway threshold lines.

function getPegSprite(renderer, state, r, isDark) {
  if (!renderer._pegSpriteCache) {
    renderer._pegSpriteCache = new Map();
  }
  const key = `${state}_${r.toFixed(1)}_${isDark ? 'dark' : 'light'}`;
  let cached = renderer._pegSpriteCache.get(key);
  if (cached) return cached;

  const pad = 4;
  const cx = Math.ceil(r + pad);
  const cy = Math.ceil(r + pad);
  const size = cx * 2;

  let spriteCanvas = null;
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    spriteCanvas = document.createElement('canvas');
  } else if (typeof OffscreenCanvas !== 'undefined') {
    spriteCanvas = new OffscreenCanvas(size, size);
  }

  if (!spriteCanvas) return null;

  spriteCanvas.width = size;
  spriteCanvas.height = size;
  const pCtx = spriteCanvas.getContext('2d');

  const isCurrentChamber = (state === 'current');
  const isClearedChamber = (state === 'cleared');

  const tok = renderer.getThemeTokens();
  const pegTok = tok.pegs || {};
  const tokenState = isCurrentChamber ? 'active' : (isClearedChamber ? 'cleared' : 'upcoming');
  const sTok = pegTok[tokenState] || pegTok.active || pegTok;

  // Contact shadow from theme tokens
  pCtx.beginPath();
  pCtx.arc(cx, cy + 2, r, 0, Math.PI * 2);
  pCtx.fillStyle = sTok.shadow || (isDark ? 'rgba(0, 0, 0, 0.35)' : 'rgba(15, 23, 42, 0.15)');
  pCtx.fill();

  // Peg Shading from theme tokens
  pCtx.beginPath();
  pCtx.arc(cx, cy, r, 0, Math.PI * 2);
  const pegGrad = pCtx.createRadialGradient(cx - r * 0.35, cy - r * 0.35, 1, cx, cy, r);
  pegGrad.addColorStop(0, sTok.fillLight || '#ffffff');
  pegGrad.addColorStop(0.50, sTok.fillMid || '#94a3b8');
  pegGrad.addColorStop(1, sTok.fillDark || '#475569');
  pCtx.fillStyle = pegGrad;
  pCtx.fill();

  // Outer rim from theme tokens
  pCtx.strokeStyle = sTok.rim || (isDark ? 'rgba(255, 255, 255, 0.25)' : 'rgba(15, 23, 42, 0.25)');
  pCtx.lineWidth = isCurrentChamber ? 1.0 : 0.6;
  pCtx.stroke();

  cached = { canvas: spriteCanvas, cx, cy };
  renderer._pegSpriteCache.set(key, cached);
  return cached;
}

function isDefaultThemeColor(color) {
  if (!color) return true;
  const c = color.toLowerCase();
  return c === '#cb72ff' || c === '#c084fc' || c === '#79ef43' || c === '#4ade80' || c === '#7e22ce' || c === '#15803d' || c === '#7c3aed' || c === '#059669';
}

function hexToRgba(hex, alpha = 1.0) {
  if (!hex || typeof hex !== 'string') return `rgba(255, 255, 255, ${alpha})`;
  if (hex.startsWith('rgba') || hex.startsWith('rgb')) return hex;
  const c = hex.replace('#', '').trim();
  const r = parseInt(c.slice(0, 2), 16) || 0;
  const g = parseInt(c.slice(2, 4), 16) || 0;
  const b = parseInt(c.slice(4, 6), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function drawObstaclesAndTiles(renderer, engine) {
  const ctx = renderer.ctx;
  const isDark = renderer.isDark ?? true;
  const tok = renderer.getThemeTokens();
  const tileTok = tok.tiles || {};

  for (const side of ['left', 'right']) {
    const lane = engine.lanes[side];
    const baseTok = tok.lanes[side] || tok.lanes.left;
    const isCustom = !isDefaultThemeColor(lane.color);
    const laneColor = isCustom ? lane.color : baseTok.color;
    const accentColor = isCustom ? (lane.accentColor || lane.color) : baseTok.accentColor;

    // 1. Draw Pachinko Pegs (Active vs Completed vs Upcoming Hierarchy)
    for (const peg of lane.pegs) {
      const r = peg.radius;
      const isCurrentChamber = (peg.chamber === lane.currentTier);
      const isClearedChamber = (peg.chamber < lane.currentTier);

      // Fast-path: quiescent pegs use cached offscreen sprites
      if (peg.glow <= 0.05) {
        const state = isCurrentChamber ? 'current' : (isClearedChamber ? 'cleared' : 'upcoming');
        const sprite = getPegSprite(renderer, state, r, isDark);
        if (sprite) {
          ctx.drawImage(sprite.canvas, peg.x - sprite.cx, peg.y - sprite.cy);
          continue;
        }
      }

      ctx.save();

      // Contact shadow & Peg Shading using theme tokens
      const tokenState = isCurrentChamber ? 'active' : (isClearedChamber ? 'cleared' : 'upcoming');
      const sTok = (tok.pegs && tok.pegs[tokenState]) || (tok.pegs && tok.pegs.active) || tok.pegs || {};
      ctx.beginPath();
      ctx.arc(peg.x, peg.y + 2, r, 0, Math.PI * 2);
      ctx.fillStyle = sTok.shadow || (isDark ? 'rgba(0, 0, 0, 0.35)' : 'rgba(15, 23, 42, 0.15)');
      ctx.fill();

      // Peg Shading (Crisp chrome for active chamber, subdued for cleared, quiet dark for upcoming)
      ctx.beginPath();
      ctx.arc(peg.x, peg.y, r, 0, Math.PI * 2);
      const pegGrad = ctx.createRadialGradient(peg.x - r * 0.35, peg.y - r * 0.35, 1, peg.x, peg.y, r);
      if (peg.glow > 0.05) {
        pegGrad.addColorStop(0, '#ffffff');
        pegGrad.addColorStop(0.4, '#ffffff');
        pegGrad.addColorStop(1, laneColor);
      } else {
        pegGrad.addColorStop(0, sTok.fillLight || '#ffffff');
        pegGrad.addColorStop(0.50, sTok.fillMid || '#94a3b8');
        pegGrad.addColorStop(1, sTok.fillDark || '#475569');
      }
      ctx.fillStyle = pegGrad;
      ctx.fill();

      // Outer rim
      ctx.strokeStyle = peg.glow > 0.05
        ? '#ffffff'
        : (sTok.rim || (isDark ? 'rgba(255, 255, 255, 0.25)' : 'rgba(15, 23, 42, 0.25)'));
      ctx.lineWidth = isCurrentChamber ? 1.0 : 0.6;
      ctx.stroke();

      // Impact flash shockwave ring when hit
      if (peg.glow > 0.15) {
        ctx.beginPath();
        ctx.arc(peg.x, peg.y, r + peg.glow * 7, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 255, 255, ${peg.glow * 0.7})`;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      ctx.restore();
    }

    // 2. Draw Multiplier Barrier Tiles (Interactive Kinetic Energy Gates)
    for (const tile of lane.tiles) {
      ctx.save();
      const tileX = tile.minX;
      const tileY = tile.y - tile.height / 2;
      const tileW = tile.width;
      const tileH = tile.height;
      const isActive = (tile.index === lane.currentTier);
      // Clean presentation: the gate's big label is what it does (×2, +10); its strength is shown
      // as a fill that drains from both ends, like a health bar. Legacy/math-showdown keep HP numbers.
      const cleanGate = !engine.config.isMathShowdown &&
        !(engine.config.presentation && engine.config.presentation.header === 'legacy');

      if (tile.intact) {
        // A. Metallic Anchor Pylons on Lane Walls (Subdued on inactive gates)
        const pylonW = 18;
        const gateTok = tileTok[isActive ? 'active' : 'upcoming'] || {};
        ctx.fillStyle = gateTok.pylonBg || (isDark ? (isActive ? '#181e2e' : '#0c101a') : (isActive ? '#e2e8f0' : '#f8fafc'));
        ctx.strokeStyle = gateTok.pylonBorder || (isDark ? (isActive ? 'rgba(255, 255, 255, 0.22)' : 'rgba(255, 255, 255, 0.06)') : (isActive ? 'rgba(15, 23, 42, 0.20)' : 'rgba(15, 23, 42, 0.08)'));
        ctx.lineWidth = isActive ? 1.2 : 0.8;

        // Left Pylon
        ctx.beginPath();
        ctx.roundRect(tileX, tileY - 4, pylonW, tileH + 8, [6, 2, 2, 6]);
        ctx.fill();
        ctx.stroke();

        if (isActive) {
          // Left pylon neon power conduit (active only)
          ctx.beginPath();
          ctx.moveTo(tileX + pylonW - 3, tileY + 2);
          ctx.lineTo(tileX + pylonW - 3, tileY + tileH - 2);
          ctx.strokeStyle = laneColor;
          ctx.lineWidth = 2.0;
          ctx.stroke();
        }

        // Right Pylon
        ctx.beginPath();
        ctx.roundRect(tileX + tileW - pylonW, tileY - 4, pylonW, tileH + 8, [2, 6, 6, 2]);
        ctx.fillStyle = gateTok.pylonBg || (isDark ? (isActive ? '#181e2e' : '#0c101a') : (isActive ? '#e2e8f0' : '#f8fafc'));
        ctx.strokeStyle = gateTok.pylonBorder || (isDark ? (isActive ? 'rgba(255, 255, 255, 0.22)' : 'rgba(255, 255, 255, 0.06)') : (isActive ? 'rgba(15, 23, 42, 0.20)' : 'rgba(15, 23, 42, 0.08)'));
        ctx.lineWidth = isActive ? 1.2 : 0.8;
        ctx.fill();
        ctx.stroke();

        if (isActive) {
          // Right pylon neon power conduit (active only)
          ctx.beginPath();
          ctx.moveTo(tileX + tileW - pylonW + 3, tileY + 2);
          ctx.lineTo(tileX + tileW - pylonW + 3, tileY + tileH - 2);
          ctx.strokeStyle = laneColor;
          ctx.lineWidth = 2.0;
          ctx.stroke();
        }

        // B. Unified Arcade Energy Barrier / Crystalline Gate
        const fieldX = tileX + pylonW + 2;
        const fieldW = tileW - (pylonW * 2) - 4;
        const hpRatio = Math.max(0, Math.min(1.0, tile.currentHP / tile.maxHP));
        const isWarning = (hpRatio < 0.28);
        const warningPulse = isWarning ? (Math.sin(engine.simTime * 18) * 0.25 + 0.75) : 1.0;
        const isHitFlash = (tile.glowIntensity > 0.15);

        // 1. Crystal Substrate Body (Rounded continuous slab)
        ctx.beginPath();
        ctx.roundRect(fieldX, tileY + 2, fieldW, tileH - 4, 8);
        const bodyGrad = ctx.createLinearGradient(fieldX, tileY, fieldX, tileY + tileH);
        if (gateTok.bodyGrad && gateTok.bodyGrad.length >= 3) {
          bodyGrad.addColorStop(0, gateTok.bodyGrad[0]);
          bodyGrad.addColorStop(0.5, gateTok.bodyGrad[1]);
          bodyGrad.addColorStop(1, gateTok.bodyGrad[2]);
        } else if (isDark) {
          bodyGrad.addColorStop(0, isActive ? '#0c111e' : '#0a0e18');
          bodyGrad.addColorStop(0.5, isActive ? '#131b2e' : '#0e1422');
          bodyGrad.addColorStop(1, isActive ? '#090d18' : '#070a12');
        } else {
          bodyGrad.addColorStop(0, isActive ? '#ffffff' : '#f8fafc');
          bodyGrad.addColorStop(0.5, isActive ? '#f8fafc' : '#f1f5f9');
          bodyGrad.addColorStop(1, isActive ? '#f1f5f9' : '#edf2f7');
        }
        ctx.fillStyle = bodyGrad;
        ctx.fill();

        // 2. Dynamic Energy Shield / Plasma Core
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(fieldX + 2, tileY + 4, fieldW - 4, tileH - 8, 6);
        ctx.clip();

        // Internal Shield Plasma Fill
        const shieldGrad = ctx.createLinearGradient(fieldX, tileY + 4, fieldX + fieldW, tileY + 4);
        if (isActive && cleanGate) {
          // Neutral base (the drained part); remaining strength is drawn on top as a solid fill,
          // so warning/hit colours must not paint the full width here.
          const base = isDark ? 'rgba(4, 7, 14, 0.75)' : 'rgba(226, 232, 240, 0.85)';
          shieldGrad.addColorStop(0, base);
          shieldGrad.addColorStop(1, base);
        } else if (isHitFlash) {
          shieldGrad.addColorStop(0, isDark ? 'rgba(255, 255, 255, 0.35)' : 'rgba(255, 255, 255, 0.65)');
          shieldGrad.addColorStop(0.5, isWarning ? 'rgba(255, 170, 0, 0.50)' : hexToRgba(accentColor, 0.50));
          shieldGrad.addColorStop(1, isDark ? 'rgba(255, 255, 255, 0.35)' : 'rgba(255, 255, 255, 0.65)');
        } else if (isWarning) {
          // Vibrant warning state: pulsing amber/neon warning hue
          shieldGrad.addColorStop(0, `rgba(255, 80, 0, ${0.15 * warningPulse})`);
          shieldGrad.addColorStop(0.5, `rgba(255, 185, 0, ${0.40 * warningPulse})`);
          shieldGrad.addColorStop(1, `rgba(255, 80, 0, ${0.15 * warningPulse})`);
        } else if (isActive) {
          // Stable charged team color energy field
          const shieldAlpha = isDark ? (0.20 + hpRatio * 0.22) : (0.12 + hpRatio * 0.14);
          shieldGrad.addColorStop(0, hexToRgba(laneColor, shieldAlpha * 0.6));
          shieldGrad.addColorStop(0.5, hexToRgba(accentColor, shieldAlpha));
          shieldGrad.addColorStop(1, hexToRgba(laneColor, shieldAlpha * 0.6));
        } else {
          // Inactive gate: quiet, non-intrusive background slot
          if (isDark) {
            shieldGrad.addColorStop(0, 'rgba(10, 14, 24, 0.25)');
            shieldGrad.addColorStop(0.5, 'rgba(14, 20, 34, 0.25)');
            shieldGrad.addColorStop(1, 'rgba(10, 14, 24, 0.25)');
          } else {
            shieldGrad.addColorStop(0, 'rgba(241, 245, 249, 0.35)');
            shieldGrad.addColorStop(0.5, 'rgba(226, 232, 240, 0.35)');
            shieldGrad.addColorStop(1, 'rgba(241, 245, 249, 0.35)');
          }
        }
        ctx.fillStyle = shieldGrad;
        ctx.fillRect(fieldX + 2, tileY + 4, fieldW - 4, tileH - 8);

        if (isActive) {
          // Subtle horizontal energy scanlines (active gate only)
          ctx.strokeStyle = isWarning
            ? `rgba(255, 190, 0, ${0.12 * warningPulse})`
            : (isDark ? 'rgba(255, 255, 255, 0.08)' : hexToRgba(laneColor, 0.12));
          ctx.lineWidth = 1.0;
          for (let ly = tileY + 8; ly < tileY + tileH - 8; ly += 5) {
            ctx.beginPath();
            ctx.moveTo(fieldX + 4, ly);
            ctx.lineTo(fieldX + fieldW - 4, ly);
            ctx.stroke();
          }

          // 3. Dynamic Internal Shield Energy Excitation & Stress Field
          if (hpRatio < 0.85 && !cleanGate) {
            const stressAmount = Math.max(0, 1.0 - hpRatio);
            const stressAlpha = Math.min(0.85, stressAmount * 0.9);

            ctx.save();
            const stressGrad = ctx.createLinearGradient(fieldX, tileY, fieldX + fieldW, tileY);
            if (isWarning) {
              stressGrad.addColorStop(0, `rgba(255, 70, 0, ${stressAlpha * 0.35})`);
              stressGrad.addColorStop(0.5, `rgba(255, 180, 0, ${stressAlpha * 0.65})`);
              stressGrad.addColorStop(1, `rgba(255, 70, 0, ${stressAlpha * 0.35})`);
            } else {
              stressGrad.addColorStop(0, hexToRgba(laneColor, stressAlpha * 0.25));
              stressGrad.addColorStop(0.5, hexToRgba(accentColor, stressAlpha * (isDark ? 0.60 : 0.45)));
              stressGrad.addColorStop(1, hexToRgba(laneColor, stressAlpha * 0.25));
            }
            ctx.fillStyle = stressGrad;
            ctx.fillRect(fieldX + 2, tileY + 4, fieldW - 4, tileH - 8);
            ctx.restore();
          }
        }

        // Clean mode: remaining strength as a solid fill that shrinks toward the centre on every hit
        if (isActive && cleanGate) {
          const innerW = fieldW - 4;
          const fillW = innerW * hpRatio;
          const fx = fieldX + 2 + (innerW - fillW) / 2;
          const hpGrad = ctx.createLinearGradient(0, tileY + 4, 0, tileY + tileH - 4);
          const c1 = isWarning ? '#ffb020' : accentColor;
          const c2 = isWarning ? '#ff6a00' : laneColor;
          hpGrad.addColorStop(0, hexToRgba(c1, isDark ? 0.95 : 0.9));
          hpGrad.addColorStop(1, hexToRgba(c2, isDark ? 0.85 : 0.8));
          ctx.globalAlpha = isWarning ? warningPulse : 1;
          ctx.fillStyle = hpGrad;
          ctx.fillRect(fx, tileY + 4, fillW, tileH - 8);
          ctx.globalAlpha = 1;
          if (isHitFlash) {
            ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.35, tile.glowIntensity * 0.3)})`;
            ctx.fillRect(fieldX + 2, tileY + 4, innerW, tileH - 8);
          }
        }

        ctx.restore(); // end clip

        // 4. Sleek Internal Durability Gauge (Rendered ONLY on active gate to maintain clean hierarchy)
        if (isActive && !cleanGate) {
          const gaugePad = 16;
          const gaugeX = fieldX + gaugePad;
          const gaugeW = fieldW - (gaugePad * 2);
          const gaugeH = 4;
          const gaugeY = tileY + tileH - 8;

          // Gauge Track Backing
          ctx.fillStyle = isDark ? 'rgba(4, 7, 14, 0.85)' : 'rgba(15, 23, 42, 0.08)';
          ctx.beginPath();
          ctx.roundRect(gaugeX, gaugeY, gaugeW, gaugeH, 2);
          ctx.fill();
          ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(15, 23, 42, 0.10)';
          ctx.lineWidth = 0.8;
          ctx.stroke();

          // Luminous Gauge Fill
          if (hpRatio > 0.01) {
            const fillW = Math.max(3, gaugeW * hpRatio);
            const fillGrad = ctx.createLinearGradient(gaugeX, gaugeY, gaugeX + fillW, gaugeY);
            if (isWarning) {
              fillGrad.addColorStop(0, '#ff3d00');
              fillGrad.addColorStop(0.7, '#ff9100');
              fillGrad.addColorStop(1, '#ffd700');
            } else {
              fillGrad.addColorStop(0, laneColor);
              fillGrad.addColorStop(0.6, accentColor);
              fillGrad.addColorStop(1, '#ffffff');
            }
            ctx.fillStyle = fillGrad;
            ctx.beginPath();
            ctx.roundRect(gaugeX, gaugeY, fillW, gaugeH, 2);
            ctx.fill();

            // Leading Edge Energy Bead
            if (hpRatio > 0.05) {
              ctx.save();
              ctx.beginPath();
              ctx.arc(gaugeX + fillW, gaugeY + gaugeH / 2, 2.5, 0, Math.PI * 2);
              ctx.fillStyle = '#ffffff';
              ctx.shadowColor = isWarning ? '#ff9100' : accentColor;
              ctx.shadowBlur = 6;
              ctx.fill();
              ctx.restore();
            }
          }

          // Gauge Calibrated Tick Marks
          ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.22)' : 'rgba(15, 23, 42, 0.14)';
          ctx.lineWidth = 1.0;
          for (let t = 1; t <= 3; t++) {
            const tx = gaugeX + (gaugeW / 4) * t;
            ctx.beginPath();
            ctx.moveTo(tx, gaugeY - 1);
            ctx.lineTo(tx, gaugeY + gaugeH + 1);
            ctx.stroke();
          }
        }

        // 5. Crystalline Outer Frame & Top-Edge Specular Highlight
        ctx.beginPath();
        ctx.roundRect(fieldX, tileY + 2, fieldW, tileH - 4, 8);
        if (isDark) {
          ctx.strokeStyle = isHitFlash
            ? '#ffffff'
            : (isWarning
                ? `rgba(255, 140, 0, ${0.65 * warningPulse + 0.25})`
                : (isActive ? `rgba(255, 255, 255, 0.45)` : 'rgba(255, 255, 255, 0.08)'));
        } else {
          ctx.strokeStyle = isHitFlash
            ? '#ffffff'
            : (isWarning
                ? `rgba(234, 88, 12, ${0.75 * warningPulse + 0.25})`
                : (isActive ? hexToRgba(laneColor, 0.50) : (tileTok.inactiveBorder || 'rgba(15, 23, 42, 0.10)')));
        }
        ctx.lineWidth = isActive ? 1.5 : 0.8;
        if (isActive && (isActive || isWarning)) {
          ctx.shadowColor = isWarning ? '#ff5722' : laneColor;
          ctx.shadowBlur = (isWarning ? 12 : 8) * warningPulse;
        }
        ctx.stroke();
        ctx.shadowBlur = 0;

        // Top edge specular glass bevel
        ctx.beginPath();
        ctx.moveTo(fieldX + 8, tileY + 3.5);
        ctx.lineTo(fieldX + fieldW - 8, tileY + 3.5);
        ctx.strokeStyle = isDark
          ? (isActive ? 'rgba(255, 255, 255, 0.40)' : 'rgba(255, 255, 255, 0.10)')
          : (isActive ? 'rgba(255, 255, 255, 0.85)' : 'rgba(15, 23, 42, 0.06)');
        ctx.lineWidth = 1.0;
        ctx.stroke();

        // C. Central Kinetic Multiplier Capsule (Seamlessly Docked Arcade Core)
        // Short anticipation: micro-tension vibration and overload rim right before breakthrough
        const isCritical = isActive && (hpRatio < 0.30 || tile.currentHP <= 3);
        const tensionJitterX = isCritical ? Math.sin(engine.simTime * 55) * 1.6 : 0;
        const tensionJitterY = isCritical ? Math.cos(engine.simTime * 55) * 0.8 : 0;

        const coreW = 108;
        const coreH = tileH + 8;
        const coreX = tileX + (tileW - coreW) / 2 + tensionJitterX;
        const coreY = tile.y - coreH / 2 + tensionJitterY;
        const pulse = isCritical ? (Math.sin(engine.simTime * 14) * 0.25 + 0.85) : (Math.sin(engine.simTime * 6.5) * 0.12 + 0.88);

        ctx.beginPath();
        ctx.roundRect(coreX, coreY, coreW, coreH, coreH / 2);
        const coreGrad = ctx.createLinearGradient(coreX, coreY, coreX, coreY + coreH);
        const isTriggerActive = (tile.triggerPulse && tile.triggerPulse > 0.05);
        if (tile.triggerPulse) tile.triggerPulse *= 0.90;

        // Theme-tokenized core gradient stops
        const cStops = (isCritical || isTriggerActive || tile.glowIntensity > 0.25)
          ? (gateTok.coreGradCritical || gateTok.coreGrad)
          : gateTok.coreGrad;
        if (cStops && cStops.length >= 2) {
          if (cStops.length === 2) {
            coreGrad.addColorStop(0, cStops[0]);
            coreGrad.addColorStop(1, cStops[1]);
          } else {
            coreGrad.addColorStop(0, cStops[0]);
            coreGrad.addColorStop(0.5, cStops[1]);
            coreGrad.addColorStop(1, cStops[2]);
          }
        } else if (isDark) {
          coreGrad.addColorStop(0, isActive ? '#161d30' : '#0c101a');
          coreGrad.addColorStop(1, isActive ? '#070a12' : '#05070d');
        } else {
          coreGrad.addColorStop(0, isActive ? '#1e293b' : '#f1f5f9');
          coreGrad.addColorStop(1, isActive ? '#020617' : '#cbd5e1');
        }
        ctx.fillStyle = coreGrad;
        ctx.fill();

        // High-luminance neon border rim (active only; hot white/gold anticipation overload)
        if (isDark) {
          ctx.strokeStyle = (isCritical || isTriggerActive || tile.glowIntensity > 0.2)
            ? '#ffffff'
            : (isActive ? accentColor : 'rgba(255, 255, 255, 0.10)');
        } else {
          ctx.strokeStyle = (isCritical || isTriggerActive || tile.glowIntensity > 0.2)
            ? '#ffffff'
            : (isActive ? accentColor : 'rgba(15, 23, 42, 0.12)');
        }
        ctx.lineWidth = (isCritical || isTriggerActive) ? 2.4 : (isActive ? 2.0 : 1.0);
        if (isActive && (isActive || isTriggerActive || isCritical)) {
          ctx.shadowColor = (isCritical || isTriggerActive || tile.glowIntensity > 0.2) ? '#ffffff' : laneColor;
          ctx.shadowBlur = (isCritical ? 16 : (isTriggerActive ? 18 : 10)) * pulse;
        }
        ctx.stroke();
        ctx.shadowBlur = 0;

        // Crisp Multiplier Rule Label with dark backdrop contrast
        let displayLabel = tile.label;
        if (engine.config.isMathShowdown || tile.targetNumber !== undefined) {
          displayLabel = Math.ceil(tile.currentHP).toLocaleString();
        } else if (displayLabel && (displayLabel.includes('=') || displayLabel.includes('^'))) {
          displayLabel = Math.ceil(tile.currentHP).toLocaleString();
        }
        const effSym = tile.type === 'multiply' ? '×' : tile.type === 'subtract' ? '−' : tile.type === 'divide' ? '÷' : '+';
        const effectText = (tile.label && /^[×x+\-−÷]/.test(tile.label)) ? tile.label.replace(/^x/, '×') : `${effSym}${tile.value}`;
        if (cleanGate) displayLabel = effectText;

        ctx.font = cleanGate
          ? (isActive ? '950 31px "Inter", "Segoe UI", sans-serif' : '850 25px "Inter", "Segoe UI", sans-serif')
          : (isActive ? '950 24px "Inter", "Segoe UI", sans-serif' : '800 20px "Inter", "Segoe UI", sans-serif');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        ctx.save();
        if (cleanGate && !isActive) {
          ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.62)' : '#475569';
        } else if (isActive) {
          ctx.shadowColor = 'rgba(0, 0, 0, 0.95)';
          ctx.shadowBlur = 8;
          ctx.shadowOffsetY = 1;
          ctx.fillStyle = '#ffffff';
        } else {
          if (isDark) {
            ctx.shadowColor = 'rgba(0, 0, 0, 0.95)';
            ctx.shadowBlur = 4;
            ctx.shadowOffsetY = 1;
            ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
          } else {
            ctx.fillStyle = tileTok.inactiveLabel || '#64748b';
          }
        }
        ctx.fillText(displayLabel, tileX + tileW / 2, tile.y);
        ctx.restore();

        // Gate effect tag (what breaking this level gives: ×2, +8 …) left of the HP capsule.
        // Skipped for math-showdown tiles, whose numbers are targets rather than effects.
        if (!engine.config.isMathShowdown && !cleanGate) {
          const opText = effectText;
          const tagX = tileX + (tileW - coreW) / 4;
          ctx.save();
          ctx.font = isActive ? `900 26px "Inter", "Segoe UI", sans-serif` : `800 21px "Inter", "Segoe UI", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.lineWidth = 5;
          ctx.lineJoin = 'round';
          ctx.strokeStyle = isDark ? 'rgba(5, 8, 16, 0.85)' : 'rgba(255, 255, 255, 0.9)';
          ctx.fillStyle = isActive ? (accentColor || laneColor) : (isDark ? 'rgba(255, 255, 255, 0.52)' : (tileTok.inactiveLabel || '#64748b'));
          ctx.strokeText(opText, tagX, tile.y + 1);
          ctx.fillText(opText, tagX, tile.y + 1);
          ctx.restore();
        }

        // D. Attached Collision Kinetic Feedback
        if (tile.recentImpacts && tile.recentImpacts.length > 0) {
          for (const imp of tile.recentImpacts) {
            const age = engine.simTime - imp.time;
            if (age < 0.12) {
              const p = age / 0.12;
              const alpha = (1 - p) * imp.intensity;

              ctx.save();
              // Horizontal top surface kinetic energy pulse
              ctx.beginPath();
              const ripW = 14 * (1 - p);
              ctx.moveTo(Math.max(fieldX + 2, imp.x - ripW), tileY + 2);
              ctx.lineTo(Math.min(fieldX + fieldW - 2, imp.x + ripW), tileY + 2);
              ctx.strokeStyle = `rgba(255, 255, 255, ${alpha * 0.90})`;
              ctx.lineWidth = 1.8 * (1 - p);
              ctx.shadowColor = accentColor;
              ctx.shadowBlur = 6;
              ctx.stroke();

              // Tight kinetic impact starburst at contact point
              const starSize = 4.0 * (1 - p);
              ctx.beginPath();
              ctx.moveTo(imp.x - starSize, imp.y);
              ctx.lineTo(imp.x + starSize, imp.y);
              ctx.moveTo(imp.x, imp.y - starSize);
              ctx.lineTo(imp.x, imp.y + starSize);
              ctx.strokeStyle = `rgba(255, 255, 255, ${alpha * 0.95})`;
              ctx.lineWidth = 1.2;
              ctx.shadowColor = '#ffffff';
              ctx.shadowBlur = 8;
              ctx.stroke();

              // Core contact spark
              ctx.beginPath();
              ctx.arc(imp.x, imp.y, 2.0 * (1 - p), 0, Math.PI * 2);
              ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
              ctx.fill();
              ctx.restore();
            }
          }
        }

      } else {
        // --- HIGH-SPEED LINEAR SEAM DISCHARGE & CLEAN OPEN GATEWAY ---
        if (tile.shatterTime !== undefined && (engine.simTime - tile.shatterTime < 0.11)) {
          const sAge = engine.simTime - tile.shatterTime;
          const p = sAge / 0.11;
          const alpha = 1.0 - p;
          const centerX = tileX + tileW / 2;
          const centerY = tile.y;

          ctx.save();

          // 1. Horizontal Linear Seam Plasma Discharge
          const seamW = tileW - 32;
          const seamX = tileX + 16;
          const seamGrad = ctx.createLinearGradient(seamX, centerY, seamX + seamW, centerY);
          seamGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
          seamGrad.addColorStop(0.2, hexToRgba(laneColor, alpha * (isDark ? 0.75 : 0.85)));
          seamGrad.addColorStop(0.5, `rgba(255, 255, 255, ${alpha * 0.95})`);
          seamGrad.addColorStop(0.8, hexToRgba(laneColor, alpha * (isDark ? 0.75 : 0.85)));
          seamGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');

          ctx.beginPath();
          ctx.moveTo(seamX, centerY);
          ctx.lineTo(seamX + seamW, centerY);
          ctx.strokeStyle = seamGrad;
          ctx.lineWidth = 3.2 * (1 - p);
          ctx.shadowColor = accentColor;
          ctx.shadowBlur = 12;
          ctx.stroke();

          // Secondary hairline core fracture
          ctx.beginPath();
          ctx.moveTo(seamX + 20, centerY);
          ctx.lineTo(seamX + seamW - 20, centerY);
          ctx.strokeStyle = `rgba(255, 255, 255, ${alpha * 0.95})`;
          ctx.lineWidth = 1.2 * (1 - p);
          ctx.shadowBlur = 0;
          ctx.stroke();

          // 2. Compact Trigger Core Starburst
          if (sAge < 0.08) {
            const pCore = sAge / 0.08;
            const coreAlpha = 1.0 - pCore;
            const coreR = 4 + (1 - Math.pow(1 - pCore, 2)) * 8;

            ctx.beginPath();
            ctx.arc(centerX, centerY, coreR, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(255, 255, 255, ${coreAlpha * 0.9})`;
            ctx.shadowColor = accentColor;
            ctx.shadowBlur = 10;
            ctx.fill();

            const flareLen = (1 - pCore) * 18;
            ctx.beginPath();
            ctx.moveTo(centerX - flareLen, centerY);
            ctx.lineTo(centerX + flareLen, centerY);
            ctx.moveTo(centerX, centerY - flareLen * 0.45);
            ctx.lineTo(centerX, centerY + flareLen * 0.45);
            ctx.strokeStyle = `rgba(255, 255, 255, ${coreAlpha * 0.95})`;
            ctx.lineWidth = 1.4 * (1 - pCore);
            ctx.stroke();
          }

          ctx.restore();
        }

        // Open threshold with clean dotted energy line and cleared portal notches
        ctx.strokeStyle = isDark ? hexToRgba(laneColor, 0.22) : hexToRgba(laneColor, 0.40);
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 6]);
        ctx.beginPath();
        ctx.moveTo(tileX + 16, tile.y);
        ctx.lineTo(tileX + tileW - 16, tile.y);
        ctx.stroke();
        ctx.setLineDash([]);

        // Cleared gateway mounting pylons with persistent team illumination
        ctx.strokeStyle = laneColor;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(tileX, tileY + 4); ctx.lineTo(tileX + 14, tileY + 4);
        ctx.moveTo(tileX, tileY + tileH - 4); ctx.lineTo(tileX + 14, tileY + tileH - 4);
        ctx.moveTo(tileX + tileW, tileY + 4); ctx.lineTo(tileX + tileW - 14, tileY + 4);
        ctx.moveTo(tileX + tileW, tileY + tileH - 4); ctx.lineTo(tileX + tileW - 14, tileY + tileH - 4);
        ctx.stroke();
      }

      ctx.restore();
    }
  }
}

if (typeof window !== 'undefined') {
  window.drawObstaclesAndTiles = drawObstaclesAndTiles;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { drawObstaclesAndTiles };
}
