// Marble Lab - Canonical 1080x1920 Visual Renderer
// Composes CameraDirector + Materials + Beveled Arena/Obstacles/Gates/Hazards + FXEngine + HUDRenderer.

(function (root) {
  'use strict';

  let _CameraDirector = typeof CameraDirector !== 'undefined' ? CameraDirector : null;
  let _FXEngine = typeof FXEngine !== 'undefined' ? FXEngine : null;
  let _HUDRenderer = typeof HUDRenderer !== 'undefined' ? HUDRenderer : null;
  const MachineArt = typeof MarbleLabMachineRenderer !== 'undefined' ? MarbleLabMachineRenderer : (typeof require === 'function' ? require('./machine-renderer') : null);
  let _Materials = typeof MarbleLabMaterials !== 'undefined'
    ? MarbleLabMaterials
    : (root && root.MarbleLabMaterials ? root.MarbleLabMaterials : null);

  if (typeof require !== 'undefined') {
    if (!_CameraDirector) _CameraDirector = require('../../../core/visual/camera-director').CameraDirector;
    if (!_FXEngine) _FXEngine = require('../../../core/visual/fx-engine').FXEngine;
    if (!_HUDRenderer) _HUDRenderer = require('../../../core/visual/hud-renderer').HUDRenderer;
    if (!_Materials) {
      try {
        _Materials = require('./materials');
      } catch (e) {
        _Materials = null;
      }
    }
  }

  function clamp(val, min, max) {
    return val < min ? min : (val > max ? max : val);
  }

  function hexToRgba(hex, alpha) {
    if (_Materials && _Materials.colorUtils) {
      return _Materials.colorUtils.hexToRgba(hex, alpha);
    }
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

  function hashStr(str) {
    let h = 2166136261;
    const s = String(str || '0');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  const MODE_ENVIRONMENTS = {
    multiplication_vs_speed: { id: 'industrial_foundry', accent: '#c88a4b', plate: 'rgba(200, 138, 75, 0.045)', line: 'rgba(200, 138, 75, 0.16)' },
    giant_vs_swarm:          { id: 'industrial_foundry', accent: '#d97706', plate: 'rgba(217, 119, 6, 0.04)',  line: 'rgba(217, 119, 6, 0.14)' },
    comeback_machine:        { id: 'brushed_steel',      accent: '#7c93b0', plate: 'rgba(124, 147, 176, 0.045)', line: 'rgba(148, 163, 184, 0.16)' },
    split_vs_shield:         { id: 'brushed_steel',      accent: '#38bdf8', plate: 'rgba(56, 189, 248, 0.04)',  line: 'rgba(56, 189, 248, 0.15)' },
    impossible_gate:         { id: 'brushed_steel',      accent: '#94a3b8', plate: 'rgba(148, 163, 184, 0.045)', line: 'rgba(148, 163, 184, 0.18)' },
    gravity_vs_chaos:        { id: 'scientific_chamber', accent: '#2dd4bf', plate: 'rgba(45, 212, 191, 0.04)',  line: 'rgba(45, 212, 191, 0.16)' },
    last_marble_standing:    { id: 'scientific_chamber', accent: '#fb7185', plate: 'rgba(251, 113, 133, 0.04)', line: 'rgba(251, 113, 133, 0.16)' },
    one_life_challenge:      { id: 'scientific_chamber', accent: '#60a5fa', plate: 'rgba(96, 165, 250, 0.04)',  line: 'rgba(96, 165, 250, 0.16)' }
  };

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r || 0, Math.max(0, w * 0.5), Math.max(0, h * 0.5));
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
      isDark: true,
      bgTop: '#070b14',
      bgBottom: '#0d1424',
      grid: 'rgba(148, 163, 184, 0.035)',
      vignette: 'rgba(2, 6, 16, 0.45)',
      arenaShadow: 'rgba(0, 0, 0, 0.55)',
      laneBgTop: '#0f172a',
      laneBgBottom: '#0b1120',
      wallOuter: '#1e293b',
      wallStroke: 'rgba(148, 163, 184, 0.34)',
      wallBevelLight: 'rgba(255, 255, 255, 0.16)',
      dividerFill: '#1e293b',
      dividerHighlight: 'rgba(255, 255, 255, 0.22)',
      pegFill: '#94a3b8',
      pegCore: '#cbd5e1',
      pegShadow: 'rgba(2, 6, 23, 0.52)',
      pegStroke: 'rgba(248, 250, 252, 0.42)',
      obstacleTop: '#475569',
      obstacleBottom: '#1e293b',
      obstacleStroke: '#64748b',
      obstacleBevel: 'rgba(255, 255, 255, 0.22)',
      obstacleShadow: 'rgba(2, 6, 23, 0.50)',
      gateBg: 'rgba(15, 23, 42, 0.86)',
      gateText: '#f8fafc',
      jawFill: '#334155',
      jawStripe: 'rgba(251, 191, 36, 0.42)',
      hazardFill: 'rgba(244, 63, 94, 0.18)',
      hazardStroke: '#fb7185',
      hazardMetal: '#334155',
      finishLight: '#f8fafc',
      finishDark: '#1e293b',
      finishAccent: '#facc15',
      dangerZone: 'rgba(244, 63, 94, 0.14)'
    },
    light_clean: {
      isDark: false,
      bgTop: '#f1f5f9',
      bgBottom: '#e2e8f0',
      grid: 'rgba(15, 23, 42, 0.045)',
      vignette: 'rgba(15, 23, 42, 0.09)',
      arenaShadow: 'rgba(15, 23, 42, 0.18)',
      laneBgTop: '#ffffff',
      laneBgBottom: '#f8fafc',
      wallOuter: '#cbd5e1',
      wallStroke: 'rgba(51, 65, 85, 0.34)',
      wallBevelLight: 'rgba(255, 255, 255, 0.85)',
      dividerFill: '#cbd5e1',
      dividerHighlight: 'rgba(255, 255, 255, 0.85)',
      pegFill: '#64748b',
      pegCore: '#94a3b8',
      pegShadow: 'rgba(15, 23, 42, 0.24)',
      pegStroke: 'rgba(15, 23, 42, 0.36)',
      obstacleTop: '#e2e8f0',
      obstacleBottom: '#94a3b8',
      obstacleStroke: '#475569',
      obstacleBevel: 'rgba(255, 255, 255, 0.72)',
      obstacleShadow: 'rgba(15, 23, 42, 0.22)',
      gateBg: 'rgba(255, 255, 255, 0.92)',
      gateText: '#0f172a',
      jawFill: '#cbd5e1',
      jawStripe: 'rgba(217, 119, 6, 0.36)',
      hazardFill: 'rgba(225, 29, 72, 0.12)',
      hazardStroke: '#e11d48',
      hazardMetal: '#94a3b8',
      finishLight: '#ffffff',
      finishDark: '#334155',
      finishAccent: '#d97706',
      dangerZone: 'rgba(225, 29, 72, 0.10)'
    }
  };

  // Camera coordinates are world-space. Project them into the reserved
  // gameplay viewport, not the full canvas. Clamp the *applied* transform,
  // including pan, so that HUD, platform controls and the arena never overlap.
  function computeSafeWorldLayout(state, w, h, directive = {}) {
    const a = state.arena || {};
    const left = (a.leftX ?? 60) - 12;
    const top = (a.topY ?? 280) - 12;
    const right = (a.rightX ?? 1020) + 12;
    const bottom = (a.bottomY ?? 1740) + 12;
    const vw = w * 0.81, vh = h * 0.59;
    const vx = w * 0.045, vy = h * 0.23;
    const aw = right - left, ah = bottom - top;
    const fit = Math.min(vw / aw, vh / ah);
    const base = fit * 0.92;
    const finite = (value, fallback) => Number.isFinite(value) ? value : fallback;
    const scale = Math.min(fit, base * clamp(finite(directive.zoom, 1), 0.96, 1.22));
    const centeredX = vx + (vw - aw * scale) / 2;
    const centeredY = vy + (vh - ah * scale) / 2;
    const x = clamp(centeredX + finite(directive.panX, 0) * scale, vx, vx + vw - aw * scale);
    const y = clamp(centeredY + finite(directive.panY, 0) * scale, vy, vy + vh - ah * scale);
    return { left, top, scale, x, y, relativeZoom: scale / base,
      pan: Math.hypot(x - centeredX, y - centeredY) };
  }

  class MarbleLabRenderer {
    constructor(options = {}) {
      if (!_CameraDirector || !_FXEngine || !_HUDRenderer) {
        throw new Error('[MarbleLabRenderer] Missing required visual dependencies (CameraDirector, FXEngine, HUDRenderer).');
      }
      // Resolve at instance creation as well as module initialization, so the
      // studio can recover from a lazy load. Production still checks ordering.
      _Materials = _Materials || (root && root.MarbleLabMaterials);
      this.requirePremium = options.requirePremium === true;
      if (this.requirePremium && !_Materials?.drawMarble) {
        throw new Error('Premium marble materials are required for production');
      }
      this._diagnostics = { frames: 0, materialDraws: 0, fallbackDraws: 0,
        cameraFrames: 0, minScale: null, maxScale: null, maxPan: 0, materialTypes: {}, machineDraws: 0, machineReactionDraws: 0,
        sensorDraws: 0, fragmentDraws: 0, focusFrames: 0, minArenaFraction: null, courseFrames: 0, courseStages: {}, minCourseY: null, maxCourseY: null, cinematicFrames: 0 };
      this._mobileLayout = null;
      this._editorialTimeline = null;
      this._eventCursor = 0;
      this._lastVisualEvent = new Map();
      this._impactFlashes = new Map();
      this._spriteCache = _Materials && _Materials.MarbleSpriteCache
        ? new _Materials.MarbleSpriteCache(192)
        : null;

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
      this._diagnostics = { frames: 0, materialDraws: 0, fallbackDraws: 0,
        cameraFrames: 0, minScale: null, maxScale: null, maxPan: 0, materialTypes: {}, machineDraws: 0, machineReactionDraws: 0,
        sensorDraws: 0, fragmentDraws: 0, focusFrames: 0, minArenaFraction: null, courseFrames: 0, courseStages: {}, minCourseY: null, maxCourseY: null, cinematicFrames: 0 };
      this._mobileLayout = null;
      this._eventCursor = 0;
      this._lastVisualEvent.clear();
      this._impactFlashes.clear();
      if (this._spriteCache) this._spriteCache.clear();
      this.cameraDirector.reset();
      this.fxEngine.reset();
      this.hudRenderer.reset();
    }

    getStats() {
      return {
        theme: this.theme,
        camera: this.cameraDirector.getDirective(),
        fx: this.fxEngine.getActiveCounts(),
        cachedSprites: this._spriteCache ? this._spriteCache.size : 0,
        production: JSON.parse(JSON.stringify(this._diagnostics))
      };
    }

    getDiagnostics() {
      const matDiag = (_Materials && typeof _Materials.getDiagnostics === 'function')
        ? _Materials.getDiagnostics()
        : null;
      const camDiag = (this.cameraDirector && typeof this.cameraDirector.getDiagnostics === 'function')
        ? this.cameraDirector.getDiagnostics()
        : null;
      return {
        theme: this.theme,
        frames: this._diagnostics.frames,
        materialDraws: this._diagnostics.materialDraws,
        fallbackDraws: this._diagnostics.fallbackDraws,
        cameraFrames: this._diagnostics.cameraFrames,
        minScale: this._diagnostics.minScale,
        maxScale: this._diagnostics.maxScale,
        maxPan: this._diagnostics.maxPan,
        materialTypes: Object.assign({}, this._diagnostics.materialTypes),
        cachedSprites: this._spriteCache ? this._spriteCache.size : 0,
        production: JSON.parse(JSON.stringify(this._diagnostics)),
        materials: matDiag ? Object.assign({}, matDiag) : {
          materialDraws: this._diagnostics.materialDraws,
          fallbackDraws: this._diagnostics.fallbackDraws,
          materialsUsed: Object.keys(this._diagnostics.materialTypes)
        },
        camera: camDiag ? Object.assign({}, camDiag) : {
          frames: this._diagnostics.cameraFrames,
          minScale: this._diagnostics.minScale,
          maxScale: this._diagnostics.maxScale,
          maxPan: this._diagnostics.maxPan,
          directive: this.cameraDirector.getDirective()
        }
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
      const w = opts.width || ctx.canvas?.width || this.width;
      const h = opts.height || ctx.canvas?.height || this.height;
      const dt = clamp(Number(opts.dt) || 1 / 60, 0.001, 0.1);
      const themeName = opts.theme ? ((opts.theme === 'light' || opts.theme === 'light_clean') ? 'light_clean' : 'dark_arcade') : this.theme;
      const tok = ARENA_THEMES[themeName] || ARENA_THEMES.dark_arcade;
      const simTime = typeof simState.simTime === 'number' ? simState.simTime : (simState.time || 0);

      // Update local impact flash decay (never mutates simState)
      this._decayImpacts(dt);
      const visualEvents = Array.isArray(simState.events)
        ? this._selectVisualEvents(simState.events, simTime)
        : [];

      // 1. Background (screen space)
      this._drawBackground(ctx, w, h, tok);

      // 2. Camera Director update & mobile-first safe framing
      const presentation = opts.presentation || (simState.arenaRevision === 4 ? 'cinematic' : 'classic');
      if (opts.timeline && this._editorialTimeline !== opts.timeline) {
        this.cameraDirector.setEditorialMarkers(opts.timeline.cameraMarkers || []);
        this._editorialTimeline = opts.timeline;
      }
      const directive = this.cameraDirector.update(simState, dt, opts);
      const v4 = simState.arenaRevision === 4;
      if (v4 && (!_CameraDirector?.marbleLayout || !_HUDRenderer?.drawMobileMarbleHUD || !MachineArt)) throw new Error('V4 presentation dependencies missing');
      const targetLayout = v4 ? _CameraDirector.marbleLayout(simState, w, h, directive) : this._worldLayout(simState, w, h, directive);
      const layout = v4 ? _CameraDirector.smoothMarbleFocus(this._mobileLayout, targetLayout, simState, dt) : targetLayout;
      this._mobileLayout = v4 ? layout : null;
      const proof = this._diagnostics;
      proof.frames++;
      if (v4 && presentation === 'cinematic') proof.cinematicFrames++;
      if (layout.course) {
        proof.courseFrames++; proof.courseStages[layout.stageId] = (proof.courseStages[layout.stageId] || 0)+1;
        proof.minCourseY=proof.minCourseY===null?layout.worldTop:Math.min(proof.minCourseY,layout.worldTop);
        proof.maxCourseY=proof.maxCourseY===null?layout.worldTop:Math.max(proof.maxCourseY,layout.worldTop);
      }
      if (Math.abs(layout.relativeZoom - 1) > 0.001 || layout.pan > 0.5) proof.cameraFrames++;
      proof.minScale = proof.minScale === null ? layout.scale : Math.min(proof.minScale, layout.scale);
      proof.maxScale = proof.maxScale === null ? layout.scale : Math.max(proof.maxScale, layout.scale);
      proof.maxPan = Math.max(proof.maxPan, layout.pan);
      if (v4) {
        if (layout.focus) proof.focusFrames++;
        const a = simState.arena, v = layout.viewport;
        const fraction = Math.min(v.width, (a.rightX - a.leftX) * layout.scale) *
          Math.min(v.height, (a.bottomY - a.topY) * layout.scale) / (w * h);
        proof.minArenaFraction = proof.minArenaFraction === null ? fraction : Math.min(proof.minArenaFraction, fraction);
      }
      ctx.save();
      if (v4) {
        const v = layout.viewport;
        ctx.beginPath(); ctx.rect(v.x, v.y, v.width, v.height); ctx.clip();
      }
      ctx.translate(
        Number.isFinite(layout.x) ? layout.x : 0,
        Number.isFinite(layout.y) ? layout.y : 0
      );
      const safeScale = (Number.isFinite(layout.scale) && layout.scale > 0) ? layout.scale : 1;
      ctx.scale(safeScale, safeScale);
      ctx.translate(
        Number.isFinite(layout.left) ? -layout.left : 0,
        Number.isFinite(layout.top) ? -layout.top : 0
      );

      // 3. World-space Arena, Hazards, Gates, Obstacles/Pegs, Balls
      this._drawArena(ctx, w, h, simState, tok);
      if (layout.course) this._drawCourseChambers(ctx,simState,tok);
      if (simState.mode === 'gravity_vs_chaos') this._drawGravityField(ctx, simState, tok);
      if (simState.mode === 'comeback_machine' && !v4) this._drawComebackMeter(ctx, simState, tok);
      this._drawHazards(ctx, simState, tok, simTime);
      this._drawGates(ctx, simState, tok);
      this._drawObstaclesAndPegs(ctx, simState, tok);
      if (v4) {
        // Physics stops at the result. Visual fragments can finish their
        // non-colliding trajectories during the short editorial hold.
        const extra = simState.isFinished && Number.isFinite(opts.timeline?.finishVideoTime) &&
          Number.isFinite(opts.videoTime) ? Math.max(0, opts.videoTime - opts.timeline.finishVideoTime) : 0;
        for (const ob of simState.obstacles || []) this._diagnostics.fragmentDraws +=
          MachineArt.drawFragments(ctx, ob, simTime + extra, !tok.isDark);
      }

      const allBalls = this._collectBalls(simState);
      // Cull only artwork fully outside the viewport; physics, events and scores
      // still include every ball. Preserve a margin for shadows and trails.
      const visibleBalls = layout.course ? allBalls.filter(b => b.y + b.radius + 80 >= layout.worldTop && b.y - b.radius - 80 <= layout.worldBottom) : allBalls;
      if (opts.showTrails !== false) this.fxEngine.emitBallTrails(visibleBalls);
      this._drawBalls(ctx, visibleBalls, simState, themeName, tok);

      // 4. World-space FXEngine
      if (visualEvents.length > 0) {
        this.fxEngine.processEvents(visualEvents, simTime, {editorialCaptions: v4, restrained: v4 && presentation === 'cinematic'});
      }
      this.fxEngine.update(dt);
      this.fxEngine.render(ctx, themeName);

      // 5. Restore camera before screen-space HUD
      ctx.restore();

      // 6. Screen-space HUDRenderer
      this.hudRenderer.render(ctx, simState, {
        width: w,
        height: h,
        theme: themeName,
        dt,
        videoTime: opts.videoTime,
        timeline: opts.timeline,
        presentation,
        layout
      });
    }

    _worldLayout(state, w, h, directive = {}) {
      return computeSafeWorldLayout(state, w, h, directive);
    }

    _decayImpacts(dt) {
      if (this._impactFlashes.size === 0) return;
      for (const [id, val] of this._impactFlashes.entries()) {
        const next = val - dt * 4.5;
        if (next <= 0) this._impactFlashes.delete(id);
        else this._impactFlashes.set(id, next);
      }
    }

    _recordImpactFromEvent(event) {
      if (!event || !event.data) return;
      const targetId = event.data.obstacleId || event.data.barrierId || event.data.gateId;
      if (targetId) {
        this._impactFlashes.set(targetId, clamp(event.intensity || 0.85, 0.3, 1.0));
      }
    }

    _selectVisualEvents(events, time) {
      if (events.length < this._eventCursor) {
        this._eventCursor = 0;
        this._lastVisualEvent.clear();
        this._impactFlashes.clear();
      }
      const result = [];
      while (this._eventCursor < events.length) {
        const event = events[this._eventCursor];
        if (event && event.time > time + 0.0001) break;
        this._eventCursor++;
        if (!event) continue;

        this._recordImpactFromEvent(event);

        const gap = {
          multiplication: 0.32,
          gate: 0.22,
          bounce: 0.12,
          elimination: 0.18,
          shield_block: 0.25
        }[event.type] || 0;
        const key = event.type + ':' + event.teamId;
        const last = this._lastVisualEvent.get(key) ?? -Infinity;
        if (event.time - last < gap) continue;
        this._lastVisualEvent.set(key, event.time);
        result.push(event);
      }
      return result;
    }

    _drawBackground(ctx, w, h, tok) {
      ctx.save();
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, tok.bgTop);
      grad.addColorStop(1, tok.bgBottom);
      ctx.fillStyle = grad;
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
      if (typeof ctx.createRadialGradient === 'function') {
        const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.28, w * 0.5, h * 0.5, h * 0.72);
        vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
        vig.addColorStop(1, tok.vignette);
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, w, h);
      }
      ctx.restore();
    }

    _drawArena(ctx, w, h, simState, tok) {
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
      floorGrad.addColorStop(0, tok.laneBgTop);
      floorGrad.addColorStop(1, tok.laneBgBottom);
      ctx.fillStyle = floorGrad;
      ctx.fill();

      // Recessed floor lip: static depth cue, no extra collision geometry.
      if (simState.arenaRevision===4) {
        ctx.save();
        const depth = ctx.createLinearGradient(leftX, topY, rightX, topY);
        depth.addColorStop(0, 'rgba(2,6,16,0.19)');
        depth.addColorStop(0.045, 'rgba(2,6,16,0)');
        depth.addColorStop(0.955, 'rgba(2,6,16,0)');
        depth.addColorStop(1, 'rgba(2,6,16,0.22)');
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
          ctx.fillStyle = hexToRgba(teams[i].color, tok.isDark ? 0.055 : 0.065);
          ctx.fillRect(lx, topY, lw, ah);
        }
        ctx.restore();

        this._drawModeBackdrop(ctx, leftX, topY, rightX, bottomY, aw, ah, simState, tok);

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
        this._drawModeBackdrop(ctx, leftX, topY, rightX, bottomY, aw, ah, simState, tok);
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
        this._drawFinishStrip(ctx, (leftX + rightX) * 0.5, finishY, aw - 20, 18, tok);
      }

      ctx.restore();
    }

    _drawCourseChambers(ctx,state,tok) {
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
        ctx.fillStyle=hexToRgba(pal.tint,tok.isDark?0.085:0.11);
        ctx.fillRect(x,y,width,sh);
        // Subtle architectural floor ribs
        ctx.strokeStyle=pal.band;ctx.lineWidth=1.5;
        ctx.beginPath();
        for(let ry=y+180;ry<y+sh-80;ry+=220){ctx.moveTo(x+16,ry);ctx.lineTo(x+width-16,ry);}
        ctx.stroke();
        ctx.strokeStyle=hexToRgba(pal.tint,0.72);ctx.lineWidth=4;
        ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+width,y);ctx.stroke();
        ctx.font='800 36px Inter, Arial, sans-serif';ctx.textAlign='center';ctx.textBaseline='top';
        ctx.fillStyle=tok.isDark?'#aabccb':'#41576b';
        ctx.fillText(stage.label,a.centerX,y+12,width-35);
      });
      ctx.restore();
    }

    _drawModeBackdrop(ctx, leftX, topY, rightX, bottomY, aw, ah, simState, tok) {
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

    _drawGravityField(ctx, state, tok) {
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
          ctx.strokeStyle = hexToRgba(accent, tok && !tok.isDark ? 0.24 : 0.22);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(x, y, 54, 0, Math.PI * 2);
          ctx.stroke();

          // Vector shaft + dual directional chevrons aligned to actual gravity vector
          ctx.strokeStyle = hexToRgba(accent, tok && !tok.isDark ? 0.42 : 0.36);
          ctx.lineWidth = 4.5;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x - ux * 38, y - uy * 38);
          ctx.lineTo(x + ux * 38, y + uy * 38);
          // Lead chevron
          ctx.moveTo(x + ux * 16 + px * 18, y + uy * 16 + py * 18);
          ctx.lineTo(x + ux * 38, y + uy * 38);
          ctx.lineTo(x + ux * 16 - px * 18, y + uy * 16 - py * 18);
          // Trailing chevron
          ctx.moveTo(x - ux * 4 + px * 14, y - uy * 4 + py * 14);
          ctx.lineTo(x + ux * 14, y + uy * 14);
          ctx.lineTo(x - ux * 4 - px * 14, y - uy * 4 - py * 14);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    _drawComebackMeter(ctx, simState, tok) {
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

    _drawFinishStrip(ctx, cx, cy, width, height, tok) {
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

    _drawHazards(ctx, simState, tok, simTime) {
      const hazards = Array.isArray(simState.hazards) ? simState.hazards : [];
      if (hazards.length === 0) return;

      ctx.save();
      for (let i = 0; i < hazards.length; i++) {
        const hz = hazards[i];
        if (!hz || hz.active === false) continue;

        const accent = hz.color || tok.hazardStroke;
        if (typeof hz.radius === 'number') {
          const r = hz.radius;
          // Contact shadow
          ctx.fillStyle = tok.obstacleShadow;
          ctx.beginPath();
          ctx.arc(hz.x + 5, hz.y + 7, r, 0, Math.PI * 2);
          ctx.fill();

          // Metallic sweeper core
          ctx.fillStyle = tok.hazardMetal;
          ctx.beginPath();
          ctx.arc(hz.x, hz.y, r, 0, Math.PI * 2);
          ctx.fill();

          // Hazard danger ring
          ctx.fillStyle = hexToRgba(accent, 0.28);
          ctx.beginPath();
          ctx.arc(hz.x, hz.y, r * 0.78, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = accent;
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.arc(hz.x, hz.y, r - 1.5, 0, Math.PI * 2);
          ctx.stroke();

          // Rotating indicator spokes
          const spin = (simTime || 0) * 3.2;
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
          ctx.lineWidth = 2;
          for (let k = 0; k < 4; k++) {
            const a = spin + k * (Math.PI * 0.5);
            ctx.beginPath();
            ctx.moveTo(hz.x + Math.cos(a) * r * 0.25, hz.y + Math.sin(a) * r * 0.25);
            ctx.lineTo(hz.x + Math.cos(a) * r * 0.72, hz.y + Math.sin(a) * r * 0.72);
            ctx.stroke();
          }

          // Center hub
          ctx.fillStyle = accent;
          ctx.beginPath();
          ctx.arc(hz.x, hz.y, Math.max(4, r * 0.22), 0, Math.PI * 2);
          ctx.fill();
        } else {
          const hw = hz.w || hz.width || 80;
          const hh = hz.h || hz.height || 24;
          const x0 = hz.x - hw * 0.5;
          const y0 = hz.y - hh * 0.5;

          ctx.fillStyle = tok.obstacleShadow;
          drawRoundedRect(ctx, x0 + 3, y0 + 4, hw, hh, 6);
          ctx.fill();

          drawRoundedRect(ctx, x0, y0, hw, hh, 6);
          ctx.fillStyle = hz.color ? hexToRgba(hz.color, 0.25) : tok.hazardFill;
          ctx.fill();
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = accent;
          ctx.stroke();

          // Spike teeth & riveted mounting rail along vertical spike walls
          if (hh > hw * 2) {
            const isLeft = hz.lane === 'left' || hz.x < 540;
            const toothStep = 36;

            // Metallic mounting rail inside the spike_wall hitbox
            ctx.fillStyle = tok.hazardMetal;
            ctx.fillRect(x0 + 3, y0 + 6, Math.max(4, hw - 6), Math.max(8, hh - 12));

            ctx.fillStyle = accent;
            ctx.beginPath();
            for (let ty = y0 + 12; ty < y0 + hh - 12; ty += toothStep) {
              if (isLeft) {
                ctx.moveTo(x0 + hw, ty - 8);
                ctx.lineTo(x0 + hw + 10, ty);
                ctx.lineTo(x0 + hw, ty + 8);
              } else {
                ctx.moveTo(x0, ty - 8);
                ctx.lineTo(x0 - 10, ty);
                ctx.lineTo(x0, ty + 8);
              }
            }
            ctx.fill();

            // Rivets along mounting rail
            ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
            for (let ry = y0 + 24; ry < y0 + hh - 16; ry += 54) {
              ctx.beginPath();
              ctx.arc(hz.x, ry, 2.2, 0, Math.PI * 2);
              ctx.fill();
            }
          }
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

      const arena = simState.arena || {};
      const arenaLeft = typeof arena.leftX === 'number' ? arena.leftX : 60;
      const arenaRight = typeof arena.rightX === 'number' ? arena.rightX : 1020;

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (let i = 0; i < gates.length; i++) {
        const g = gates[i];
        if (!g || g.broken || g.destroyed) continue;

        const gw = g.w || g.width || 120;
        const gh = Math.max(26, g.h || g.height || 34);
        const gx = typeof g.x === 'number' ? g.x : 540;
        const gy = typeof g.y === 'number' ? g.y : 600;
        const flash = g.id ? (this._impactFlashes.get(g.id) || 0) : 0;

        if (g.kind === 'finish') {
          this._drawFinishStrip(ctx, gx, gy, gw - 16, Math.max(18, gh * 0.75), tok);
          continue;
        }

        if (g.kind === 'narrowing') {
          if (simState.arenaRevision === 4 && MachineArt?.drawJaw?.(ctx, g, arenaLeft, arenaRight, flash, tok)) {
            continue;
          }
          // Physical collision is the two walls outside [gx - gw/2, gx + gw/2]
          const openLeft = gx - gw * 0.5;
          const openRight = gx + gw * 0.5;
          const leftWallW = Math.max(0, openLeft - arenaLeft);
          const rightWallW = Math.max(0, arenaRight - openRight);
          const jawH = Math.max(24, gh);

          // Left & right mechanical jaws
          const jaws = [
            { x: arenaLeft, w: leftWallW },
            { x: openRight, w: rightWallW }
          ];
          for (let j = 0; j < jaws.length; j++) {
            const jaw = jaws[j];
            if (jaw.w <= 4) continue;
            ctx.fillStyle = tok.obstacleShadow;
            drawRoundedRect(ctx, jaw.x + 2, gy - jawH * 0.5 + 4, jaw.w, jawH, 6);
            ctx.fill();

            drawRoundedRect(ctx, jaw.x, gy - jawH * 0.5, jaw.w, jawH, 6);
            ctx.fillStyle = tok.jawFill;
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = tok.obstacleStroke;
            ctx.stroke();

            // Top bevel highlight
            ctx.fillStyle = tok.obstacleBevel;
            ctx.fillRect(jaw.x + 4, gy - jawH * 0.5 + 2, Math.max(0, jaw.w - 8), 3);
          }

          // Opening threshold indicator + gap readout
          const gapColor = flash > 0 ? '#facc15' : '#38bdf8';
          ctx.strokeStyle = hexToRgba(gapColor, 0.55 + flash * 0.4);
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(openLeft, gy);
          ctx.lineTo(openRight, gy);
          ctx.stroke();

          // Jaw bumper endcaps
          ctx.fillStyle = gapColor;
          ctx.fillRect(openLeft - 4, gy - jawH * 0.5 - 2, 6, jawH + 4);
          ctx.fillRect(openRight - 2, gy - jawH * 0.5 - 2, 6, jawH + 4);
          continue;
        }

        if (simState.arenaRevision === 4 && MachineArt?.drawSensor(ctx, g, simState.simTime, !tok.isDark)) {
          this._diagnostics.sensorDraws++;
          continue;
        }
        // Standard / Multiplier / Speed / Add Gate or Tile
        const borderColor = g.color || (g.kind === 'multiply' ? '#c084fc' : (g.kind === 'speed' ? '#4ade80' : '#38bdf8'));
        const drawH = Math.max(36, gh);
        const x0 = gx - gw * 0.5;
        const y0 = gy - drawH * 0.5;

        // Shadow
        ctx.fillStyle = tok.obstacleShadow;
        drawRoundedRect(ctx, x0 + 3, y0 + 5, gw, drawH, 10);
        ctx.fill();

        // Translucent gate body
        drawRoundedRect(ctx, x0, y0, gw, drawH, 10);
        ctx.fillStyle = tok.gateBg;
        ctx.fill();

        // Tinted energy fill
        ctx.fillStyle = hexToRgba(borderColor, 0.16 + flash * 0.24);
        ctx.fill();

        ctx.lineWidth = 2.5 + flash * 1.5;
        ctx.strokeStyle = borderColor;
        ctx.stroke();

        // Top bevel highlight
        ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.fillRect(x0 + 10, y0 + 2, Math.max(0, gw - 20), 2);

        // Mode-specific gate internals (100% aligned to [x0, x0 + gw] aperture)
        if (g.kind === 'multiply') {
          // Cloning chamber: dual mitosis rings flanking center badge
          ctx.strokeStyle = hexToRgba(borderColor, 0.55);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(x0 + 28, gy, 9, 0, Math.PI * 2);
          ctx.arc(x0 + gw - 28, gy, 9, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = hexToRgba(borderColor, 0.65);
          ctx.beginPath();
          ctx.arc(x0 + 24, gy, 3.2, 0, Math.PI * 2);
          ctx.arc(x0 + 32, gy, 3.2, 0, Math.PI * 2);
          ctx.arc(x0 + gw - 32, gy, 3.2, 0, Math.PI * 2);
          ctx.arc(x0 + gw - 24, gy, 3.2, 0, Math.PI * 2);
          ctx.fill();
        } else if (g.kind === 'speed') {
          // Turbo speed gate: downward accelerator chevrons flanking TURBO label
          ctx.strokeStyle = hexToRgba(borderColor, 0.72);
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          for (const cx of [x0 + 26, x0 + gw - 26]) {
            ctx.moveTo(cx - 8, gy - 7);
            ctx.lineTo(cx, gy);
            ctx.lineTo(cx + 8, gy - 7);
            ctx.moveTo(cx - 8, gy + 1);
            ctx.lineTo(cx, gy + 8);
            ctx.lineTo(cx + 8, gy + 1);
          }
          ctx.stroke();
        }

        // Side mechanical pylons
        ctx.fillStyle = borderColor;
        drawRoundedRect(ctx, x0 - 4, y0 - 2, 8, drawH + 4, 4);
        ctx.fill();
        drawRoundedRect(ctx, x0 + gw - 4, y0 - 2, 8, drawH + 4, 4);
        ctx.fill();

        const label = g.label || (g.op ? `${g.op}${g.value ?? ''}` : (typeof g.hp === 'number' ? `HP ${Math.ceil(g.hp)}` : 'GATE'));
        ctx.fillStyle = tok.gateText;
        ctx.font = '800 28px "Inter", "Segoe UI", Arial, sans-serif';
        ctx.fillText(String(label), gx, gy + 1, Math.max(20, gw - 64));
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
        if (simState.arenaRevision === 4 && ob.tileType && MachineArt?.drawMachine(ctx, ob)) {
          this._diagnostics.machineDraws++;
          if (ob.pulse > 0.05) this._diagnostics.machineReactionDraws++;
          continue;
        }
        if (ob.broken) continue;
        const flash = ob.id ? (this._impactFlashes.get(ob.id) || 0) : 0;

        if (ob.kind === 'rotator') {
          if (simState.arenaRevision === 4 && MachineArt?.drawGearRotator?.(ctx, ob, tok, flash)) {
            this._diagnostics.machineDraws++;
            if (ob.pulse > 0.05) this._diagnostics.machineReactionDraws++;
            continue;
          }
          this._drawRotator(ctx, ob, tok, flash);
          continue;
        }

        if (ob.kind === 'peg' || typeof ob.radius === 'number') {
          this._drawPeg(ctx, ob, tok, flash);
          continue;
        }

        // Rectangular obstacle or breakable barrier
        const ow = ob.w || ob.width || 90;
        const oh = ob.h || ob.height || 24;
        const x0 = ob.x - ow * 0.5;
        const y0 = ob.y - oh * 0.5;

        // Contact shadow
        ctx.fillStyle = tok.obstacleShadow;
        drawRoundedRect(ctx, x0 + 4, y0 + 6, ow, oh, 6);
        ctx.fill();

        // Beveled body gradient
        const barGrad = ctx.createLinearGradient(x0, y0, x0, y0 + oh);
        barGrad.addColorStop(0, ob.color || tok.obstacleTop);
        barGrad.addColorStop(1, tok.obstacleBottom);
        drawRoundedRect(ctx, x0, y0, ow, oh, 6);
        ctx.fillStyle = barGrad;
        ctx.fill();

        if (flash > 0) {
          ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.35).toFixed(3)})`;
          ctx.fill();
        }

        ctx.strokeStyle = flash > 0 ? '#facc15' : tok.obstacleStroke;
        ctx.lineWidth = 2;
        ctx.stroke();

        // Top-left bevel highlight
        ctx.fillStyle = tok.obstacleBevel;
        ctx.fillRect(x0 + 6, y0 + 2, Math.max(0, ow - 12), 2.5);

        if (ob.kind === 'barrier' && ob.maxHp > 0) {
          const fraction = clamp(ob.hp / ob.maxHp, 0, 1);

          // Layered stone/metal fortress block armor plate + rivets
          if (ow >= 80 && oh >= 32) {
            drawRoundedRect(ctx, x0 + 5, y0 + 5, ow - 10, oh - 12, 4);
            ctx.fillStyle = tok.isDark ? 'rgba(15, 23, 42, 0.28)' : 'rgba(255, 255, 255, 0.22)';
            ctx.fill();
            ctx.strokeStyle = tok.isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(15, 23, 42, 0.18)';
            ctx.lineWidth = 1.2;
            ctx.stroke();

            // Subtle masonry/armor plate seam
            ctx.strokeStyle = tok.isDark ? 'rgba(2, 6, 23, 0.35)' : 'rgba(51, 65, 85, 0.22)';
            ctx.beginPath();
            ctx.moveTo(ob.x, y0 + 6);
            ctx.lineTo(ob.x, y0 + oh - 12);
            ctx.stroke();

            // 4 corner metallic rivets
            ctx.fillStyle = tok.isDark ? 'rgba(226, 232, 240, 0.55)' : 'rgba(51, 65, 85, 0.55)';
            const rxOff = 10;
            const ryOff = 9;
            for (const [rx, ry] of [
              [x0 + rxOff, y0 + ryOff],
              [x0 + ow - rxOff, y0 + ryOff],
              [x0 + rxOff, y0 + oh - 13],
              [x0 + ow - rxOff, y0 + oh - 13]
            ]) {
              ctx.beginPath();
              ctx.arc(rx, ry, 2.2, 0, Math.PI * 2);
              ctx.fill();
            }
          }

          // Procedural surface cracks as barrier takes damage
          if (fraction < 0.88) {
            this._drawBarrierCracks(ctx, ob, x0, y0, ow, oh, fraction);
          }

          // Integrated high-contrast framed health bar
          const hpColor = fraction > 0.55 ? '#fbbf24' : (fraction > 0.25 ? '#f97316' : '#ef4444');
          ctx.fillStyle = 'rgba(2, 6, 23, 0.72)';
          ctx.fillRect(x0 + 5, y0 + oh - 9, Math.max(0, ow - 10), 6);
          ctx.fillStyle = hpColor;
          ctx.fillRect(x0 + 6, y0 + oh - 8, Math.max(0, (ow - 12) * fraction), 4);

          // Crisp HP label
          ctx.fillStyle = tok.gateText;
          ctx.font = '800 28px "Inter", "Segoe UI", Arial, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillText(String(Math.ceil(ob.hp)), ob.x, y0 - 5);
        }
      }

      for (let i = 0; i < pegs.length; i++) {
        const peg = pegs[i];
        if (!peg) continue;
        const flash = peg.id ? (this._impactFlashes.get(peg.id) || 0) : 0;
        this._drawPeg(ctx, peg, tok, flash);
      }
      ctx.restore();
    }

    _drawRotator(ctx, ob, tok, flash) {
      const len = ob.length || 180;
      const thick = ob.thickness || 18;
      const rad = thick * 0.5;
      const angle = ob.angle || 0;

      // Shadow in world space
      ctx.save();
      ctx.translate(ob.x + 4, ob.y + 6);
      if (typeof ctx.rotate === 'function') ctx.rotate(angle);
      ctx.fillStyle = tok.obstacleShadow;
      drawRoundedRect(ctx, -len * 0.5, -thick * 0.5, len, thick, rad);
      ctx.fill();
      ctx.restore();

      // Rotator bar
      ctx.save();
      ctx.translate(ob.x, ob.y);
      if (typeof ctx.rotate === 'function') ctx.rotate(angle);

      const barGrad = ctx.createLinearGradient(0, -thick * 0.5, 0, thick * 0.5);
      barGrad.addColorStop(0, tok.obstacleTop);
      barGrad.addColorStop(1, tok.obstacleBottom);
      ctx.fillStyle = barGrad;
      drawRoundedRect(ctx, -len * 0.5, -thick * 0.5, len, thick, rad);
      ctx.fill();

      ctx.strokeStyle = flash > 0 ? '#facc15' : tok.obstacleStroke;
      ctx.lineWidth = 2;
      ctx.stroke();

      // Top edge specular strip
      ctx.fillStyle = tok.obstacleBevel;
      ctx.fillRect(-len * 0.5 + rad, -thick * 0.5 + 2, Math.max(0, len - thick), 2.5);

      // Mechanical survival paddle end-bumpers
      if (ob.id && String(ob.id).startsWith('survival_paddle_')) {
        ctx.fillStyle = '#f59e0b';
        drawRoundedRect(ctx, -len * 0.5 + 3, -thick * 0.5 + 3, 22, thick - 6, 4);
        ctx.fill();
        drawRoundedRect(ctx, len * 0.5 - 25, -thick * 0.5 + 3, 22, thick - 6, 4);
        ctx.fill();
      }

      // Center axle hub
      ctx.fillStyle = tok.pegCore;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(5, thick * 0.38), 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = tok.obstacleStroke;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.restore();
    }

    _drawPeg(ctx, peg, tok, flash) {
      const r = peg.radius || 10;
      // Contact shadow (down-right)
      ctx.fillStyle = tok.pegShadow;
      ctx.beginPath();
      ctx.arc(peg.x + r * 0.25, peg.y + r * 0.32, r, 0, Math.PI * 2);
      ctx.fill();

      // Machined peg body
      if (typeof ctx.createRadialGradient === 'function') {
        const g = ctx.createRadialGradient(peg.x - r * 0.3, peg.y - r * 0.3, Math.max(1, r * 0.1), peg.x, peg.y, r);
        g.addColorStop(0, peg.color || tok.pegCore);
        g.addColorStop(0.7, peg.color || tok.pegFill);
        g.addColorStop(1, tok.obstacleBottom);
        ctx.fillStyle = g;
      } else {
        ctx.fillStyle = peg.color || tok.pegFill;
      }
      ctx.beginPath();
      ctx.arc(peg.x, peg.y, r, 0, Math.PI * 2);
      ctx.fill();

      // Impact flash overlay
      if (flash > 0) {
        ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.55).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(peg.x, peg.y, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Crisp specular pip + outer rim
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.beginPath();
      ctx.arc(peg.x - r * 0.3, peg.y - r * 0.3, Math.max(1.5, r * 0.22), 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = flash > 0 ? '#facc15' : tok.pegStroke;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(peg.x, peg.y, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    _drawBarrierCracks(ctx, ob, x0, y0, ow, oh, fraction) {
      const seed = hashStr(ob.id || `${ob.x}_${ob.y}`);
      const crackCount = fraction < 0.30 ? 7 : (fraction < 0.58 ? 4 : 2);
      ctx.save();
      ctx.strokeStyle = fraction < 0.30 ? 'rgba(239, 68, 68, 0.65)' : 'rgba(15, 23, 42, 0.78)';
      ctx.lineWidth = fraction < 0.30 ? 2.5 : 2;
      ctx.beginPath();
      for (let c = 0; c < crackCount; c++) {
        const h = (seed + c * 2654435761) >>> 0;
        const cx = x0 + 20 + ((h % 100) / 100) * Math.max(10, ow - 40);
        const cy = (c % 2 === 0) ? y0 + 2 : y0 + oh - 10;
        const dir = (c % 2 === 0) ? 1 : -1;
        const dx = (((h >>> 8) % 26) - 13);
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + dx * 0.5, cy + dir * oh * 0.38);
        ctx.lineTo(cx + dx, cy + dir * oh * 0.68);
      }
      ctx.stroke();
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

    _drawBalls(ctx, balls, simState, themeName, tok) {
      if (!balls || balls.length === 0) return;
      const teamMap = new Map();
      const teams = simState.teams || simState.competitors || [];
      for (let i = 0; i < teams.length; i++) {
        if (teams[i] && teams[i].id) teamMap.set(teams[i].id, teams[i]);
      }

      ctx.save();
      for (let i = 0; i < balls.length; i++) {
        const b = balls[i];
        if (!b || b.eliminated) continue;

        if (_Materials && typeof _Materials.drawMarble === 'function') {
          const material = _Materials.resolveBallMaterial(b, teamMap);
          this._diagnostics.materialDraws++;
          this._diagnostics.materialTypes[material] = (this._diagnostics.materialTypes[material] || 0) + 1;
          _Materials.drawMarble(ctx, b, {
            material,
            themeName,
            teamMap,
            spriteCache: this._spriteCache
          });
        } else {
          if (this.requirePremium) throw new Error('Premium material draw unavailable');
          this._diagnostics.fallbackDraws++;
          // Lightweight fallback when MarbleLabMaterials is not loaded
          const r = b.radius || 14;
          const color = b.color || '#c084fc';
          ctx.fillStyle = tok.isDark ? 'rgba(2, 6, 23, 0.45)' : 'rgba(15, 23, 42, 0.22)';
          ctx.beginPath();
          ctx.arc(b.x + r * 0.26, b.y + r * 0.34, r * 0.98, 0, Math.PI * 2);
          ctx.fill();

          if (b.hasShield || (typeof b.shield === 'number' && b.shield > 0)) {
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 2.6;
            ctx.beginPath();
            ctx.arc(b.x, b.y, r + 4.5, 0, Math.PI * 2);
            ctx.stroke();
          }

          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
          ctx.beginPath();
          ctx.arc(b.x - r * 0.3, b.y - r * 0.3, Math.max(2, r * 0.28), 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = tok.wallStroke;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  if (typeof window !== 'undefined') {
    window.MarbleLabRenderer = MarbleLabRenderer;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { MarbleLabRenderer, computeSafeWorldLayout };
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
