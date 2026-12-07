// Marble Lab Physically-Inspired Materials & Offscreen Sprite Cache
// UMD export (window.MarbleLabMaterials + module.exports)
// Zero mutation of simulation state; safe fallback when document/canvas is unavailable.

(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (typeof window !== 'undefined') {
    window.MarbleLabMaterials = api;
  }
  if (root && typeof root === 'object') {
    root.MarbleLabMaterials = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Coherent top-left directional light vector (normalized)
  const LIGHT_DIR = Object.freeze({ x: -0.58, y: -0.81 });
  const SHADOW_OFFSET = Object.freeze({ x: 0.26, y: 0.34 });

  const MATERIAL_PRESETS = Object.freeze({
    glass: {
      id: 'glass',
      ambientDarkness: 0.42,
      highlightStrength: 0.92,
      highlightRadius: 0.26,
      secondaryHighlight: 0.38,
      rimBrightness: 0.48,
      refractionBoost: 0.55,
      rimWidth: 1.8,
      rotationCueAlpha: 0.24,
      speckleCount: 0
    },
    ceramic: {
      id: 'ceramic',
      ambientDarkness: 0.48,
      highlightStrength: 0.82,
      highlightRadius: 0.28,
      secondaryHighlight: 0.22,
      rimBrightness: 0.24,
      refractionBoost: 0.16,
      rimWidth: 1.8,
      rotationCueAlpha: 0.30,
      speckleCount: 0
    },
    metal: {
      id: 'metal',
      ambientDarkness: 0.62,
      highlightStrength: 0.95,
      highlightRadius: 0.22,
      secondaryHighlight: 0.46,
      rimBrightness: 0.52,
      refractionBoost: 0.28,
      rimWidth: 2.0,
      rotationCueAlpha: 0.34,
      speckleCount: 0
    },
    stone: {
      id: 'stone',
      ambientDarkness: 0.54,
      highlightStrength: 0.36,
      highlightRadius: 0.42,
      secondaryHighlight: 0.08,
      rimBrightness: 0.12,
      refractionBoost: 0.08,
      rimWidth: 2.0,
      rotationCueAlpha: 0.36,
      speckleCount: 7
    }
  });

  function clamp(val, min, max) {
    return val < min ? min : (val > max ? max : val);
  }

  function parseHexColor(hex) {
    if (!hex || typeof hex !== 'string') return { r: 192, g: 132, b: 252 };
    if (hex.startsWith('rgb')) {
      const nums = hex.match(/\d+/g);
      if (nums && nums.length >= 3) {
        return {
          r: clamp(parseInt(nums[0], 10) || 0, 0, 255),
          g: clamp(parseInt(nums[1], 10) || 0, 0, 255),
          b: clamp(parseInt(nums[2], 10) || 0, 0, 255)
        };
      }
    }
    const clean = hex.replace('#', '').trim();
    if (clean.length === 3) {
      return {
        r: parseInt(clean[0] + clean[0], 16) || 0,
        g: parseInt(clean[1] + clean[1], 16) || 0,
        b: parseInt(clean[2] + clean[2], 16) || 0
      };
    }
    return {
      r: parseInt(clean.slice(0, 2), 16) || 0,
      g: parseInt(clean.slice(2, 4), 16) || 0,
      b: parseInt(clean.slice(4, 6), 16) || 0
    };
  }

  function rgbStr(c, alpha) {
    const r = clamp(Math.round(c.r), 0, 255);
    const g = clamp(Math.round(c.g), 0, 255);
    const b = clamp(Math.round(c.b), 0, 255);
    if (alpha === undefined || alpha >= 1) return `rgb(${r}, ${g}, ${b})`;
    return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1).toFixed(3)})`;
  }

  function mixRgb(a, b, t) {
    const k = clamp(t, 0, 1);
    return {
      r: a.r + (b.r - a.r) * k,
      g: a.g + (b.g - a.g) * k,
      b: a.b + (b.b - a.b) * k
    };
  }

  function shadeRgb(rgb, factor) {
    // factor > 0 lightens toward white, factor < 0 darkens toward deep slate
    if (factor >= 0) {
      return mixRgb(rgb, { r: 255, g: 255, b: 255 }, factor);
    }
    return mixRgb(rgb, { r: 10, g: 14, b: 26 }, -factor);
  }

  function hexToRgba(hex, alpha) {
    return rgbStr(parseHexColor(hex), alpha);
  }

  function hashInt(n) {
    let x = (n | 0) ^ 0x9e3779b9;
    x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
    x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
    return (x ^ (x >>> 16)) >>> 0;
  }

  /**
   * Deterministically resolve a ball's physical material without mutating simState.
   */
  function resolveBallMaterial(ball, teamMap) {
    if (ball && ball.material && MATERIAL_PRESETS[ball.material]) {
      return ball.material;
    }
    const team = teamMap && ball && ball.teamId ? teamMap.get(ball.teamId) : null;
    const abilities = (ball && Array.isArray(ball.abilities) && ball.abilities.length > 0)
      ? ball.abilities
      : (team && Array.isArray(team.abilities) ? team.abilities : []);

    if (abilities.includes('giant') || (ball && ball.mass >= 3)) return 'metal';
    if (abilities.includes('shield') || (ball && (ball.shield > 0 || ball.hasShield))) return 'metal';
    if (abilities.includes('speed_boost')) return 'glass';
    if (abilities.includes('multiply_on_hit') || abilities.includes('split')) return 'ceramic';
    if (abilities.includes('chaos_gravity') || abilities.includes('one_life')) return 'stone';

    const teamId = ball && ball.teamId ? String(ball.teamId) : '';
    if (teamId === 'right') return 'glass';
    if (teamId === 'left') return 'ceramic';
    return 'ceramic';
  }

  /**
   * Render the lighting-fixed sphere body at (cx, cy) with radius r.
   * Safe for both real 2D Canvas and minimal mock test contexts.
   */
  function drawSphereBody(ctx, cx, cy, r, colorHex, materialName, themeName) {
    const preset = MATERIAL_PRESETS[materialName] || MATERIAL_PRESETS.ceramic;
    const base = parseHexColor(colorHex);
    const isLight = themeName === 'light_clean';
    const hasRadial = typeof ctx.createRadialGradient === 'function';

    const lightSpotX = cx + LIGHT_DIR.x * r * 0.36;
    const lightSpotY = cy + LIGHT_DIR.y * r * 0.36;

    const litColor = shadeRgb(base, materialName === 'stone' ? 0.22 : 0.38);
    const midColor = base;
    const shadowColor = shadeRgb(base, -preset.ambientDarkness);
    const rimBounce = shadeRgb(base, preset.refractionBoost);

    if (hasRadial) {
      const bodyGrad = ctx.createRadialGradient(
        lightSpotX, lightSpotY, Math.max(1, r * 0.08),
        cx, cy, r
      );
      if (materialName === 'metal') {
        bodyGrad.addColorStop(0, rgbStr(shadeRgb(base, 0.72)));
        bodyGrad.addColorStop(0.28, rgbStr(litColor));
        bodyGrad.addColorStop(0.62, rgbStr(midColor));
        bodyGrad.addColorStop(0.88, rgbStr(shadowColor));
        bodyGrad.addColorStop(1, rgbStr(rimBounce));
      } else if (materialName === 'glass') {
        bodyGrad.addColorStop(0, rgbStr(shadeRgb(base, 0.55), 0.92));
        bodyGrad.addColorStop(0.42, rgbStr(midColor, 0.86));
        bodyGrad.addColorStop(0.78, rgbStr(shadowColor, 0.94));
        bodyGrad.addColorStop(1, rgbStr(rimBounce, 0.96));
      } else {
        bodyGrad.addColorStop(0, rgbStr(litColor));
        bodyGrad.addColorStop(0.52, rgbStr(midColor));
        bodyGrad.addColorStop(0.88, rgbStr(shadowColor));
        bodyGrad.addColorStop(1, rgbStr(shadeRgb(base, -preset.ambientDarkness * 0.82)));
      }
      ctx.fillStyle = bodyGrad;
    } else {
      ctx.fillStyle = rgbStr(midColor);
    }

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    // Matte stone deterministic micro-grain
    if (preset.speckleCount > 0 && r >= 8) {
      const seedBase = hashInt(Math.round(r * 13) ^ (base.r << 16) ^ (base.g << 8) ^ base.b);
      for (let i = 0; i < preset.speckleCount; i++) {
        const h = hashInt(seedBase + i * 97);
        const ang = ((h & 0xffff) / 0xffff) * Math.PI * 2;
        const dist = (0.18 + (((h >>> 16) & 0xff) / 255) * 0.56) * r;
        const sr = Math.max(1, r * (0.06 + ((h >>> 24) / 255) * 0.06));
        ctx.fillStyle = (i % 2 === 0)
          ? rgbStr(shadeRgb(base, -0.35), 0.36)
          : rgbStr(shadeRgb(base, 0.25), 0.24);
        ctx.beginPath();
        ctx.arc(cx + Math.cos(ang) * dist, cy + Math.sin(ang) * dist, sr, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Glass internal caustic / bottom-right refraction crescent
    if (materialName === 'glass' && r >= 6) {
      ctx.fillStyle = rgbStr(shadeRgb(base, 0.65), 0.34);
      ctx.beginPath();
      ctx.arc(cx - LIGHT_DIR.x * r * 0.24, cy - LIGHT_DIR.y * r * 0.24, r * 0.56, 0, Math.PI * 2);
      ctx.fill();

      // Inner dark core contrast to keep glass legible on light & dark backgrounds
      ctx.fillStyle = rgbStr(shadeRgb(base, -0.22), 0.22);
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }

    // Metal horizon reflection band
    if (materialName === 'metal' && r >= 6) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.92, 0, Math.PI * 2);
      if (typeof ctx.clip === 'function') ctx.clip();
      ctx.fillStyle = rgbStr(shadeRgb(base, 0.78), 0.26);
      ctx.beginPath();
      ctx.arc(cx + LIGHT_DIR.x * r * 0.18, cy + LIGHT_DIR.y * r * 0.62, r * 0.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Top-left primary specular highlight
    const specX = cx + LIGHT_DIR.x * r * 0.42;
    const specY = cy + LIGHT_DIR.y * r * 0.42;
    const specR = Math.max(1.8, r * preset.highlightRadius);
    ctx.fillStyle = `rgba(255, 255, 255, ${preset.highlightStrength})`;
    ctx.beginPath();
    ctx.arc(specX, specY, specR, 0, Math.PI * 2);
    ctx.fill();

    // Secondary crisp pinpoint for glossy materials
    if (preset.secondaryHighlight > 0.15 && r >= 7) {
      ctx.fillStyle = `rgba(255, 255, 255, ${preset.secondaryHighlight})`;
      ctx.beginPath();
      ctx.arc(specX + r * 0.22, specY + r * 0.08, Math.max(1.2, specR * 0.42), 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp outer silhouette rim (essential for 360x640 mobile readability)
    const outerRimColor = isLight
      ? rgbStr(shadeRgb(base, -0.58), 0.78)
      : rgbStr(shadeRgb(base, 0.45), 0.72);
    ctx.strokeStyle = outerRimColor;
    ctx.lineWidth = preset.rimWidth;
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(1, r - preset.rimWidth * 0.35), 0, Math.PI * 2);
    ctx.stroke();
  }

  /**
   * Offscreen Canvas Sprite Cache for 60fps marble rendering.
   */
  class MarbleSpriteCache {
    constructor(maxEntries = 192) {
      this.maxEntries = maxEntries;
      this._cache = new Map();
      this._canUseOffscreen = typeof document !== 'undefined' && typeof document.createElement === 'function';
    }

    clear() {
      this._cache.clear();
    }

    get size() {
      return this._cache.size;
    }

    getSprite(radius, colorHex, materialName, themeName) {
      if (!this._canUseOffscreen) return null;
      const qRadius = Math.max(4, Math.round(radius));
      const key = `${materialName}|${colorHex}|${qRadius}|${themeName}`;
      const existing = this._cache.get(key);
      if (existing) return existing;

      const pad = 4;
      const size = (qRadius + pad) * 2;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const sctx = canvas.getContext('2d');
      if (!sctx) return null;

      drawSphereBody(sctx, qRadius + pad, qRadius + pad, qRadius, colorHex, materialName, themeName);

      if (this._cache.size >= this.maxEntries) {
        const oldestKey = this._cache.keys().next().value;
        if (oldestKey !== undefined) this._cache.delete(oldestKey);
      }

      const entry = { canvas, size, radius: qRadius, pad };
      this._cache.set(key, entry);
      return entry;
    }
  }

  /**
   * Draw a complete marble: contact shadow, cached/direct material sphere,
   * subtle rotation cue, and shield aura. Never mutates ball or simState.
   */
  function drawMarble(ctx, ball, options = {}) {
    const r = ball.radius || 14;
    const x = ball.x;
    const y = ball.y;
    const color = ball.color || '#c084fc';
    const themeName = options.themeName || 'dark_arcade';
    const isLight = themeName === 'light_clean';
    const material = options.material || resolveBallMaterial(ball, options.teamMap);
    const preset = MATERIAL_PRESETS[material] || MATERIAL_PRESETS.ceramic;
    const spriteCache = options.spriteCache || null;

    // 1. Contact shadow (offset down-right matching top-left directional light)
    if (options.drawShadow !== false) {
      ctx.fillStyle = isLight ? 'rgba(15, 23, 42, 0.22)' : 'rgba(2, 6, 23, 0.46)';
      ctx.beginPath();
      ctx.arc(x + r * SHADOW_OFFSET.x, y + r * SHADOW_OFFSET.y, r * 0.98, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Shield outer aura (under/around sphere)
    const hasShield = Boolean(ball.hasShield || (typeof ball.shield === 'number' && ball.shield > 0));
    if (hasShield) {
      ctx.strokeStyle = isLight ? 'rgba(2, 132, 199, 0.85)' : 'rgba(56, 189, 248, 0.90)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(x, y, r + 4.5, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(224, 242, 254, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(x, y, r + 2.2, -Math.PI * 0.85, -Math.PI * 0.15);
      ctx.stroke();
    }

    // 3. Cached offscreen sprite or direct sphere render
    const sprite = (spriteCache && typeof ctx.drawImage === 'function')
      ? spriteCache.getSprite(r, color, material, themeName)
      : null;

    if (sprite) {
      const drawHalf = (sprite.size * (r / sprite.radius)) * 0.5;
      ctx.drawImage(sprite.canvas, x - drawHalf, y - drawHalf, drawHalf * 2, drawHalf * 2);
    } else {
      drawSphereBody(ctx, x, y, r, color, material, themeName);
    }

    // 4. Subtle rotation cue (deterministic from position + id, zero sim mutation)
    if (r >= 9 && preset.rotationCueAlpha > 0) {
      const phase = Number.isFinite(ball.angle) ? ball.angle : ((ball.id || 0) * 1.37) % (Math.PI * 2);
      const cueOrbit = r * 0.46;
      const cueX = x + Math.cos(phase) * cueOrbit;
      const cueY = y + Math.sin(phase) * cueOrbit;
      const baseRgb = parseHexColor(color);
      ctx.fillStyle = rgbStr(shadeRgb(baseRgb, material === 'stone' ? -0.42 : 0.62), preset.rotationCueAlpha);
      ctx.beginPath();
      ctx.arc(cueX, cueY, Math.max(1.4, r * 0.15), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return {
    LIGHT_DIR,
    SHADOW_OFFSET,
    MATERIAL_PRESETS,
    MarbleSpriteCache,
    resolveBallMaterial,
    drawSphereBody,
    drawMarble,
    colorUtils: {
      clamp,
      parseHexColor,
      rgbStr,
      mixRgb,
      shadeRgb,
      hexToRgba
    }
  };
});
