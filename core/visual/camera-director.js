// Core Visual - Camera Director
// Smooth-damped panX/panY, dynamic zoom (1.0..1.25), close-finish emphasis,
// controlled micro-shake using isolated deterministic fxRng (never mutates sim PRNG),
// and CameraDirective emission.

(function (root) {
  'use strict';

  function clamp(val, min, max) {
    return val < min ? min : (val > max ? max : val);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  // Isolated deterministic PRNG (Mulberry32) for camera micro-shake only.
  function createFxRng(seed) {
    let s = (seed >>> 0) || 0x9e3779b9;
    return function nextFloat() {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const DEFAULT_OPTIONS = {
    width: 1080,
    height: 1920,
    minZoom: 1.0,
    maxZoom: 1.25,
    maxPanX: 90,
    maxPanY: 140,
    damping: 0.1,
    shakeDecay: 0.86,
    maxShakePx: 9,
    fxSeed: 42197
  };

  class CameraDirector {
    constructor(options = {}) {
      this.opts = Object.assign({}, DEFAULT_OPTIONS, options);
      this.minZoom = clamp(this.opts.minZoom, 1.0, 1.25);
      this.maxZoom = clamp(this.opts.maxZoom, this.minZoom, 1.25);
      this.fxRng = createFxRng(this.opts.fxSeed);
      this.reset();
    }

    reset() {
      this.camera = {
        panX: 0,
        panY: 0,
        zoom: 1.0,
        targetPanX: 0,
        targetPanY: 0,
        targetZoom: 1.0
      };
      this.shake = {
        intensity: 0,
        x: 0,
        y: 0
      };
      this.focusTeam = null;
      this.reason = 'opening_frame';
      this.lastTime = 0;
      this.lastProcessedEventIndex = 0;
      this.directives = [];
      this.currentDirective = this._buildDirective(0);
    }

    _buildDirective(time) {
      return {
        time: Number((time || 0).toFixed(4)),
        panX: Number(this.camera.panX.toFixed(2)),
        panY: Number(this.camera.panY.toFixed(2)),
        zoom: Number(clamp(this.camera.zoom, this.minZoom, this.maxZoom).toFixed(4)),
        shake: Number(clamp(this.shake.intensity, 0, 1).toFixed(4)),
        focusTeam: this.focusTeam,
        reason: this.reason
      };
    }

    /**
     * Trigger a controlled micro-shake impulse (0.0 .. 1.0).
     */
    addShake(amount) {
      const clamped = clamp(Number(amount) || 0, 0, 1);
      if (clamped > this.shake.intensity) {
        this.shake.intensity = clamped;
      }
    }

    /**
     * Update camera state from simState without mutating simState or its PRNG.
     * @param {object} simState
     * @param {number} [dt=1/60]
     * @returns {object} CameraDirective
     */
    update(simState, dt = 1 / 60) {
      const state = simState || {};
      const t = typeof state.simTime === 'number'
        ? state.simTime
        : (typeof state.time === 'number' ? state.time : 0);
      const dur = state.durationSeconds || (state.concept && state.concept.rules && state.concept.rules.targetDurationSeconds) || 24;
      const w = state.width || this.opts.width;
      const h = state.height || this.opts.height;
      const cx = w * 0.5;
      const cy = h * 0.5;

      // 1. Inspect new events for tactile micro-shake triggers
      const events = Array.isArray(state.events) ? state.events : [];
      if (events.length < this.lastProcessedEventIndex) {
        this.lastProcessedEventIndex = 0;
      }
      for (let i = this.lastProcessedEventIndex; i < events.length; i++) {
        const evt = events[i];
        if (!evt) continue;
        if (evt.type === 'barrier_break' || evt.type === 'elimination') {
          this.addShake(clamp((evt.intensity || 0.7) * 0.75, 0.25, 0.85));
        } else if (evt.type === 'comeback_trigger' || evt.type === 'finish') {
          this.addShake(0.65);
        } else if (evt.type === 'shield_block' || evt.type === 'gravity_shift') {
          this.addShake(0.32);
        }
      }
      this.lastProcessedEventIndex = events.length;

      // 2. Analyze active competitors / balls / lanes
      const competitors = this._extractCompetitors(state);
      const balls = this._extractBalls(state);

      let targetPanX = 0;
      let targetPanY = 0;
      let targetZoom = 1.03;
      let focusTeam = null;
      let reason = 'active_tracking';

      if (state.winner || state.finished) {
        // Winner / loop card framing: pull back cleanly so HUD & arena are legible
        targetZoom = 1.0;
        targetPanX = 0;
        targetPanY = -12;
        focusTeam = state.winner || null;
        reason = 'winner_celebration';
      } else if (t < 1.8) {
        // Opening hook framing: slight engaging push-in centered on upper action
        targetZoom = 1.05;
        targetPanX = 0;
        targetPanY = 24;
        reason = 'opening_hook';
      } else {
        // Compute action centroid from active balls
        if (balls.length > 0) {
          let sumX = 0;
          let sumY = 0;
          let maxY = -Infinity;
          for (let i = 0; i < balls.length; i++) {
            const b = balls[i];
            sumX += b.x;
            sumY += b.y;
            if (b.y > maxY) maxY = b.y;
          }
          const avgX = sumX / balls.length;
          const avgY = sumY / balls.length;
          const actionY = lerp(avgY, maxY, 0.35);

          // Pan opposite to offset so action moves toward center, bounded safely
          targetPanX = clamp((cx - avgX) * 0.22, -this.opts.maxPanX, this.opts.maxPanX);
          targetPanY = clamp((cy - actionY) * 0.18, -this.opts.maxPanY, this.opts.maxPanY);
        }

        // Dynamic escalation zoom over match arc
        const progress = clamp(t / Math.max(1, dur), 0, 1);
        targetZoom = 1.03 + Math.sin(progress * Math.PI) * 0.08;

        // Close-finish / tight-race emphasis
        const closeness = this._computeCloseness(competitors, state);
        if (closeness.isCloseFinish) {
          targetZoom = Math.max(targetZoom, 1.18 + closeness.urgency * 0.07);
          targetPanX = clamp(targetPanX * 0.5, -this.opts.maxPanX * 0.5, this.opts.maxPanX * 0.5);
          reason = 'close_finish_emphasis';
        } else if (closeness.leaderId) {
          focusTeam = closeness.leaderId;
        }

        // Slow-motion climax boost if engine sets timeScale < 0.95
        if (typeof state.timeScale === 'number' && state.timeScale < 0.95) {
          targetZoom = Math.max(targetZoom, 1.2);
          reason = 'climax_slowmo';
        }
      }

      // Clamp targets strictly to contract bounds
      this.camera.targetZoom = clamp(targetZoom, this.minZoom, this.maxZoom);
      // Scale pan bounds with available zoom margin to avoid clipping arena edges
      const zoomFactor = clamp((this.camera.targetZoom - 1.0) / 0.25, 0.25, 1.0);
      const effMaxPanX = this.opts.maxPanX * zoomFactor;
      const effMaxPanY = this.opts.maxPanY * zoomFactor;
      this.camera.targetPanX = clamp(targetPanX, -effMaxPanX, effMaxPanX);
      this.camera.targetPanY = clamp(targetPanY, -effMaxPanY, effMaxPanY);

      // Smooth frame-rate-independent damping
      const frameStep = clamp((dt || 1 / 60) * 60, 0.1, 4.0);
      const alpha = 1 - Math.pow(1 - this.opts.damping, frameStep);

      this.camera.zoom = clamp(
        lerp(this.camera.zoom, this.camera.targetZoom, alpha),
        this.minZoom,
        this.maxZoom
      );
      this.camera.panX = clamp(
        lerp(this.camera.panX, this.camera.targetPanX, alpha),
        -this.opts.maxPanX,
        this.opts.maxPanX
      );
      this.camera.panY = clamp(
        lerp(this.camera.panY, this.camera.targetPanY, alpha),
        -this.opts.maxPanY,
        this.opts.maxPanY
      );

      // Update controlled micro-shake using isolated fxRng
      if (this.shake.intensity > 0.02) {
        const decay = Math.pow(this.opts.shakeDecay, frameStep);
        this.shake.intensity = clamp(this.shake.intensity * decay, 0, 1);
        const angle = this.fxRng() * Math.PI * 2;
        const mag = this.shake.intensity * this.opts.maxShakePx;
        this.shake.x = Math.cos(angle) * mag;
        this.shake.y = Math.sin(angle) * mag;
      } else {
        this.shake.intensity = 0;
        this.shake.x = 0;
        this.shake.y = 0;
      }

      this.focusTeam = focusTeam;
      this.reason = reason;
      this.lastTime = t;

      const directive = this._buildDirective(t);
      this.currentDirective = directive;
      this.directives.push(directive);
      if (this.directives.length > 3600) {
        this.directives.shift();
      }
      return directive;
    }

    _extractBalls(state) {
      if (Array.isArray(state.balls)) return state.balls;
      const list = [];
      if (state.lanes && typeof state.lanes === 'object') {
        const keys = Object.keys(state.lanes);
        for (let i = 0; i < keys.length; i++) {
          const lane = state.lanes[keys[i]];
          if (lane && Array.isArray(lane.balls)) {
            for (let j = 0; j < lane.balls.length; j++) {
              list.push(lane.balls[j]);
            }
          }
        }
      }
      return list;
    }

    _extractCompetitors(state) {
      if (Array.isArray(state.competitors)) return state.competitors;
      if (state.teams && typeof state.teams === 'object') {
        return Object.keys(state.teams).map((id) => Object.assign({ id }, state.teams[id]));
      }
      if (state.lanes && typeof state.lanes === 'object') {
        return Object.keys(state.lanes).map((id) => Object.assign({ id }, state.lanes[id]));
      }
      return [];
    }

    _computeCloseness(competitors, state) {
      if (!competitors || competitors.length < 2) {
        return { isCloseFinish: false, urgency: 0, leaderId: competitors[0] ? competitors[0].id : null };
      }
      const scores = competitors.map((c) => ({
        id: c.id || c.teamId || c.label,
        score: typeof c.score === 'number' ? c.score : (typeof c.count === 'number' ? c.count : (typeof c.exactScore === 'number' ? c.exactScore : (Array.isArray(c.balls) ? c.balls.length : 0))),
        progress: typeof c.progress === 'number' ? c.progress : (typeof c.currentTier === 'number' ? c.currentTier / Math.max(1, state.numStages || 6) : 0)
      }));
      scores.sort((a, b) => (b.progress - a.progress) || (b.score - a.score));

      const first = scores[0];
      const second = scores[1];
      const maxProgress = Math.max(first.progress, second.progress);
      const t = typeof state.simTime === 'number' ? state.simTime : (state.time || 0);
      const dur = state.durationSeconds || 24;
      const lateStage = maxProgress >= 0.72 || t >= dur * 0.72;

      const scoreDenom = Math.max(1, first.score, second.score);
      const scoreGapRatio = Math.abs(first.score - second.score) / scoreDenom;
      const progressGap = Math.abs(first.progress - second.progress);

      const isCloseFinish = lateStage && (scoreGapRatio <= 0.18 || progressGap <= 0.12);
      const urgency = isCloseFinish ? clamp(1 - Math.min(scoreGapRatio, progressGap) * 4, 0.2, 1.0) : 0;

      return {
        isCloseFinish,
        urgency,
        leaderId: first ? first.id : null
      };
    }

    getDirective() {
      return this.currentDirective;
    }

    getDirectives() {
      return this.directives.slice();
    }

    applyCamera(ctx, width, height) {
      if (!ctx || typeof ctx.save !== 'function') return;
      const w = width || this.opts.width;
      const h = height || this.opts.height;
      const cx = w * 0.5;
      const cy = h * 0.5;
      ctx.save();
      ctx.translate(cx + this.camera.panX + this.shake.x, cy + this.camera.panY + this.shake.y);
      ctx.scale(this.camera.zoom, this.camera.zoom);
      ctx.translate(-cx, -cy);
    }

    restoreCamera(ctx) {
      if (!ctx || typeof ctx.restore !== 'function') return;
      ctx.restore();
    }
  }

  if (typeof window !== 'undefined') {
    window.CameraDirector = CameraDirector;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { CameraDirector };
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
