// Multiplying Ball Race - Marbles Rendering Layer
// Renders 3D spherical shaded balls, high-density silhouette contrast rim,
// tactile glass depth, specular reflections, Fresnel rims, and multiplication emergence flashes.

function darkenHex(hex, factor = 0.35) {
  if (!hex || typeof hex !== 'string' || !hex.startsWith('#')) return '#0f172a';
  const clean = hex.slice(1);
  const num = parseInt(clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean, 16);
  if (isNaN(num)) return '#0f172a';
  const r = Math.floor(((num >> 16) & 255) * factor);
  const g = Math.floor(((num >> 8) & 255) * factor);
  const b = Math.floor((num & 255) * factor);
  return `rgb(${r},${g},${b})`;
}

function isDefaultThemeColor(color) {
  if (!color) return true;
  const c = color.toLowerCase();
  return c === '#cb72ff' || c === '#c084fc' || c === '#79ef43' || c === '#4ade80' || c === '#7e22ce' || c === '#15803d' || c === '#7c3aed' || c === '#059669';
}

function getBallSprite(renderer, side, radius, laneTok, tok) {
  if (!renderer._ballSpriteCache) {
    renderer._ballSpriteCache = new Map();
  }
  const key = `${side}_${laneTok.color}_${laneTok.accentColor}_${radius.toFixed(1)}_${renderer.theme}`;
  let cached = renderer._ballSpriteCache.get(key);
  if (cached) return cached;

  const pad = 6;
  const cx = Math.ceil(radius + pad);
  const cy = Math.ceil(radius + pad);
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
  const sCtx = spriteCanvas.getContext('2d');

  // 1. Crisp grounded contact shadow under ball
  sCtx.beginPath();
  sCtx.arc(cx + 1.8, cy + 2.2, radius * 0.96, 0, Math.PI * 2);
  sCtx.fillStyle = tok.balls.shadow;
  sCtx.fill();

  // 2. High-Density Silhouette Contrast Rim (Crisp separation in dense clusters)
  sCtx.beginPath();
  sCtx.arc(cx, cy, radius + 1.15, 0, Math.PI * 2);
  sCtx.fillStyle = tok.balls.contour;
  sCtx.fill();

  // 3. 3D Spherical Shading with Tactile Glass Depth
  sCtx.beginPath();
  sCtx.arc(cx, cy, radius, 0, Math.PI * 2);
  const ballGrad = sCtx.createRadialGradient(
    cx - radius * 0.35,
    cy - radius * 0.35,
    Math.max(0.5, radius * 0.08),
    cx,
    cy,
    radius * 1.05
  );
  ballGrad.addColorStop(0, '#ffffff');
  ballGrad.addColorStop(0.22, laneTok.accentColor);
  ballGrad.addColorStop(0.68, laneTok.color);
  ballGrad.addColorStop(1, laneTok.darkBase);
  sCtx.fillStyle = ballGrad;
  sCtx.fill();

  // 4. Primary razor-sharp specular reflection
  sCtx.beginPath();
  sCtx.arc(cx - radius * 0.33, cy - radius * 0.33, Math.max(1.2, radius * 0.22), 0, Math.PI * 2);
  sCtx.fillStyle = tok.balls.specular;
  sCtx.fill();

  // 5. Secondary soft Fresnel rim reflection
  sCtx.beginPath();
  sCtx.arc(cx + radius * 0.30, cy + radius * 0.30, Math.max(0.8, radius * 0.16), 0, Math.PI * 2);
  sCtx.fillStyle = tok.balls.fresnel;
  sCtx.fill();

  cached = { canvas: spriteCanvas, cx, cy };
  renderer._ballSpriteCache.set(key, cached);
  return cached;
}

