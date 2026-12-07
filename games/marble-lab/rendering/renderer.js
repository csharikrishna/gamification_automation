// Marble Lab - Canonical 1080x1920 Visual Renderer
// Composes CameraDirector + arena/obstacles/gates/hazards/balls + FXEngine + HUDRenderer.

(function (root) {
  'use strict';

  let _CameraDirector = typeof CameraDirector !== 'undefined' ? CameraDirector : null;
  let _FXEngine = typeof FXEngine !== 'undefined' ? FXEngine : null;
  let _HUDRenderer = typeof HUDRenderer !== 'undefined' ? HUDRenderer : null;

  if (typeof require !== 'undefined') {
    if (!_CameraDirector) _CameraDirector = require('../../../core/visual/camera-director').CameraDirector;
    if (!_FXEngine) _FXEngine = require('../../../core/visual/fx-engine').FXEngine;
    if (!_HUDRenderer) _HUDRenderer = require('../../../core/visual/hud-renderer').HUDRenderer;
  }

  function clamp(val, min, max) {
    return val < min ? min : (val > max ? max : val);
  }

  function hexToRgba(hex, alpha) {
    if (!hex || typeof hex !== 'string') return `rgba(255, 255, 255, ${alpha})`;
    if (hex.startsWith('rgba') || hex.startsWith('rgb')) return hex;
    const clean = hex.replace('#', '').trim();
    if (clean.length === 3) {
      const r = parseInt(clean[0] + clean[0], 16) || 0;
      const g = parseInt(clean[1] + clean[1], 16) || 0;
      const b = parseInt(clean[2] + clean[2], 16) || 0;
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
    const r = parseInt(clean.slice(0, 2), 16) || 0;
    const g = parseInt(clean.slice(2, 4), 16) || 0;
    const b = parseInt(clean.slice(4, 6), 16) || 0;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r || 0, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  const ARENA_THEMES = {
    dark_arcade: {
      bgTop: '#060913',
      bgBottom: '#0b1020',
      grid: 'rgba(255, 255, 255, 0.03)',
      wallStroke: 'rgba(255, 255, 255, 0.16)',
      laneBg: 'rgba(13, 19, 34, 0.72)',
      pegFill: '#94a3b8',
      pegStroke: 'rgba(255, 255, 255, 0.40)',
      obstacleFill: '#334155',
      obstacleStroke: '#64748b',
      gateBg: 'rgba(15, 23, 42, 0.90)',
      gateText: '#f8fafc',
      hazardFill: 'rgba(244, 63, 94, 0.24)',
      hazardStroke: '#fb7185',
      finishStroke: '#facc15'
    },
    light_clean: {
      bgTop: '#f8fafc',
      bgBottom: '#e2e8f0',
      grid: 'rgba(15, 23, 42, 0.04)',
      wallStroke: 'rgba(15, 23, 42, 0.18)',
      laneBg: 'rgba(255, 255, 255, 0.78)',
      pegFill: '#64748b',
      pegStroke: 'rgba(15, 23, 42, 0.28)',
      obstacleFill: '#cbd5e1',
      obstacleStroke: '#475569',
      gateBg: 'rgba(255, 255, 255, 0.94)',
      gateText: '#0f172a',
      hazardFill: 'rgba(225, 29, 72, 0.14)',
      hazardStroke: '#e11d48',
      finishStroke: '#d97706'
    }
  };

  class MarbleLabRenderer {
    constructor(options = {}) {
      if (!_CameraDirector || !_FXEngine || !_HUDRenderer) {
        throw new Error('[MarbleLabRenderer] Missing required visual dependencies (CameraDirector, FXEngine, HUDRenderer).');
      }
      this.width = options.width || 1080;
      this.height = options.height || 1920;
      this.theme = (options.theme === 'light' || options.theme === 'light_clean') ? 'light_clean' : 'dark_arcade';

      this.cameraDirector = options.cameraDirector || new _CameraDirector({
        width: this.width,
        height: this.height,
        fxSeed: options.fxSeed || 42197
      });
      this.fxEngine = options.fxEngine || new _FXEngine({
        maxParticles: options.maxParticles || 180,
        fxSeed: options.fxSeed || 918273
      });
      this.hudRenderer = options.hudRenderer || new _HUDRenderer({
        width: this.width,
        height: this.height,
        theme: this.theme
      });
    }

    setTheme(themeName) {
      this.theme = (themeName === 'light' || themeName === 'light_clean') ? 'light_clean' : 'dark_arcade';
      this.hudRenderer.setTheme(this.theme);
    }

    reset() {
      this.cameraDirector.reset();
      this.fxEngine.reset();
      this.hudRenderer.reset();
    }

    getStats() {
      return {
        theme: this.theme,
        camera: this.cameraDirector.getDirective(),
        fx: this.fxEngine.getActiveCounts()
      };
    }

    /**
     * Render a complete 1080x1920 frame.
     * @param {CanvasRenderingContext2D} ctx
     * @param {object} simState
     * @param {object} [opts]
     */
    render(ctx, simState = {}, opts = {}) {
      if (!ctx) return;
      const w = opts.width || simState.width || this.width;
      const h = opts.height || simState.height || this.height;
      const dt = clamp(Number(opts.dt) || 1 / 60, 0.001, 0.1);
      const themeName = opts.theme ? ((opts.theme === 'light' || opts.theme === 'light_clean') ? 'light_clean' : 'dark_arcade') : this.theme;
      const tok = ARENA_THEMES[themeName] || ARENA_THEMES.dark_arcade;

      // 1. Background (screen space)
      this._drawBackground(ctx, w, h, tok);

      // 2. Camera Director update & transform
      this.cameraDirector.update(simState, dt);
      this.cameraDirector.applyCamera(ctx, w, h);

      // 3. World-space Arena, Obstacles, Gates, Hazards, Balls
      this._drawArena(ctx, w, h, simState, tok);
      this._drawHazards(ctx, simState, tok);
      this._drawGates(ctx, simState, tok);
      this._drawObstaclesAndPegs(ctx, simState, tok);

      const allBalls = this._collectBalls(simState);
      if (opts.showTrails !== false) {
        this.fxEngine.emitBallTrails(allBalls);
      }
      this._drawBalls(ctx, allBalls, tok);

      // 4. World-space FXEngine
      const simTime = typeof simState.simTime === 'number' ? simState.simTime : (simState.time || 0);
      if (Array.isArray(simState.events)) {
        this.fxEngine.processEvents(simState.events, simTime);
      }
      this.fxEngine.update(dt);
      this.fxEngine.render(ctx, themeName);

      // 5. Restore camera before screen-space HUD
      this.cameraDirector.restoreCamera(ctx);

      // 6. Screen-space HUDRenderer
      this.hudRenderer.render(ctx, simState, {
        width: w,
        height: h,
        theme: themeName,
        dt
      });
    }

    _drawBackground(ctx, w, h, tok) {
      ctx.save();
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, tok.bgTop);
      grad.addColorStop(1, tok.bgBottom);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Subtle architectural grid
      ctx.strokeStyle = tok.grid;
      ctx.lineWidth = 1;
      const step = 90;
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
      ctx.restore();
    }

    _drawArena(ctx, w, h, simState, tok) {
      const arena = simState.arena || {};
      const topY = typeof arena.topY === 'number' ? arena.topY : (simState.topY || 256);
      const bottomY = typeof arena.bottomY === 'number' ? arena.bottomY : (simState.bottomY || h - 120);
      const leftX = typeof arena.leftX === 'number' ? arena.leftX : 48;
      const rightX = typeof arena.rightX === 'number' ? arena.rightX : w - 48;

      ctx.save();
      drawRoundedRect(ctx, leftX, topY, rightX - leftX, bottomY - topY, 24);
      ctx.fillStyle = tok.laneBg;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = tok.wallStroke;
      ctx.stroke();

      // Optional lane divider(s)
      if (simState.lanes && typeof simState.lanes === 'object') {
        const keys = Object.keys(simState.lanes);
        if (keys.length >= 2) {
          const laneW = (rightX - leftX) / keys.length;
          ctx.strokeStyle = tok.wallStroke;
          ctx.lineWidth = 2;
          ctx.beginPath();
          for (let i = 1; i < keys.length; i++) {
            const divX = leftX + i * laneW;
            ctx.moveTo(divX, topY + 12);
            ctx.lineTo(divX, bottomY - 12);
          }
          ctx.stroke();
        }
      }

      // Finish line if present
      const finishY = simState.finishY || arena.finishY;
      if (typeof finishY === 'number') {
        ctx.strokeStyle = tok.finishStroke;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(leftX + 12, finishY);
        ctx.lineTo(rightX - 12, finishY);
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawHazards(ctx, simState, tok) {
      const hazards = Array.isArray(simState.hazards) ? simState.hazards : [];
      if (hazards.length === 0) return;

      ctx.save();
      for (let i = 0; i < hazards.length; i++) {
        const hz = hazards[i];
        if (!hz || hz.active === false) continue;
        ctx.fillStyle = hz.color ? hexToRgba(hz.color, 0.25) : tok.hazardFill;
        ctx.strokeStyle = hz.color || tok.hazardStroke;
        ctx.lineWidth = 2.5;
        if (typeof hz.radius === 'number') {
          ctx.beginPath();
          ctx.arc(hz.x, hz.y, hz.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else {
          const hw = hz.w || hz.width || 80;
          const hh = hz.h || hz.height || 24;
          drawRoundedRect(ctx, hz.x - hw * 0.5, hz.y - hh * 0.5, hw, hh, 8);
          ctx.fill();
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    _drawGates(ctx, simState, tok) {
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

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < gates.length; i++) {
        const g = gates[i];
        if (!g || g.broken || g.destroyed) continue;
        const gw = g.w || g.width || 120;
        const gh = g.h || g.height || 36;
        const gx = typeof g.x === 'number' ? g.x : 540;
        const gy = typeof g.y === 'number' ? g.y : 600;
        const borderColor = g.color || '#38bdf8';

        drawRoundedRect(ctx, gx - gw * 0.5, gy - gh * 0.5, gw, gh, 10);
        ctx.fillStyle = tok.gateBg;
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = borderColor;
        ctx.stroke();

        const label = g.label || (g.op ? `${g.op}${g.value ?? ''}` : (typeof g.hp === 'number' ? `HP ${Math.ceil(g.hp)}` : 'GATE'));
        ctx.fillStyle = tok.gateText;
        ctx.font = '800 20px "Inter", "Segoe UI", Arial, sans-serif';
        ctx.fillText(String(label), gx, gy);
      }
      ctx.restore();
    }

    _drawObstaclesAndPegs(ctx, simState, tok) {
      const pegs = Array.isArray(simState.pegs) ? simState.pegs : [];
      const obstacles = Array.isArray(simState.obstacles) ? simState.obstacles : [];
      if (pegs.length === 0 && obstacles.length === 0) return;

      ctx.save();
      for (let i = 0; i < obstacles.length; i++) {
        const ob = obstacles[i];
        if (!ob) continue;
        ctx.fillStyle = ob.color || tok.obstacleFill;
        ctx.strokeStyle = tok.obstacleStroke;
        ctx.lineWidth = 2;
        if (typeof ob.radius === 'number') {
          ctx.beginPath();
          ctx.arc(ob.x, ob.y, ob.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else {
          const ow = ob.w || ob.width || 90;
          const oh = ob.h || ob.height || 20;
          drawRoundedRect(ctx, ob.x - ow * 0.5, ob.y - oh * 0.5, ow, oh, 6);
          ctx.fill();
          ctx.stroke();
        }
      }

      for (let i = 0; i < pegs.length; i++) {
        const peg = pegs[i];
        if (!peg) continue;
        ctx.fillStyle = peg.color || tok.pegFill;
        ctx.strokeStyle = tok.pegStroke;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(peg.x, peg.y, peg.radius || 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    _collectBalls(simState) {
      if (Array.isArray(simState.balls)) return simState.balls;
      const list = [];
      if (simState.lanes && typeof simState.lanes === 'object') {
        const keys = Object.keys(simState.lanes);
        for (let i = 0; i < keys.length; i++) {
          const lane = simState.lanes[keys[i]];
          if (lane && Array.isArray(lane.balls)) {
            for (let j = 0; j < lane.balls.length; j++) {
              const b = lane.balls[j];
              if (b) list.push(b);
            }
          }
        }
      }
      return list;
    }

    _drawBalls(ctx, balls, tok) {
      if (!balls || balls.length === 0) return;
      ctx.save();
      for (let i = 0; i < balls.length; i++) {
        const b = balls[i];
        if (!b || b.eliminated) continue;
        const r = b.radius || 14;
        const color = b.color || '#c084fc';

        // Shield aura if ball has shield
        if (b.hasShield || (typeof b.shield === 'number' && b.shield > 0)) {
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(b.x, b.y, r + 5, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
        ctx.fill();

        // Crisp specular highlight
        ctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
        ctx.beginPath();
        ctx.arc(b.x - r * 0.28, b.y - r * 0.28, Math.max(2, r * 0.30), 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = tok.wallStroke;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  if (typeof window !== 'undefined') {
    window.MarbleLabRenderer = MarbleLabRenderer;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { MarbleLabRenderer };
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
