// Multiplying Ball Race - Track & Chamber Rendering Layer
// Renders arena lane chassis, dynamic leadership spotlight, active chamber highlights, and borders.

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

// Opaque light tint: `amount` of the colour over white
function tintOnWhite(hex, amount) {
  const c = String(hex || '').replace('#', '');
  const ch = (i) => Math.round(255 + ((parseInt(c.slice(i, i + 2), 16) || 0) - 255) * amount);
  return `rgb(${ch(0)}, ${ch(2)}, ${ch(4)})`;
}

function drawTracks(renderer, engine) {
  const ctx = renderer.ctx;
  const topY = engine.topY;
  const bottomY = engine.bottomY;
  const trackH = bottomY - topY;
  const tok = renderer.getThemeTokens();
  const isDark = renderer.isDark ?? true;

  for (const side of ['left', 'right']) {
    const lane = engine.lanes[side];
    const otherSide = side === 'left' ? 'right' : 'left';
    const otherLane = engine.lanes[otherSide];
    const baseTok = tok.lanes[side] || tok.lanes.left;
    const isCustom = !isDefaultThemeColor(lane.color);
    const laneTok = {
      ...baseTok,
      color: isCustom ? lane.color : baseTok.color,
      accentColor: isCustom ? (lane.accentColor || lane.color) : baseTok.accentColor,
      borderColor: isCustom ? hexToRgba(lane.color, 0.35) : baseTok.borderColor,
      glowColor: isCustom ? (lane.glowColor || hexToRgba(lane.color, 0.25)) : baseTok.glowColor,
      // Custom team colours get their own tints (theme tints are purple/green)
      trackBgLeader: (isCustom && !isDark) ? tintOnWhite(lane.color, 0.06) : baseTok.trackBgLeader,
      subtleBg: isCustom ? hexToRgba(lane.color, isDark ? 0.05 : 0.06)
        : (baseTok.subtleBg || (isDark ? 'rgba(255, 255, 255, 0.04)' : 'rgba(15, 23, 42, 0.03)'))
    };
    const isLeader = renderer.checkRaceLeader(lane, otherLane);
    const isWinner = engine.winner && engine.winner.side === side;

    ctx.save();

    const visualTopY = 196;
    const visualBottomY = 1785;
    const visualTrackH = visualBottomY - visualTopY;

    // Solid tournament arena chassis with soft elevation depth in light theme
    if (!isDark) {
      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.07)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 4;
      ctx.beginPath();
      ctx.roundRect(lane.minX, visualTopY, lane.width, visualTrackH, 18);
      ctx.fillStyle = isLeader ? laneTok.trackBgLeader : laneTok.trackBg;
      ctx.fill();
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.roundRect(lane.minX, visualTopY, lane.width, visualTrackH, 18);
      ctx.fillStyle = isLeader ? laneTok.trackBgLeader : laneTok.trackBg;
      ctx.fill();
    }

    // Top intake hopper guide (from visualTopY down to ball spawn chamber)
    ctx.save();
    const hopperGrad = ctx.createLinearGradient(lane.minX, visualTopY, lane.minX, topY);
    hopperGrad.addColorStop(0, isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(15, 23, 42, 0.035)');
    hopperGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = hopperGrad;
    ctx.fillRect(lane.minX + 4, visualTopY, lane.width - 8, topY - visualTopY);

    // Intake funnel guides with immediate team identity
    ctx.strokeStyle = laneTok.color;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(lane.minX + 18, visualTopY + 12);
    ctx.lineTo(lane.minX + 44, topY - 8);
    ctx.moveTo(lane.maxX - 18, visualTopY + 12);
    ctx.lineTo(lane.maxX - 44, topY - 8);
    ctx.stroke();

    // Dynamic Opening Release (t < 0.35s): High-speed shutter launch
    const simT = engine.simTime;
    if (simT < 0.35) {
      const openRatio = Math.min(1.0, simT / 0.25);
      const gateSlideW = (lane.width * 0.45) * openRatio;
      const gateY = topY + 12;

      // Sliding release gates
      ctx.fillStyle = isDark ? '#182032' : '#f1f5f9';
      ctx.strokeStyle = laneTok.color;
      ctx.lineWidth = 1.2;

      const leftHalfW = (lane.width / 2 - 12) - gateSlideW;
      if (leftHalfW > 2) {
        ctx.fillRect(lane.minX + 12, gateY - 3, leftHalfW, 6);
        ctx.strokeRect(lane.minX + 12, gateY - 3, leftHalfW, 6);
      }
      const rightStartX = lane.minX + lane.width / 2 + gateSlideW;
      const rightHalfW = (lane.maxX - 12) - rightStartX;
      if (rightHalfW > 2) {
        ctx.fillRect(rightStartX, gateY - 3, rightHalfW, 6);
        ctx.strokeRect(rightStartX, gateY - 3, rightHalfW, 6);
      }

      // Initial release energy flash
      if (simT < 0.20) {
        const flashAlpha = 1.0 - (simT / 0.20);
        ctx.strokeStyle = isDark
          ? `rgba(255, 255, 255, ${flashAlpha * 0.75})`
          : `rgba(255, 255, 255, ${flashAlpha * 0.90})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(lane.minX + 24, gateY);
        ctx.lineTo(lane.maxX - 24, gateY);
        ctx.stroke();
      }
    }
    ctx.restore();

    // Active Chamber Spotlight: guide visual attention directly to current breakthrough zone
    const numStages = lane.tiles.length;
    const stageHeight = trackH / (numStages + 1);
    if (!isWinner && lane.currentTier < numStages) {
      const activeTileY = topY + (lane.currentTier + 1) * stageHeight;
      const chamberY = activeTileY - stageHeight;
      const spotlightGrad = ctx.createLinearGradient(lane.minX, chamberY, lane.minX, activeTileY);
      spotlightGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
      spotlightGrad.addColorStop(0.5, isLeader
        ? (isDark ? 'rgba(255, 255, 255, 0.04)' : laneTok.subtleBg)
        : (isDark ? 'rgba(255, 255, 255, 0.02)' : 'rgba(15, 23, 42, 0.015)'));
      spotlightGrad.addColorStop(1, isLeader
        ? (isDark ? 'rgba(255, 255, 255, 0.06)' : laneTok.glowColor)
        : (isDark ? 'rgba(255, 255, 255, 0.03)' : 'rgba(15, 23, 42, 0.025)'));
      ctx.fillStyle = spotlightGrad;
      ctx.fillRect(lane.minX + 4, chamberY, lane.width - 8, stageHeight);
    }

    // Refined lane border emphasis: explicitly re-path the chassis perimeter
    ctx.beginPath();
    ctx.roundRect(lane.minX, visualTopY, lane.width, visualTrackH, 18);
    if (isWinner) {
      ctx.strokeStyle = tok.celebration.gold;
      ctx.lineWidth = 2.0;
      ctx.shadowColor = tok.celebration.gold;
      ctx.shadowBlur = 4;
    } else if (isLeader || lane.scoreScale > 1.08) {
      ctx.strokeStyle = laneTok.color;
      ctx.lineWidth = 2.0;
      ctx.shadowColor = laneTok.color;
      ctx.shadowBlur = isDark ? 6 : 4;
    } else {
      ctx.strokeStyle = laneTok.borderColor;
      ctx.lineWidth = 1.4;
      ctx.shadowBlur = 0;
    }
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Top accent line in team color
    ctx.beginPath();
    ctx.roundRect(lane.minX + 2, visualTopY + 2, lane.width - 4, 4, 2);
    ctx.fillStyle = isWinner ? tok.celebration.gold : laneTok.color;
    ctx.fill();

    // Subtle horizontal chamber guides
    ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.035)' : 'rgba(15, 23, 42, 0.05)';
    ctx.lineWidth = 1;
    for (let s = 1; s <= numStages; s++) {
      const lineY = topY + s * stageHeight;
      ctx.beginPath();
      ctx.moveTo(lane.minX + 8, lineY);
      ctx.lineTo(lane.maxX - 8, lineY);
      ctx.stroke();
    }

    ctx.restore();
  }
}

if (typeof window !== 'undefined') {
  window.drawTracks = drawTracks;
  window.isDefaultThemeColor = isDefaultThemeColor;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { drawTracks, isDefaultThemeColor };
}
