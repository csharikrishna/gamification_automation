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

  const _diagnostics = {
    materialDraws: 0,
    fallbackDraws: 0,
    cacheHits: 0,
    cacheMisses: 0,
    materialsUsed: {}
  };

  function getDiagnostics() {
    return {
      materialDraws: _diagnostics.materialDraws,
      fallbackDraws: _diagnostics.fallbackDraws,
      cacheHits: _diagnostics.cacheHits,
      cacheMisses: _diagnostics.cacheMisses,
      materialsUsed: { ..._diagnostics.materialsUsed }
    };
  }

  function resetDiagnostics() {
    _diagnostics.materialDraws = 0;
    _diagnostics.fallbackDraws = 0;
    _diagnostics.cacheHits = 0;
    _diagnostics.cacheMisses = 0;
    _diagnostics.materialsUsed = {};
  }

  const MATERIAL_PRESETS = Object.freeze({
    glass: {
      id: 'glass',
      ambientDarkness: 0.44,
      highlightStrength: 0.94,
      highlightRadius: 0.24,
      secondaryHighlight: 0.44,
      rimBrightness: 0.50,
      refractionBoost: 0.58,
      rimWidth: 1.7,
      rotationCueAlpha: 0.28,
      speckleCount: 0
    },
    ceramic: {
      id: 'ceramic',
      ambientDarkness: 0.48,
      highlightStrength: 0.84,
      highlightRadius: 0.27,
      secondaryHighlight: 0.26,
      rimBrightness: 0.26,
      refractionBoost: 0.18,
      rimWidth: 1.8,
      rotationCueAlpha: 0.34,
      speckleCount: 0
    },
    metal: {
      id: 'metal',
      ambientDarkness: 0.66,
      highlightStrength: 0.96,
      highlightRadius: 0.20,
      secondaryHighlight: 0.50,
      rimBrightness: 0.54,
      refractionBoost: 0.32,
      rimWidth: 2.0,
      rotationCueAlpha: 0.38,
      speckleCount: 0
    },
    stone: {
      id: 'stone',
      ambientDarkness: 0.56,
      highlightStrength: 0.30,
      highlightRadius: 0.44,
      secondaryHighlight: 0.06,
      rimBrightness: 0.10,
      refractionBoost: 0.06,
      rimWidth: 2.0,
      rotationCueAlpha: 0.40,
      speckleCount: 9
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

  const MATERIAL_ALIASES = Object.freeze({
    metallic: 'metal',
    chrome: 'metal',
    matte: 'stone',
    matte_stone: 'stone',
    gloss: 'glass',
    crystal: 'glass',
    porcelain: 'ceramic'
  });

  function normalizeMaterialName(name) {
    if (!name || typeof name !== 'string') return null;
    const key = name.trim().toLowerCase();
    if (MATERIAL_PRESETS[key]) return key;
    return MATERIAL_ALIASES[key] || null;
  }

  /**
   * Deterministically resolve a ball's physical material without mutating simState.
   */
  function resolveBallMaterial(ball, teamMap) {
    const explicit = normalizeMaterialName(ball && ball.material);
    if (explicit) return explicit;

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

    const litColor = shadeRgb(base, materialName === 'stone' ? 0.20 : 0.40);
    const midColor = base;
    const shadowColor = shadeRgb(base, -preset.ambientDarkness);
    const rimBounce = shadeRgb(base, preset.refractionBoost);

    if (hasRadial) {
      const bodyGrad = ctx.createRadialGradient(
        lightSpotX, lightSpotY, Math.max(1, r * 0.06),
        cx, cy, r
      );
      if (materialName === 'metal') {
        bodyGrad.addColorStop(0, rgbStr(shadeRgb(base, 0.76)));
        bodyGrad.addColorStop(0.24, rgbStr(litColor));
        bodyGrad.addColorStop(0.58, rgbStr(midColor));
        bodyGrad.addColorStop(0.86, rgbStr(shadowColor));
        bodyGrad.addColorStop(1, rgbStr(rimBounce));
      } else if (materialName === 'glass') {
        bodyGrad.addColorStop(0, rgbStr(shadeRgb(base, 0.58), 0.90));
        bodyGrad.addColorStop(0.38, rgbStr(midColor, 0.84));
        bodyGrad.addColorStop(0.76, rgbStr(shadowColor, 0.94));
        bodyGrad.addColorStop(1, rgbStr(rimBounce, 0.96));
      } else if (materialName === 'stone') {
        bodyGrad.addColorStop(0, rgbStr(litColor));
        bodyGrad.addColorStop(0.48, rgbStr(midColor));
        bodyGrad.addColorStop(0.86, rgbStr(shadowColor));
        bodyGrad.addColorStop(1, rgbStr(shadeRgb(base, -preset.ambientDarkness * 0.95)));
      } else {
        bodyGrad.addColorStop(0, rgbStr(litColor));
        bodyGrad.addColorStop(0.50, rgbStr(midColor));
        bodyGrad.addColorStop(0.86, rgbStr(shadowColor));
        bodyGrad.addColorStop(1, rgbStr(shadeRgb(base, -preset.ambientDarkness * 0.78)));
      }
      ctx.fillStyle = bodyGrad;
    } else {
      ctx.fillStyle = rgbStr(midColor);
    }

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    // Matte stone deterministic micro-grain & mineral flecks
    if (preset.speckleCount > 0 && r >= 7) {
      const seedBase = hashInt(Math.round(r * 13) ^ (base.r << 16) ^ (base.g << 8) ^ base.b);
      for (let i = 0; i < preset.speckleCount; i++) {
        const h = hashInt(seedBase + i * 97);
        const ang = ((h & 0xffff) / 0xffff) * Math.PI * 2;
        const dist = (0.16 + (((h >>> 16) & 0xff) / 255) * 0.58) * r;
        const sr = Math.max(1, r * (0.055 + ((h >>> 24) / 255) * 0.065));
        ctx.fillStyle = (i % 3 === 0)
          ? rgbStr(shadeRgb(base, 0.24), 0.26)
          : rgbStr(shadeRgb(base, -0.40), 0.38);
        ctx.beginPath();
        ctx.arc(cx + Math.cos(ang) * dist, cy + Math.sin(ang) * dist, sr, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Glass internal caustic, contrast core & subtle refraction swirl
    if (materialName === 'glass' && r >= 6) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.94, 0, Math.PI * 2);
      if (typeof ctx.clip === 'function') ctx.clip();

      // Bottom-right internal refraction caustic
      ctx.fillStyle = rgbStr(shadeRgb(base, 0.68), 0.36);
      ctx.beginPath();
      ctx.arc(cx - LIGHT_DIR.x * r * 0.26, cy - LIGHT_DIR.y * r * 0.26, r * 0.52, 0, Math.PI * 2);
      ctx.fill();

      // Subtle internal swirl arc for glass depth
      ctx.strokeStyle = rgbStr(shadeRgb(base, 0.72), 0.28);
      ctx.lineWidth = Math.max(1.2, r * 0.14);
      ctx.beginPath();
      ctx.arc(cx + r * 0.08, cy + r * 0.06, r * 0.46, Math.PI * 0.15, Math.PI * 0.95);
      ctx.stroke();

      // Inner dark core contrast to keep glass legible on light & dark backgrounds
      ctx.fillStyle = rgbStr(shadeRgb(base, -0.26), 0.22);
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.40, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Ceramic clearcoat glaze crescent
    if (materialName === 'ceramic' && r >= 7) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.92, 0, Math.PI * 2);
      if (typeof ctx.clip === 'function') ctx.clip();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
      ctx.lineWidth = Math.max(1.1, r * 0.10);
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.74, -Math.PI * 0.88, -Math.PI * 0.38);
      ctx.stroke();
      ctx.restore();
    }

    // Metal anisotropic horizon reflection band
    if (materialName === 'metal' && r >= 6) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.93, 0, Math.PI * 2);
      if (typeof ctx.clip === 'function') ctx.clip();
      ctx.fillStyle = rgbStr(shadeRgb(base, 0.80), 0.28);
      ctx.beginPath();
      ctx.arc(cx + LIGHT_DIR.x * r * 0.18, cy + LIGHT_DIR.y * r * 0.62, r * 0.84, 0, Math.PI * 2);
      ctx.fill();

      // Secondary lower ground-bounce metallic rim
      ctx.strokeStyle = rgbStr(shadeRgb(base, 0.55), 0.30);
      ctx.lineWidth = Math.max(1.2, r * 0.11);
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.78, Math.PI * 0.10, Math.PI * 0.45);
      ctx.stroke();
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
      ctx.arc(specX + r * 0.22, specY + r * 0.08, Math.max(1.2, specR * 0.40), 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp outer silhouette rim strictly within physical radius r (360x640 mobile readability)
    const outerRimColor = isLight
      ? rgbStr(shadeRgb(base, -0.60), 0.80)
      : rgbStr(shadeRgb(base, 0.45), 0.74);
    ctx.strokeStyle = outerRimColor;
    ctx.lineWidth = preset.rimWidth;
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(1, r - preset.rimWidth * 0.5), 0, Math.PI * 2);
    ctx.stroke();

    return !hasRadial;
  }

  /**
   * Resolution-aware Offscreen Canvas Sprite Cache for 60fps marble rendering.
   */
  class MarbleSpriteCache {
    constructor(maxEntries = 192, maxBytes = 64*1024*1024) {
      if(!Number.isSafeInteger(maxEntries)||maxEntries<1||!Number.isSafeInteger(maxBytes)||maxBytes<4)throw new RangeError('Invalid sprite cache budget');
      this.maxEntries = maxEntries;
      this.maxBytes=maxBytes;
      this.estimatedBytes=0;this.peakEstimatedBytes=0;this.evictions=0;this.bypasses=0;
      this._cache = new Map();
      this._canUseOffscreen = typeof document !== 'undefined' && typeof document.createElement === 'function';
      this.hits = 0;
      this.misses = 0;
    }

    clear() {
      this._cache.clear();
      this.estimatedBytes=0;this.peakEstimatedBytes=0;this.evictions=0;this.bypasses=0;
      this.hits = 0;
      this.misses = 0;
    }

    get size() {
      return this._cache.size;
    }

    getStats() {
      return {
        size: this._cache.size,
        maxEntries: this.maxEntries,
        maxBytes:this.maxBytes,estimatedBytes:this.estimatedBytes,peakEstimatedBytes:this.peakEstimatedBytes,
        evictions:this.evictions,bypasses:this.bypasses,
        hits: this.hits,
        misses: this.misses
      };
    }

    getSprite(radius, colorHex, materialName, themeName, opts = {}) {
      if (!this._canUseOffscreen) return null;
      if(!Number.isFinite(radius)||radius<=0){this.bypasses++;return null;}
      const qRadius = Math.max(4, Math.round(radius));
      const pixelScale = clamp(Math.round((opts && opts.pixelScale) || 2), 1, 3);
      const key = `${materialName}|${colorHex}|${qRadius}|${themeName}|${pixelScale}`;
      const existing = this._cache.get(key);
      if (existing) {
        this.hits++;
        // LRU, rather than evicting frequently used early assets.
        this._cache.delete(key);this._cache.set(key,existing);
        _diagnostics.cacheHits++;
        return existing;
      }

      const pad = 4;
      const logicalSize = (qRadius + pad) * 2;
      const dimension=logicalSize*pixelScale,bytes=dimension*dimension*4;
      if(!Number.isSafeInteger(bytes)||bytes>this.maxBytes||dimension>8192){this.bypasses++;return null;}
      while(this._cache.size>=this.maxEntries||this.estimatedBytes+bytes>this.maxBytes){
        const oldestKey=this._cache.keys().next().value,old=this._cache.get(oldestKey);
        this._cache.delete(oldestKey);this.estimatedBytes-=old.bytes;this.evictions++;
      }
      const canvas = document.createElement('canvas');
      canvas.width = dimension;
      canvas.height = dimension;
      const sctx = canvas.getContext('2d');
      if (!sctx) return null;

      if (typeof sctx.save === 'function') sctx.save();
      if (pixelScale !== 1 && typeof sctx.scale === 'function') {
        sctx.scale(pixelScale, pixelScale);
      }
      drawSphereBody(sctx, qRadius + pad, qRadius + pad, qRadius, colorHex, materialName, themeName);
      if (typeof sctx.restore === 'function') sctx.restore();

      this.misses++;
      _diagnostics.cacheMisses++;
      const entry = { canvas, size: logicalSize, radius: qRadius, pad, pixelScale,bytes };
      this._cache.set(key, entry);this.estimatedBytes+=bytes;
      this.peakEstimatedBytes=Math.max(this.peakEstimatedBytes,this.estimatedBytes);
      return entry;
    }
  }

  function drawRotationPattern(ctx, x, y, r, phase, color, materialName, preset) {
    if (r < 8 || preset.rotationCueAlpha <= 0) return;
    const baseRgb = parseHexColor(color);
    const cueColor = rgbStr(
      shadeRgb(baseRgb, materialName === 'stone' ? -0.45 : 0.64),
      preset.rotationCueAlpha
    );

    if (materialName === 'glass') {
      // Subtle rotating internal cat's-eye ribbon
      ctx.strokeStyle = cueColor;
      ctx.lineWidth = Math.max(1.2, r * 0.11);
      ctx.beginPath();
      ctx.arc(x, y, r * 0.50, phase, phase + Math.PI * 0.55);
      ctx.stroke();
      return;
    }

    if (materialName === 'metal') {
      // Machined brushed tick + opposite glint
      ctx.strokeStyle = cueColor;
      ctx.lineWidth = Math.max(1.2, r * 0.10);
      ctx.beginPath();
      ctx.arc(x, y, r * 0.56, phase - 0.35, phase + 0.35);
      ctx.stroke();
      return;
    }

    if (materialName === 'stone') {
      // Twin mineral grain cues so stone roll is unmistakable
      const cueOrbit = r * 0.44;
      const cueR = Math.max(1.3, r * 0.14);
      ctx.fillStyle = cueColor;
      ctx.beginPath();
      ctx.arc(x + Math.cos(phase) * cueOrbit, y + Math.sin(phase) * cueOrbit, cueR, 0, Math.PI * 2);
      ctx.arc(x + Math.cos(phase + 2.2) * (cueOrbit * 0.72), y + Math.sin(phase + 2.2) * (cueOrbit * 0.72), cueR * 0.8, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    // Ceramic: crisp rotating glaze pip
    const cueOrbit = r * 0.46;
    ctx.fillStyle = cueColor;
    ctx.beginPath();
    ctx.arc(x + Math.cos(phase) * cueOrbit, y + Math.sin(phase) * cueOrbit, Math.max(1.4, r * 0.14), 0, Math.PI * 2);
    ctx.fill();
  }

  /**
   * Draw a complete marble: contact shadow, cached/direct material sphere,
   * rotation-aware pattern, subtle impact-responsive highlight, and shield aura.
   * Never mutates ball or simState.
   */
  function drawMarble(ctx, ball, options = {}) {
    if (!ctx || !ball) return;
    const r = ball.radius || 14;
    const x = ball.x;
    const y = ball.y;
    const color = ball.color || '#c084fc';
    const themeName = options.themeName || 'dark_arcade';
    const isLight = themeName === 'light_clean';
    const material = normalizeMaterialName(options.material) || resolveBallMaterial(ball, options.teamMap);
    const preset = MATERIAL_PRESETS[material] || MATERIAL_PRESETS.ceramic;
    const spriteCache = options.spriteCache || null;

    _diagnostics.materialDraws++;
    _diagnostics.materialsUsed[material] = (_diagnostics.materialsUsed[material] || 0) + 1;

    // 1. Contact shadow (offset down-right matching top-left directional light)
    if (options.drawShadow !== false) {
      const sx = x + r * SHADOW_OFFSET.x;
      const sy = y + r * SHADOW_OFFSET.y;
      const sr = r * 0.96;
      if (typeof ctx.createRadialGradient === 'function') {
        const sg = ctx.createRadialGradient(sx, sy, Math.max(1, sr * 0.25), sx, sy, sr * 1.05);
        sg.addColorStop(0, isLight ? 'rgba(15, 23, 42, 0.24)' : 'rgba(2, 6, 23, 0.48)');
        sg.addColorStop(1, 'rgba(2, 6, 23, 0)');
        ctx.fillStyle = sg;
      } else {
        ctx.fillStyle = isLight ? 'rgba(15, 23, 42, 0.22)' : 'rgba(2, 6, 23, 0.46)';
      }
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Segmented armor shield ring (reflects actual remaining shield vs maxShield)
    const hasShield = Boolean(ball.hasShield || (typeof ball.shield === 'number' && ball.shield > 0));
    if (hasShield) {
      const maxSh = Math.max(1, ball.maxShield || ball.shield || 1);
      const curSh = clamp(ball.shield || 1, 0, maxSh);
      const gap = 0.22;
      const segArc = (Math.PI * 2) / maxSh;
      for (let s = 0; s < maxSh; s++) {
        const a0 = -Math.PI * 0.5 + s * segArc + gap * 0.5;
        const a1 = -Math.PI * 0.5 + (s + 1) * segArc - gap * 0.5;
        ctx.strokeStyle = s < curSh
          ? (isLight ? 'rgba(2, 132, 199, 0.90)' : 'rgba(56, 189, 248, 0.92)')
          : 'rgba(148, 163, 184, 0.25)';
        ctx.lineWidth = s < curSh ? 2.6 : 1.4;
        ctx.beginPath();
        ctx.arc(x, y, r + 4.0, a0, a1);
        ctx.stroke();
      }
    }

    // 3. Cached resolution-aware offscreen sprite or direct sphere render
    const sprite = (spriteCache && typeof ctx.drawImage === 'function')
      ? spriteCache.getSprite(r, color, material, themeName, options)
      : null;

    if (sprite) {
      const drawHalf = (sprite.size * (r / sprite.radius)) * 0.5;
      ctx.drawImage(sprite.canvas, x - drawHalf, y - drawHalf, drawHalf * 2, drawHalf * 2);
    } else {
      const usedFallback = drawSphereBody(ctx, x, y, r, color, material, themeName);
      if (usedFallback) {
        _diagnostics.fallbackDraws++;
        if (options.requirePremium === true) {
          throw new Error('MarbleLabMaterials: radial gradient unavailable in strict premium mode');
        }
      }
    }

    // 4. Rotation-aware pattern + ability/damage character cues (deterministic, zero sim mutation)
    const phase = Number.isFinite(ball.angle) ? ball.angle : ((ball.id || 0) * 1.37) % (Math.PI * 2);
    drawRotationPattern(ctx, x, y, r, phase, color, material, preset);
    const abilities = Array.isArray(ball.abilities) ? ball.abilities : [];
    if (r >= 9 && (abilities.includes('giant') || (ball.mass && ball.mass >= 5))) {
      // Heavy Titan riveted equatorial collar
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.30)';
      ctx.lineWidth = Math.max(1.8, r * 0.08);
      ctx.beginPath();
      ctx.arc(x, y, r * 0.72, phase - 0.9, phase + 0.9);
      ctx.stroke();
    } else if (r >= 9 && (abilities.includes('multiply_on_hit') || abilities.includes('split_on_hit'))) {
      // Mitosis twin-core ring for cloning marbles
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
      ctx.lineWidth = Math.max(1.2, r * 0.09);
      ctx.beginPath();
      ctx.arc(x, y, r * 0.34, 0, Math.PI * 2);
      ctx.stroke();
    } else if (r >= 9 && abilities.includes('one_life')) {
      // High-contrast fragile core ring
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.55)';
      ctx.lineWidth = Math.max(1.2, r * 0.10);
      ctx.beginPath();
      ctx.arc(x, y, r * 0.42, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (typeof ball.maxHp === 'number' && ball.maxHp > 1 && typeof ball.hp === 'number' && ball.hp < ball.maxHp && r >= 9) {
      const dmg = clamp(1 - ball.hp / ball.maxHp, 0, 1);
      if (dmg > 0.2) {
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.72)';
        ctx.lineWidth = Math.max(1.2, r * 0.09);
        ctx.beginPath();
        ctx.moveTo(x - r * 0.35, y - r * 0.20);
        ctx.lineTo(x + r * 0.05, y + r * 0.05);
        ctx.lineTo(x + r * 0.35, y - r * 0.12);
        ctx.stroke();
      }
    }

    // 5. Subtle impact-responsive highlight (strictly within collision radius r)
    const impact = clamp(Number(options.impactFlash ?? ball.impactFlash ?? ball.hitFlash ?? 0) || 0, 0, 1);
    if (impact > 0.02) {
      ctx.strokeStyle = `rgba(255, 255, 255, ${(impact * 0.45).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.2, r * 0.12);
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1, r - ctx.lineWidth * 0.6), -Math.PI * 0.95, -Math.PI * 0.25);
      ctx.stroke();
    }
  }

  return {
    LIGHT_DIR,
    SHADOW_OFFSET,
    MATERIAL_PRESETS,
    MarbleSpriteCache,
    resolveBallMaterial,
    resolveMaterial: resolveBallMaterial,
    drawSphereBody,
    drawMarble,
    getDiagnostics,
    resetDiagnostics,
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
