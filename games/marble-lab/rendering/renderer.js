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

  const createArenaArt = typeof module === 'object' && module.exports ? require('./arena-art') : root.createArenaArt;
  const createObstacleArt = typeof module === 'object' && module.exports ? require('./obstacle-art') : root.createObstacleArt;
  if (!createArenaArt || !createObstacleArt) throw new Error('Marble Lab world art modules missing');
  const arenaArt = createArenaArt({ clamp, hexToRgba, drawRoundedRect, MODE_ENVIRONMENTS });
  const obstacleArt = createObstacleArt({ clamp, hexToRgba, drawRoundedRect, hashStr, MachineArt });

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
        spriteCache:this._spriteCache?.getStats?.()||null,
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
        spriteCache:this._spriteCache?.getStats?.()||null,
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

      // 4. World-space FXEngine (clipped to arena interior when not scrolling)
      if (visualEvents.length > 0) {
        this.fxEngine.processEvents(visualEvents, simTime, {editorialCaptions: v4, restrained: v4 && presentation === 'cinematic'});
      }
      this.fxEngine.update(dt);
      ctx.save();
      if (!layout.course && simState.arena) {
        const a = simState.arena;
        const lx = typeof a.leftX === 'number' ? a.leftX : 48;
        const rx = typeof a.rightX === 'number' ? a.rightX : w - 48;
        const ty = typeof a.topY === 'number' ? a.topY : 256;
        const by = typeof a.bottomY === 'number' ? a.bottomY : h - 120;
        drawRoundedRect(ctx, lx - 6, ty - 6, (rx - lx) + 12, (by - ty) + 12, 26);
        if (typeof ctx.clip === 'function') ctx.clip();
      }
      this.fxEngine.render(ctx, themeName);
      ctx.restore();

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
        episode: opts.episode,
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

    _drawBackground(ctx, w, h, tok) { return arenaArt._drawBackground(this, ctx, w, h, tok); }
    _drawArena(ctx, w, h, simState, tok) { return arenaArt._drawArena(this, ctx, w, h, simState, tok); }
    _drawCourseChambers(ctx,state,tok) { return arenaArt._drawCourseChambers(this, ctx, state, tok); }
    _drawModeBackdrop(ctx, leftX, topY, rightX, bottomY, aw, ah, simState, tok) { return arenaArt._drawModeBackdrop(this, ctx, leftX, topY, rightX, bottomY, aw, ah, simState, tok); }
    _drawGravityField(ctx, state, tok) { return arenaArt._drawGravityField(this, ctx, state, tok); }
    _drawComebackMeter(ctx, simState, tok) { return arenaArt._drawComebackMeter(this, ctx, simState, tok); }
    _drawFinishStrip(ctx, cx, cy, width, height, tok) { return arenaArt._drawFinishStrip(this, ctx, cx, cy, width, height, tok); }

    _drawHazards(ctx, simState, tok, simTime) { return obstacleArt._drawHazards(this, ctx, simState, tok, simTime); }
    _drawGates(ctx, simState, tok) { return obstacleArt._drawGates(this, ctx, simState, tok); }
    _drawObstaclesAndPegs(ctx, simState, tok) { return obstacleArt._drawObstaclesAndPegs(this, ctx, simState, tok); }
    _drawRotator(ctx, ob, tok, flash) { return obstacleArt._drawRotator(this, ctx, ob, tok, flash); }
    _drawPeg(ctx, peg, tok, flash) { return obstacleArt._drawPeg(this, ctx, peg, tok, flash); }
    _drawBarrierCracks(ctx, ob, x0, y0, ow, oh, fraction) { return obstacleArt._drawBarrierCracks(this, ctx, ob, x0, y0, ow, oh, fraction); }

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

      const winnerId = simState.isFinished && simState.result?.winnerId ? simState.result.winnerId : null;
      ctx.save();
      for (let i = 0; i < balls.length; i++) {
        const b = balls[i];
        if (!b || b.eliminated) continue;
        const isWinnerBall = winnerId && b.teamId === winnerId;
        const isLoserBall = winnerId && b.teamId !== winnerId;

        ctx.save();
        if (isLoserBall) ctx.globalAlpha = 0.52;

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
        if (isWinnerBall) {
          const r = b.radius || 14;
          ctx.strokeStyle = 'rgba(250, 204, 21, 0.92)';
          ctx.lineWidth = Math.max(3, r * 0.25);
          ctx.beginPath();
          ctx.arc(b.x, b.y, r + 5.5, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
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