function drawBalls(renderer, engine) {
  const ctx = renderer.ctx;
  const t = engine.simTime;
  const tok = renderer.getThemeTokens();

  for (const side of ['left', 'right']) {
    const lane = engine.lanes[side];
    const baseTok = tok.lanes[side] || tok.lanes.left;
    const isCustom = !isDefaultThemeColor(lane.color);
    const laneTok = {
      ...baseTok,
      color: isCustom ? lane.color : baseTok.color,
      accentColor: isCustom ? (lane.accentColor || lane.color) : baseTok.accentColor,
      darkBase: isCustom ? (lane.darkBase || darkenHex(lane.color, 0.25)) : baseTok.darkBase
    };

    for (let i = 0; i < lane.balls.length; i++) {
      const b = lane.balls[i];
      if (!b || b._dead) continue;

      // Emergence scaling & multiplier energy ionization wake
      let scale = 1.0;
      let emergenceFlash = 0;
      if (b.spawnTime !== undefined) {
        const age = t - b.spawnTime;
        if (age < 0.28) {
          const p = Math.max(0, age / 0.28);
          scale = 0.40 + 0.60 * Math.sin(p * Math.PI * 0.5);
          emergenceFlash = 1.0 - p;
        }
      }

      // Fast-path: pre-rendered cached marble sprite for standard quiescent balls
      if (emergenceFlash <= 0.05 && Math.abs(scale - 1.0) < 0.01) {
        const sprite = getBallSprite(renderer, side, b.radius, laneTok, tok);
        if (sprite) {
          ctx.drawImage(sprite.canvas, b.x - sprite.cx, b.y - sprite.cy);
          continue;
        }
      }

      ctx.save();
      const r = b.radius * scale;

      // 1. Contact shadow under each ball
      ctx.beginPath();
      ctx.arc(b.x + 1.8, b.y + 2.2, r * 0.96, 0, Math.PI * 2);
      ctx.fillStyle = tok.balls.shadow;
      ctx.fill();

      // 2. High-Density Silhouette Contrast Rim
      ctx.beginPath();
      ctx.arc(b.x, b.y, r + 1.15, 0, Math.PI * 2);
      ctx.fillStyle = tok.balls.contour;
      ctx.fill();

      // 3. 3D Spherical Shading with Tactile Glass Depth
      ctx.beginPath();
      ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
      const ballGrad = ctx.createRadialGradient(
        b.x - r * 0.35,
        b.y - r * 0.35,
        Math.max(0.5, r * 0.08),
        b.x,
        b.y,
        r * 1.05
      );

      if (emergenceFlash > 0.05) {
        ballGrad.addColorStop(0, '#ffffff');
        ballGrad.addColorStop(0.35, '#ffffff');
        ballGrad.addColorStop(0.80, laneTok.accentColor);
        ballGrad.addColorStop(1, laneTok.color);
      } else {
        ballGrad.addColorStop(0, '#ffffff');
        ballGrad.addColorStop(0.22, laneTok.accentColor);
        ballGrad.addColorStop(0.68, laneTok.color);
        ballGrad.addColorStop(1, laneTok.darkBase);
      }

      ctx.fillStyle = ballGrad;
      if (emergenceFlash > 0.08) {
        ctx.shadowColor = laneTok.accentColor;
        ctx.shadowBlur = 10 * emergenceFlash;
      }
      ctx.fill();
      ctx.shadowBlur = 0;

      // 4. Primary razor-sharp specular reflection
      ctx.beginPath();
      ctx.arc(b.x - r * 0.33, b.y - r * 0.33, Math.max(1.2, r * 0.22), 0, Math.PI * 2);
      ctx.fillStyle = tok.balls.specular;
      ctx.fill();

      // 5. Secondary soft Fresnel rim reflection
      ctx.beginPath();
      ctx.arc(b.x + r * 0.30, b.y + r * 0.30, Math.max(0.8, r * 0.16), 0, Math.PI * 2);
      ctx.fillStyle = tok.balls.fresnel;
      ctx.fill();

      ctx.restore();
    }
  }
}

if (typeof window !== 'undefined') {
  window.drawBalls = drawBalls;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { drawBalls };
}
