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

  if (isDark) {
    // Contact shadow
    pCtx.beginPath();
    pCtx.arc(cx, cy + 2, r, 0, Math.PI * 2);
    pCtx.fillStyle = isCurrentChamber ? 'rgba(0, 0, 0, 0.40)' : 'rgba(0, 0, 0, 0.18)';
    pCtx.fill();

    // Peg Shading
    pCtx.beginPath();
    pCtx.arc(cx, cy, r, 0, Math.PI * 2);
    const pegGrad = pCtx.createRadialGradient(cx - r * 0.35, cy - r * 0.35, 1, cx, cy, r);
    if (isCurrentChamber) {
      pegGrad.addColorStop(0, '#ffffff');
      pegGrad.addColorStop(0.28, '#e2e8f0');
      pegGrad.addColorStop(0.70, '#94a3b8');
      pegGrad.addColorStop(1, '#475569');
    } else if (isClearedChamber) {
      pegGrad.addColorStop(0, '#94a3b8');
      pegGrad.addColorStop(0.40, '#475569');
      pegGrad.addColorStop(1, '#1e293b');
    } else {
      pegGrad.addColorStop(0, '#475569');
      pegGrad.addColorStop(0.50, '#334155');
      pegGrad.addColorStop(1, '#0f172a');
    }
    pCtx.fillStyle = pegGrad;
    pCtx.fill();

    // Outer rim
    pCtx.strokeStyle = isCurrentChamber ? 'rgba(255, 255, 255, 0.35)' : 'rgba(255, 255, 255, 0.08)';
    pCtx.lineWidth = isCurrentChamber ? 1.0 : 0.6;
    pCtx.stroke();
  } else {
    // Light theme peg shading:
    // Active pegs are crisp, tactile 3D metallic chrome steel with specular highlight.
    // Upcoming pegs are soft, quiet platinum (NOT black dots!).
    // Cleared pegs are subdued receding slate.
    const shadowAlpha = isCurrentChamber ? 0.22 : (isClearedChamber ? 0.04 : 0.06);
    pCtx.beginPath();
    pCtx.arc(cx, cy + 2, r, 0, Math.PI * 2);
    pCtx.fillStyle = `rgba(15, 23, 42, ${shadowAlpha})`;
    pCtx.fill();

    pCtx.beginPath();
    pCtx.arc(cx, cy, r, 0, Math.PI * 2);
    const pegGrad = pCtx.createRadialGradient(cx - r * 0.35, cy - r * 0.35, 1, cx, cy, r);
    if (isCurrentChamber) {
      // Crisp 3D chrome pin on light playfield
      pegGrad.addColorStop(0, '#ffffff');
      pegGrad.addColorStop(0.25, '#e2e8f0');
      pegGrad.addColorStop(0.65, '#64748b');
      pegGrad.addColorStop(1, '#334155');
    } else if (isClearedChamber) {
      // Quiet passed chamber
      pegGrad.addColorStop(0, '#f8fafc');
      pegGrad.addColorStop(0.50, '#e2e8f0');
      pegGrad.addColorStop(1, '#cbd5e1');
    } else {
      // Quiet upcoming chamber - soft, non-dominating platinum
      pegGrad.addColorStop(0, '#f1f5f9');
      pegGrad.addColorStop(0.45, '#e2e8f0');
      pegGrad.addColorStop(0.85, '#cbd5e1');
      pegGrad.addColorStop(1, '#94a3b8');
    }
    pCtx.fillStyle = pegGrad;
    pCtx.fill();

    pCtx.strokeStyle = isCurrentChamber
      ? 'rgba(15, 23, 42, 0.30)'
      : (isClearedChamber ? 'rgba(203, 213, 225, 0.45)' : 'rgba(148, 163, 184, 0.35)');
    pCtx.lineWidth = isCurrentChamber ? 1.0 : 0.6;
    pCtx.stroke();
  }

  cached = { canvas: spriteCanvas, cx, cy };
  renderer._pegSpriteCache.set(key, cached);
  return cached;
}

