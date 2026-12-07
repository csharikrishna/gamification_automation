// Multiplying Ball Race - Background Rendering Layer
// Renders tournament chassis background gradient, ambient floor glows, and micro grid texture.

// Team-coloured ambient glow when lanes carry custom colours (theme defaults otherwise)
function bgAmbient(hex, alpha, fallback) {
  if (!hex || typeof hex !== 'string' || hex[0] !== '#' || hex.length < 7) return fallback;
  const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function renderBackgroundContent(targetCtx, w, h, tok, laneColors = null) {
  // Rich tournament chassis background
  const bgGrad = targetCtx.createLinearGradient(0, 0, 0, h);
  bgGrad.addColorStop(0, tok.bg.gradStops[0]);
  bgGrad.addColorStop(0.35, tok.bg.gradStops[1]);
  bgGrad.addColorStop(0.7, tok.bg.gradStops[2]);
  bgGrad.addColorStop(1, tok.bg.gradStops[3]);
  targetCtx.fillStyle = bgGrad;
  targetCtx.fillRect(0, 0, w, h);

  // Left ambient floor glow (restrained)
  const leftGlow = targetCtx.createRadialGradient(285, 950, 40, 285, 950, 380);
  leftGlow.addColorStop(0, laneColors ? bgAmbient(laneColors[0], tok.isDark ? 0.08 : 0.07, tok.bg.ambientLeft) : tok.bg.ambientLeft);
  leftGlow.addColorStop(1, 'rgba(0,0,0,0)');
  targetCtx.fillStyle = leftGlow;
  targetCtx.fillRect(0, 340, 540, 1200);

  // Right ambient floor glow (restrained)
  const rightGlow = targetCtx.createRadialGradient(795, 950, 40, 795, 950, 380);
  rightGlow.addColorStop(0, laneColors ? bgAmbient(laneColors[1], tok.isDark ? 0.08 : 0.07, tok.bg.ambientRight) : tok.bg.ambientRight);
  rightGlow.addColorStop(1, 'rgba(0,0,0,0)');
  targetCtx.fillStyle = rightGlow;
  targetCtx.fillRect(540, 340, 540, 1200);

  // Micro grid lines for tournament arena texture
  targetCtx.strokeStyle = tok.bg.grid;
  targetCtx.lineWidth = 1;
  for (let x = 60; x < w; x += 60) {
    targetCtx.beginPath();
    targetCtx.moveTo(x, 0); targetCtx.lineTo(x, h);
    targetCtx.stroke();
  }
  for (let y = 60; y < h; y += 60) {
    targetCtx.beginPath();
    targetCtx.moveTo(0, y); targetCtx.lineTo(w, y);
    targetCtx.stroke();
  }
}

function drawBackground(renderer, engine) {
  const ctx = renderer.ctx;
  const w = renderer.width;
  const h = renderer.height;
  const cl = engine && engine.config && engine.config.lanes;
  const laneColors = cl && cl.left && cl.right && cl.left.color && cl.right.color ? [cl.left.color, cl.right.color] : null;
  const theme = renderer.theme + '|' + (laneColors ? laneColors.join('|') : '');

  // Utilize offscreen cached canvas when available for the current theme and dimensions
  if (renderer._bgCanvas && renderer._bgCacheTheme === theme && renderer._bgCacheW === w && renderer._bgCacheH === h) {
    ctx.drawImage(renderer._bgCanvas, 0, 0);
    return;
  }

  let cacheCanvas = renderer._bgCanvas;
  if (!cacheCanvas && typeof document !== 'undefined' && typeof document.createElement === 'function') {
    cacheCanvas = document.createElement('canvas');
  } else if (!cacheCanvas && typeof OffscreenCanvas !== 'undefined') {
    cacheCanvas = new OffscreenCanvas(w, h);
  }

  if (cacheCanvas) {
    cacheCanvas.width = w;
    cacheCanvas.height = h;
    const bgCtx = cacheCanvas.getContext('2d');
    renderBackgroundContent(bgCtx, w, h, renderer.getThemeTokens(), laneColors);
    renderer._bgCanvas = cacheCanvas;
    renderer._bgCacheTheme = theme;
    renderer._bgCacheW = w;
    renderer._bgCacheH = h;
    ctx.drawImage(cacheCanvas, 0, 0);
  } else {
    renderBackgroundContent(ctx, w, h, renderer.getThemeTokens(), laneColors);
  }
}

if (typeof window !== 'undefined') {
  window.drawBackground = drawBackground;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { drawBackground };
}
