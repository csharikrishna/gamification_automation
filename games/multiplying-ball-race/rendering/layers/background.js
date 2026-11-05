// Multiplying Ball Race - Background Rendering Layer
// Renders tournament chassis background gradient, ambient floor glows, and micro grid texture.

function renderBackgroundContent(targetCtx, w, h, tok) {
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
  leftGlow.addColorStop(0, tok.bg.ambientLeft);
  leftGlow.addColorStop(1, 'rgba(0,0,0,0)');
  targetCtx.fillStyle = leftGlow;
  targetCtx.fillRect(0, 340, 540, 1200);

  // Right ambient floor glow (restrained)
  const rightGlow = targetCtx.createRadialGradient(795, 950, 40, 795, 950, 380);
  rightGlow.addColorStop(0, tok.bg.ambientRight);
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
  const theme = renderer.theme;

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
    renderBackgroundContent(bgCtx, w, h, renderer.getThemeTokens());
    renderer._bgCanvas = cacheCanvas;
    renderer._bgCacheTheme = theme;
    renderer._bgCacheW = w;
    renderer._bgCacheH = h;
    ctx.drawImage(cacheCanvas, 0, 0);
  } else {
    renderBackgroundContent(ctx, w, h, renderer.getThemeTokens());
  }
}

if (typeof window !== 'undefined') {
  window.drawBackground = drawBackground;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { drawBackground };
}