function isDefaultThemeColor(color) {
  if (!color) return true;
  const c = color.toLowerCase();
  return c === '#cb72ff' || c === '#c084fc' || c === '#79ef43' || c === '#4ade80' || c === '#7e22ce' || c === '#15803d' || c === '#7c3aed' || c === '#059669';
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

      // Subtle contact shadow
      const shadowAlpha = isDark
        ? (isCurrentChamber ? 0.40 : 0.18)
        : (isCurrentChamber ? 0.22 : (isClearedChamber ? 0.04 : 0.06));
      ctx.beginPath();
      ctx.arc(peg.x, peg.y + 2, r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${isDark ? '0, 0, 0' : '15, 23, 42'}, ${shadowAlpha})`;
      ctx.fill();

      // Peg Shading (Crisp chrome for active chamber, subdued for cleared, quiet dark for upcoming)
      ctx.beginPath();
      ctx.arc(peg.x, peg.y, r, 0, Math.PI * 2);
      const pegGrad = ctx.createRadialGradient(peg.x - r * 0.35, peg.y - r * 0.35, 1, peg.x, peg.y, r);
      if (peg.glow > 0.05) {
        pegGrad.addColorStop(0, '#ffffff');
        pegGrad.addColorStop(0.4, '#ffffff');
        pegGrad.addColorStop(1, laneColor);
      } else if (isDark) {
        if (isCurrentChamber) {
          pegGrad.addColorStop(0, '#ffffff');
          pegGrad.addColorStop(0.28, '#e2e8f0');
          pegGrad.addColorStop(0.70, '#94a3b8');
          pegGrad.addColorStop(1, '#475569');
        } else if (isClearedChamber) {
          pegGrad.addColorStop(0, '#94a3b8');
          pegGrad.addColorStop(0.40, '#475569');
          pegGrad.addColorStop(1, '#1e293b');
        } else {
          pegGrad.addColorStop(0, '#475569');
          pegGrad.addColorStop(0.50, '#334155');
          pegGrad.addColorStop(1, '#0f172a');
        }
      } else {
        if (isCurrentChamber) {
          pegGrad.addColorStop(0, '#ffffff');
          pegGrad.addColorStop(0.25, '#e2e8f0');
          pegGrad.addColorStop(0.65, '#64748b');
          pegGrad.addColorStop(1, '#334155');
        } else if (isClearedChamber) {
          pegGrad.addColorStop(0, '#f8fafc');
          pegGrad.addColorStop(0.50, '#e2e8f0');
          pegGrad.addColorStop(1, '#cbd5e1');
        } else {
          pegGrad.addColorStop(0, '#f1f5f9');
          pegGrad.addColorStop(0.45, '#e2e8f0');
          pegGrad.addColorStop(0.85, '#cbd5e1');
          pegGrad.addColorStop(1, '#94a3b8');
        }
      }
      ctx.fillStyle = pegGrad;
      ctx.fill();

      // Outer rim
      ctx.strokeStyle = peg.glow > 0.05
        ? '#ffffff'
        : (isDark
            ? (isCurrentChamber ? 'rgba(255, 255, 255, 0.35)' : 'rgba(255, 255, 255, 0.08)')
            : (isCurrentChamber ? 'rgba(15, 23, 42, 0.30)' : (isClearedChamber ? 'rgba(203, 213, 225, 0.45)' : 'rgba(148, 163, 184, 0.35)')));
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

      if (tile.intact) {
        // A. Metallic Anchor Pylons on Lane Walls (Subdued on inactive gates)
        const pylonW = 18;
        if (isDark) {
          ctx.fillStyle = isActive ? '#181e2e' : '#0c101a';
          ctx.strokeStyle = isActive ? 'rgba(255, 255, 255, 0.22)' : 'rgba(255, 255, 255, 0.06)';
        } else {
          ctx.fillStyle = isActive ? '#e2e8f0' : (tileTok.pylonBg || '#f1f5f9');
          ctx.strokeStyle = isActive ? 'rgba(15, 23, 42, 0.20)' : (tileTok.pylonBorder || 'rgba(15, 23, 42, 0.08)');
        }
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
        ctx.fillStyle = isDark
          ? (isActive ? '#181e2e' : '#0c101a')
          : (isActive ? '#e2e8f0' : (tileTok.pylonBg || '#f1f5f9'));
        ctx.strokeStyle = isDark
          ? (isActive ? 'rgba(255, 255, 255, 0.22)' : 'rgba(255, 255, 255, 0.06)')
          : (isActive ? 'rgba(15, 23, 42, 0.20)' : (tileTok.pylonBorder || 'rgba(15, 23, 42, 0.08)'));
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
        if (isDark) {
          bodyGrad.addColorStop(0, '#0c111e');
          bodyGrad.addColorStop(0.5, '#131b2e');
          bodyGrad.addColorStop(1, '#090d18');
        } else {
          if (isActive) {
            bodyGrad.addColorStop(0, '#ffffff');
            bodyGrad.addColorStop(0.5, '#f8fafc');
            bodyGrad.addColorStop(1, '#f1f5f9');
          } else {
            bodyGrad.addColorStop(0, '#f8fafc');
            bodyGrad.addColorStop(0.5, '#f1f5f9');
            bodyGrad.addColorStop(1, '#edf2f7');
          }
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
        if (isHitFlash) {
          shieldGrad.addColorStop(0, isDark ? 'rgba(255, 255, 255, 0.35)' : 'rgba(255, 255, 255, 0.65)');
          shieldGrad.addColorStop(0.5, isWarning ? 'rgba(255, 170, 0, 0.50)' : `${accentColor}80`);
          shieldGrad.addColorStop(1, isDark ? 'rgba(255, 255, 255, 0.35)' : 'rgba(255, 255, 255, 0.65)');
        } else if (isWarning) {
          // Vibrant warning state: pulsing amber/neon warning hue
          shieldGrad.addColorStop(0, `rgba(255, 80, 0, ${0.15 * warningPulse})`);
          shieldGrad.addColorStop(0.5, `rgba(255, 185, 0, ${0.40 * warningPulse})`);
          shieldGrad.addColorStop(1, `rgba(255, 80, 0, ${0.15 * warningPulse})`);
        } else if (isActive) {
          // Stable charged team color energy field
          if (isDark) {
            const shieldAlpha = 0.20 + hpRatio * 0.22;
            shieldGrad.addColorStop(0, `rgba(${side === 'left' ? '203,114,255' : '121,239,67'}, ${shieldAlpha * 0.6})`);
            shieldGrad.addColorStop(0.5, `rgba(${side === 'left' ? '245,154,255' : '178,255,138'}, ${shieldAlpha})`);
            shieldGrad.addColorStop(1, `rgba(${side === 'left' ? '203,114,255' : '121,239,67'}, ${shieldAlpha * 0.6})`);
          } else {
            const shieldAlpha = 0.12 + hpRatio * 0.14;
            shieldGrad.addColorStop(0, `${laneColor}18`);
            shieldGrad.addColorStop(0.5, `${accentColor}${Math.round(shieldAlpha * 255).toString(16).padStart(2, '0')}`);
            shieldGrad.addColorStop(1, `${laneColor}18`);
          }
        } else {
          // Inactive gate: quiet, non-intrusive background slot
          if (isDark) {
            shieldGrad.addColorStop(0, 'rgba(12, 17, 28, 0.35)');
            shieldGrad.addColorStop(0.5, 'rgba(18, 25, 42, 0.35)');
            shieldGrad.addColorStop(1, 'rgba(12, 17, 28, 0.35)');
          } else {
            shieldGrad.addColorStop(0, 'rgba(241, 245, 249, 0.45)');
            shieldGrad.addColorStop(0.5, 'rgba(226, 232, 240, 0.45)');
            shieldGrad.addColorStop(1, 'rgba(241, 245, 249, 0.45)');
          }
        }
        ctx.fillStyle = shieldGrad;
        ctx.fillRect(fieldX + 2, tileY + 4, fieldW - 4, tileH - 8);

        if (isActive) {
          // Subtle horizontal energy scanlines (active gate only)
          ctx.strokeStyle = isWarning
            ? `rgba(255, 190, 0, ${0.12 * warningPulse})`
            : (isDark ? 'rgba(255, 255, 255, 0.08)' : `${laneColor}20`);
          ctx.lineWidth = 1.0;
          for (let ly = tileY + 8; ly < tileY + tileH - 8; ly += 5) {
            ctx.beginPath();
            ctx.moveTo(fieldX + 4, ly);
            ctx.lineTo(fieldX + fieldW - 4, ly);
            ctx.stroke();
          }

          // 3. Dynamic Internal Shield Energy Excitation & Stress Field
          if (hpRatio < 0.85) {
            const stressAmount = Math.max(0, 1.0 - hpRatio);
            const stressAlpha = Math.min(0.85, stressAmount * 0.9);

            ctx.save();
            const stressGrad = ctx.createLinearGradient(fieldX, tileY, fieldX + fieldW, tileY);
            if (isWarning) {
              stressGrad.addColorStop(0, `rgba(255, 70, 0, ${stressAlpha * 0.35})`);
              stressGrad.addColorStop(0.5, `rgba(255, 180, 0, ${stressAlpha * 0.65})`);
              stressGrad.addColorStop(1, `rgba(255, 70, 0, ${stressAlpha * 0.35})`);
            } else if (isDark) {
              stressGrad.addColorStop(0, `rgba(${side === 'left' ? '203,114,255' : '121,239,67'}, ${stressAlpha * 0.25})`);
              stressGrad.addColorStop(0.5, `rgba(255, 255, 255, ${stressAlpha * 0.45})`);
              stressGrad.addColorStop(1, `rgba(${side === 'left' ? '203,114,255' : '121,239,67'}, ${stressAlpha * 0.25})`);
            } else {
              stressGrad.addColorStop(0, `${laneColor}25`);
              stressGrad.addColorStop(0.5, `${accentColor}${Math.round(stressAlpha * 180).toString(16).padStart(2, '0')}`);
              stressGrad.addColorStop(1, `${laneColor}25`);
            }
            ctx.fillStyle = stressGrad;
            ctx.fillRect(fieldX + 2, tileY + 4, fieldW - 4, tileH - 8);
            ctx.restore();
          }
        }

        ctx.restore(); // end clip

        // 4. Sleek Internal Durability Gauge (Rendered ONLY on active gate to maintain clean hierarchy)
        if (isActive) {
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
                : (isActive ? `${laneColor}80` : (tileTok.inactiveBorder || 'rgba(15, 23, 42, 0.10)')));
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

        if (isDark) {
          if (isCritical || isTriggerActive || tile.glowIntensity > 0.25) {
            coreGrad.addColorStop(0, '#222b44');
            coreGrad.addColorStop(0.5, '#141c2e');
            coreGrad.addColorStop(1, '#0b0f1a');
          } else if (isActive) {
            coreGrad.addColorStop(0, '#161d30');
            coreGrad.addColorStop(0.5, '#0e1322');
            coreGrad.addColorStop(1, '#070a12');
          } else {
            coreGrad.addColorStop(0, '#0c101a');
            coreGrad.addColorStop(1, '#05070d');
          }
        } else {
          // Light theme core capsule:
          // Active: high-contrast dark crystal core so white HP text is 100% razor-sharp!
          // Inactive: quiet recessed slate pill
          if (isCritical || isTriggerActive || tile.glowIntensity > 0.25) {
            coreGrad.addColorStop(0, '#1e293b');
            coreGrad.addColorStop(0.5, '#0f172a');
            coreGrad.addColorStop(1, '#020617');
          } else if (isActive) {
            coreGrad.addColorStop(0, '#1e293b');
            coreGrad.addColorStop(0.5, '#0f172a');
            coreGrad.addColorStop(1, '#020617');
          } else {
            coreGrad.addColorStop(0, '#f1f5f9');
            coreGrad.addColorStop(0.5, '#e2e8f0');
            coreGrad.addColorStop(1, '#cbd5e1');
          }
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

        ctx.font = isActive ? '950 24px "Inter", "Segoe UI", sans-serif' : '800 20px "Inter", "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        ctx.save();
        if (isActive) {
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
        const teamRgb = side === 'left' ? '124, 58, 237' : '5, 150, 105';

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
          seamGrad.addColorStop(0.2, isDark ? `rgba(${side === 'left' ? '203,114,255' : '121,239,67'}, ${alpha * 0.75})` : `${accentColor}${Math.round(alpha * 190).toString(16).padStart(2, '0')}`);
          seamGrad.addColorStop(0.5, `rgba(255, 255, 255, ${alpha * 0.95})`);
          seamGrad.addColorStop(0.8, isDark ? `rgba(${side === 'left' ? '203,114,255' : '121,239,67'}, ${alpha * 0.75})` : `${accentColor}${Math.round(alpha * 190).toString(16).padStart(2, '0')}`);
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
        if (isDark) {
          ctx.strokeStyle = `rgba(${side === 'left' ? '203, 114, 255' : '121, 239, 67'}, 0.22)`;
        } else {
          ctx.strokeStyle = `${laneColor}40`;
        }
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
