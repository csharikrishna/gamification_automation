// Core Visual - Camera Director
// Critically-damped panX/panY/zoom, visibility-safe framing (never hides key competitors),
// event-driven emphasis (lead changes, barrier breaks, close finishes),
// controlled micro-shake using isolated deterministic fxRng (never mutates sim PRNG).

(function (root) {
  'use strict';

  function clamp(val, min, max) {
    if (!Number.isFinite(val)) return min;
    return val < min ? min : (val > max ? max : val);
  }

  function lerp(a, b, t) {
    const safeA = Number.isFinite(a) ? a : 0;
    const safeB = Number.isFinite(b) ? b : safeA;
    const safeT = clamp(t, 0, 1);
    return safeA + (safeB - safeA) * safeT;
  }

  // Exact analytical critically-damped spring (zeta = 1.0), frame-rate independent.
  function smoothDamp(current, target, velocity, smoothTime, dt) {
    const safeCur = Number.isFinite(current) ? current : 0;
    const safeTgt = Number.isFinite(target) ? target : safeCur;
    const safeVel = Number.isFinite(velocity) ? velocity : 0;
    const safeDt = clamp(dt, 0.0001, 0.1);
    const st = Math.max(0.02, Number.isFinite(smoothTime) ? smoothTime : 0.28);
    const omega = 2.0 / st;
    const x = omega * safeDt;
    const exp = Math.exp(-x);
    const diff = safeCur - safeTgt;
    const temp = (safeVel + omega * diff) * safeDt;
    const newVelocity = (safeVel - omega * temp) * exp;
    const newValue = safeTgt + (diff + temp) * exp;
    return {
      value: Number.isFinite(newValue) ? newValue : safeTgt,
      velocity: Number.isFinite(newVelocity) ? newVelocity : 0
    };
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
    smoothTimePan: 0.28,
    smoothTimeZoom: 0.32,
    shakeDecay: 0.86,
    maxShakePx: 8,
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
        velPanX: 0,
        velPanY: 0,
        velZoom: 0,
        targetPanX: 0,
        targetPanY: 0,
        targetZoom: 1.0
      };
      this.shake = {
        intensity: 0,
        x: 0,
        y: 0
      };
      this.emphasis = null;
      this.focusTeam = null;
      this.reason = 'opening_frame';
      this.lastTime = 0;
      this.lastProcessedEventIndex = 0;
      this.directives = [];
      this.currentDirective = this._buildDirective(0);
      this.editorialMarkers = Array.isArray(this.editorialMarkers) ? this.editorialMarkers : [];
      this._hitMarkerIndices = new Set();
      this._lastEditorialHint = null;
      this._diag = {
        samples: 0,
        minZoom: null,
        maxZoom: null,
        maxPanX: 0,
        maxPanY: 0
      };
    }

    /**
     * Load EditorialTimeline.cameraMarkers so editorial emphasis influences frames.
     * @param {Array<object>} markers
     */
    setEditorialMarkers(markers) {
      if (!Array.isArray(markers)) {
        this.editorialMarkers = [];
      } else {
        this.editorialMarkers = markers
          .filter((m) => m && Number.isFinite(m.time))
          .map((m) => ({
            time: Number(m.time),
            simTime: Number.isFinite(m.simTime) ? Number(m.simTime) : null,
            duration: Number.isFinite(m.duration) ? clamp(Number(m.duration), 0.15, 3.0) : 0.65,
            panX: Number.isFinite(m.panX) ? Number(m.panX) : 0,
            panY: Number.isFinite(m.panY) ? Number(m.panY) : 0,
            x: Number.isFinite(m.x) ? Number(m.x) : null,
            y: Number.isFinite(m.y) ? Number(m.y) : null,
            zoom: Number.isFinite(m.zoom) ? clamp(Number(m.zoom), this.minZoom, this.maxZoom) : 1.05,
            shake: Number.isFinite(m.shake) ? clamp(Number(m.shake), 0, 1) : 0,
            focusTeam: m.focusTeam || null,
            reason: m.reason || 'editorial_marker',
            priority: Number.isFinite(m.priority)?m.priority:0,
            storyHighlight:m.storyHighlight===true
          }))
          .sort((a, b) => a.time - b.time);
      }
      this._hitMarkerIndices = new Set();
      this._lastEditorialHint = null;
      return this.editorialMarkers.length;
    }

    /**
     * Evaluate active editorial camera marker at `time` (seconds).
     * Returns null if no marker is active at this timestamp.
     * @param {number} time
     * @param {boolean} [useSimTime=false]
     * @returns {object|null}
     */
    applyEditorialHint(time, useSimTime = false) {
      if (!Number.isFinite(time) || !this.editorialMarkers || this.editorialMarkers.length === 0) {
        this._lastEditorialHint = null;
        return null;
      }

      let chosenIdx = -1;
      let chosenTime = 0;
      for (let i = 0; i < this.editorialMarkers.length; i++) {
        const m = this.editorialMarkers[i];
        const mTime = (useSimTime && Number.isFinite(m.simTime)) ? m.simTime : m.time;
        const leadIn = m.priority >= 50 && m.reason !== 'finish_impact' ? .22 : .08;
        if (time >= mTime - leadIn && time <= mTime + m.duration) {
          if(chosenIdx<0||m.priority>=this.editorialMarkers[chosenIdx].priority){
            chosenIdx=i;chosenTime=mTime;
          }
        }
      }

      if (chosenIdx === -1) {
        this._lastEditorialHint = null;
        return null;
      }

      const marker = this.editorialMarkers[chosenIdx];
      const leadIn = marker.priority >= 50 && marker.reason !== 'finish_impact' ? .22 : .08;
      const safeDur = Math.max(0.15, Number.isFinite(marker.duration) ? marker.duration : 0.65);
      let env = 0;
      if (time < chosenTime) {
        env = clamp((time - (chosenTime - leadIn)) / leadIn, 0, 1);
      } else {
        const releaseProgress = clamp((time - chosenTime) / safeDur, 0, 1);
        env = Math.cos(releaseProgress * Math.PI * 0.5);
      }
      if (!Number.isFinite(env)) env = 0;

      const isNewHit = time >= chosenTime && !this._hitMarkerIndices.has(chosenIdx);
      if (isNewHit) {
        this._hitMarkerIndices.add(chosenIdx);
        if (marker.shake > 0) {
          this.addShake(marker.shake * 0.85);
        }
      }

      const hint = {
        index: chosenIdx,
        marker,
        env,
        panX: marker.panX * env,
        panY: marker.panY * env,
        zoom: lerp(1.0, marker.zoom, env),
        shake: isNewHit ? marker.shake : 0,
        focusTeam: marker.focusTeam,
        reason: marker.reason
      };
      this._lastEditorialHint = hint;
      return hint;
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

    _triggerEmphasis(type, x, y, teamId, duration, zoomBoost) {
      this.emphasis = {
        type,
        x: typeof x === 'number' ? x : this.opts.width * 0.5,
        y: typeof y === 'number' ? y : this.opts.height * 0.5,
        teamId: teamId || null,
        timer: duration,
        duration,
        zoomBoost
      };
    }

    /**
     * Update camera state from simState without mutating simState or its PRNG.
     * @param {object} simState
     * @param {number} [dt=1/60]
     * @param {object} [opts]
     * @returns {object} CameraDirective
     */
    update(simState, dt = 1 / 60, opts = {}) {
      const state = simState || {};
      const safeDt = clamp(Number(dt) || 1 / 60, 0.0001, 0.1);
      const t = typeof state.simTime === 'number'
        ? state.simTime
        : (typeof state.time === 'number' ? state.time : 0);
      const dur = state.durationSeconds || (state.concept && state.concept.rules && state.concept.rules.targetDurationSeconds) || 24;
      const w = state.width || this.opts.width;
      const h = state.height || this.opts.height;
      const cx = w * 0.5;
      const cy = h * 0.5;

      // Auto-load editorial markers if passed on state/opts and not yet loaded
      const inlineMarkers = state.cameraMarkers ||
        (state.timeline && state.timeline.cameraMarkers) ||
        (opts && opts.timeline && opts.timeline.cameraMarkers);
      if (Array.isArray(inlineMarkers) && inlineMarkers.length > 0 && this.editorialMarkers.length === 0) {
        this.setEditorialMarkers(inlineMarkers);
      }
      const hasVideoTime = (opts && Number.isFinite(opts.videoTime)) || Number.isFinite(state.videoTime);
      const editorialTime = (opts && Number.isFinite(opts.videoTime))
        ? opts.videoTime
        : (Number.isFinite(state.videoTime) ? state.videoTime : t);
      const editorialHint = this.applyEditorialHint(editorialTime, !hasVideoTime);

      // Decay active event emphasis
      if (this.emphasis) {
        this.emphasis.timer -= safeDt;
        if (this.emphasis.timer <= 0) {
          this.emphasis = null;
        }
      }

      // 1. Inspect new events for tactile micro-shake & event-driven emphasis
      const events = Array.isArray(state.events) ? state.events : [];
      if (events.length < this.lastProcessedEventIndex) {
        this.lastProcessedEventIndex = 0;
      }
      for (let i = this.lastProcessedEventIndex; i < events.length; i++) {
        const evt = events[i];
        if (!evt) continue;
        if (evt.type === 'barrier_break') {
          this.addShake(clamp((evt.intensity || 0.7) * 0.72, 0.25, 0.8));
          this._triggerEmphasis('barrier_break_emphasis', evt.x, evt.y, evt.teamId, 0.9, 0.08);
        } else if (evt.type === 'elimination') {
          this.addShake(clamp((evt.intensity || 0.7) * 0.65, 0.2, 0.75));
        } else if (evt.type === 'lead' || evt.type === 'lead_change') {
          this._triggerEmphasis('lead_change_emphasis', evt.x, evt.y, evt.teamId, 1.1, 0.06);
        } else if (evt.type === 'comeback_trigger') {
          this.addShake(0.6);
          this._triggerEmphasis('comeback_emphasis', evt.x, evt.y, evt.teamId, 1.2, 0.08);
        } else if (evt.type === 'finish') {
          this.addShake(0.6);
        } else if (evt.type === 'shield_block' || evt.type === 'gravity_shift') {
          this.addShake(0.28);
        } else if (evt.type === 'power_up' || evt.type === 'powerup') {
          this._triggerEmphasis('powerup_emphasis', evt.x, evt.y, evt.teamId, 0.75, 0.05);
        } else if (evt.type === 'multiplication' && (evt.intensity || 0) >= 0.75) {
          this._triggerEmphasis('multiplication_emphasis', evt.x, evt.y, evt.teamId, 0.65, 0.05);
        }
      }
      this.lastProcessedEventIndex = events.length;

      // 2. Analyze active competitors / balls / lanes
      const competitors = this._extractCompetitors(state);
      const balls = this._extractBalls(state);
      const bounds = this._computeCompetitorBounds(balls, w, h);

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
        if (bounds.count > 0) {
          const actionY = lerp(bounds.avgY, bounds.maxY, 0.35);
          targetPanX = clamp((cx - bounds.avgX) * 0.22, -this.opts.maxPanX, this.opts.maxPanX);
          targetPanY = clamp((cy - actionY) * 0.18, -this.opts.maxPanY, this.opts.maxPanY);
        }

        // Deterministic escalation zoom over match arc (zero random zooming)
        const progress = clamp(t / Math.max(1, dur), 0, 1);
        targetZoom = 1.03 + Math.sin(progress * Math.PI) * 0.08;

        // Close-finish / tight-race emphasis
        const closeness = this._computeCloseness(competitors, state);
        if (closeness.isCloseFinish) {
          targetZoom = Math.max(targetZoom, 1.18 + closeness.urgency * 0.07);
          targetPanX = clamp(targetPanX * 0.5, -this.opts.maxPanX * 0.5, this.opts.maxPanX * 0.5);
          focusTeam = closeness.leaderId;
          reason = 'close_finish_emphasis';
        } else {
          if (closeness.leaderId) {
            focusTeam = closeness.leaderId;
          }
          if (this.emphasis) {
            const env = Math.sin(clamp(this.emphasis.timer / this.emphasis.duration, 0, 1) * Math.PI);
            targetZoom += this.emphasis.zoomBoost * env;
            targetPanX = lerp(targetPanX, clamp((cx - this.emphasis.x) * 0.24, -this.opts.maxPanX, this.opts.maxPanX), 0.4 * env);
            targetPanY = lerp(targetPanY, clamp((cy - this.emphasis.y) * 0.20, -this.opts.maxPanY, this.opts.maxPanY), 0.4 * env);
            if (this.emphasis.teamId) focusTeam = this.emphasis.teamId;
            reason = this.emphasis.type;
          }
        }

        // Slow-motion climax boost if engine sets timeScale < 0.95
        if (typeof state.timeScale === 'number' && state.timeScale < 0.95) {
          targetZoom = Math.max(targetZoom, 1.2);
          reason = 'climax_slowmo';
        }

        // Apply active EditorialTimeline.cameraMarkers hint
        if (editorialHint && editorialHint.env > 0.01 && reason !== 'close_finish_emphasis') {
          const blend = 0.68 * editorialHint.env;
          targetZoom = Math.max(targetZoom, lerp(1.0, editorialHint.marker.zoom, editorialHint.env));
          targetPanX = lerp(targetPanX, clamp(editorialHint.marker.panX, -this.opts.maxPanX, this.opts.maxPanX), blend);
          targetPanY = lerp(targetPanY, clamp(editorialHint.marker.panY, -this.opts.maxPanY, this.opts.maxPanY), blend);
          if (editorialHint.focusTeam) focusTeam = editorialHint.focusTeam;
          if (editorialHint.reason) reason = editorialHint.reason;
        }
      }

      // 3. Enforce visibility-safe framing so key competitors are never hidden
      if (bounds.count > 0 && !state.winner && !state.finished) {
        const margin = 90;
        const spanX = (bounds.maxX - bounds.minX) + margin * 2;
        const spanY = (bounds.maxY - bounds.minY) + margin * 2;
        const safeMaxZoomX = spanX > 0 ? w / spanX : this.maxZoom;
        const safeMaxZoomY = spanY > 0 ? h / spanY : this.maxZoom;
        const visibilitySafeMaxZoom = clamp(Math.min(safeMaxZoomX, safeMaxZoomY), this.minZoom, this.maxZoom);
        targetZoom = Math.min(targetZoom, visibilitySafeMaxZoom);
      }

      this.camera.targetZoom = clamp(targetZoom, this.minZoom, this.maxZoom);

      // Scale pan bounds with available zoom margin to avoid clipping arena edges
      const zoomFactor = clamp((this.camera.targetZoom - 1.0) / 0.25, 0.25, 1.0);
      let minPanX = -this.opts.maxPanX * zoomFactor;
      let maxPanX = this.opts.maxPanX * zoomFactor;
      let minPanY = -this.opts.maxPanY * zoomFactor;
      let maxPanY = this.opts.maxPanY * zoomFactor;

      if (bounds.count > 0 && !state.winner && !state.finished) {
        const margin = 60;
        const z = this.camera.targetZoom;
        const visMinPanX = -cx - (bounds.minX - margin - cx) * z;
        const visMaxPanX = cx - (bounds.maxX + margin - cx) * z;
        if (visMinPanX <= visMaxPanX) {
          minPanX = Math.max(minPanX, visMinPanX);
          maxPanX = Math.min(maxPanX, visMaxPanX);
        } else {
          const midPanX = clamp((visMinPanX + visMaxPanX) * 0.5, minPanX, maxPanX);
          minPanX = midPanX;
          maxPanX = midPanX;
        }
        const visMinPanY = -cy - (bounds.minY - margin - cy) * z;
        const visMaxPanY = cy - (bounds.maxY + margin - cy) * z;
        if (visMinPanY <= visMaxPanY) {
          minPanY = Math.max(minPanY, visMinPanY);
          maxPanY = Math.min(maxPanY, visMaxPanY);
        } else {
          const midPanY = clamp((visMinPanY + visMaxPanY) * 0.5, minPanY, maxPanY);
          minPanY = midPanY;
          maxPanY = midPanY;
        }
      }

      this.camera.targetPanX = minPanX <= maxPanX ? clamp(targetPanX, minPanX, maxPanX) : 0;
      this.camera.targetPanY = minPanY <= maxPanY ? clamp(targetPanY, minPanY, maxPanY) : 0;

      // 4. Critically-damped spring integration (frame-rate independent, zero overshoot)
      const zStep = smoothDamp(this.camera.zoom, this.camera.targetZoom, this.camera.velZoom, this.opts.smoothTimeZoom, safeDt);
      this.camera.zoom = clamp(zStep.value, this.minZoom, this.maxZoom);
      this.camera.velZoom = (this.camera.zoom === this.minZoom || this.camera.zoom === this.maxZoom) ? 0 : zStep.velocity;

      const xStep = smoothDamp(this.camera.panX, this.camera.targetPanX, this.camera.velPanX, this.opts.smoothTimePan, safeDt);
      this.camera.panX = clamp(xStep.value, -this.opts.maxPanX, this.opts.maxPanX);
      this.camera.velPanX = (Math.abs(this.camera.panX) >= this.opts.maxPanX) ? 0 : xStep.velocity;

      const yStep = smoothDamp(this.camera.panY, this.camera.targetPanY, this.camera.velPanY, this.opts.smoothTimePan, safeDt);
      this.camera.panY = clamp(yStep.value, -this.opts.maxPanY, this.opts.maxPanY);
      this.camera.velPanY = (Math.abs(this.camera.panY) >= this.opts.maxPanY) ? 0 : yStep.velocity;

      // 5. Controlled frame-rate-independent micro-shake using isolated fxRng
      if (this.shake.intensity > 0.02) {
        const decayRate = -Math.log(clamp(this.opts.shakeDecay, 0.1, 0.99)) * 60;
        this.shake.intensity = clamp(this.shake.intensity * Math.exp(-decayRate * safeDt), 0, 1);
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
      if(editorialHint?.marker.storyHighlight&&editorialHint.env>.05&&reason===editorialHint.reason&&
        Number.isFinite(editorialHint.marker.x)&&Number.isFinite(editorialHint.marker.y)){
        directive.storyFocus={x:editorialHint.marker.x,y:editorialHint.marker.y};
      }
      this.currentDirective = directive;
      this.directives.push(directive);
      if (this.directives.length > 3600) {
        this.directives.shift();
      }

      this._diag.samples++;
      this._diag.minZoom = this._diag.minZoom === null ? directive.zoom : Math.min(this._diag.minZoom, directive.zoom);
      this._diag.maxZoom = this._diag.maxZoom === null ? directive.zoom : Math.max(this._diag.maxZoom, directive.zoom);
      this._diag.maxPanX = Math.max(this._diag.maxPanX, Math.abs(directive.panX));
      this._diag.maxPanY = Math.max(this._diag.maxPanY, Math.abs(directive.panY));

      return directive;
    }

    _computeCompetitorBounds(balls, w, h) {
      let count = 0;
      let sumX = 0;
      let sumY = 0;
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;

      for (let i = 0; i < balls.length; i++) {
        const b = balls[i];
        if (!b || b.eliminated || b.active === false) continue;
        const x = typeof b.x === 'number' ? b.x : w * 0.5;
        const y = typeof b.y === 'number' ? b.y : h * 0.5;
        const r = typeof b.radius === 'number' ? b.radius : 12;
        sumX += x;
        sumY += y;
        if (x - r < minX) minX = x - r;
        if (x + r > maxX) maxX = x + r;
        if (y - r < minY) minY = y - r;
        if (y + r > maxY) maxY = y + r;
        count++;
      }

      return {
        count,
        avgX: count > 0 ? sumX / count : w * 0.5,
        avgY: count > 0 ? sumY / count : h * 0.5,
        minX,
        maxX,
        minY,
        maxY
      };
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
        progress: typeof c.progress === 'number' ? c.progress : (typeof c.currentTier === 'number' ? c.currentTier / Math.max(1, state.numStages || 6) : null)
      }));
      scores.sort((a, b) => ((b.progress ?? 0) - (a.progress ?? 0)) || (b.score - a.score));

      const first = scores[0];
      const second = scores[1];
      const maxProgress = Math.max(first.progress, second.progress);
      const t = typeof state.simTime === 'number' ? state.simTime : (state.time || 0);
      const dur = state.durationSeconds || 24;
      const lateStage = maxProgress >= 0.72 || t >= dur * 0.72;

      const scoreDenom = Math.max(1, first.score, second.score);
      const scoreGapRatio = Math.abs(first.score - second.score) / scoreDenom;
      const progressGap = first.progress !== null && second.progress !== null ? Math.abs(first.progress - second.progress) : Infinity;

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

    getDiagnostics() {
      return {
        samples: this._diag.samples,
        minZoom: this._diag.minZoom === null ? 1.0 : Number(this._diag.minZoom.toFixed(4)),
        maxZoom: this._diag.maxZoom === null ? 1.0 : Number(this._diag.maxZoom.toFixed(4)),
        maxPanX: Number(this._diag.maxPanX.toFixed(2)),
        maxPanY: Number(this._diag.maxPanY.toFixed(2)),
        markerHits: this._hitMarkerIndices ? this._hitMarkerIndices.size : 0
      };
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

  const finiteMarbleValue = (v, d) => Number.isFinite(v) ? v : d;
  // Full-width world crop. Track the advancing main pack (36th percentile
  // from the front), not early arrivals that strand the view at the finish. Offscreen competitors remain explicitly represented.
  function describeCourseView(layout, state) {
    const {viewport:v,scale,left,top,x,y} = layout;
    const worldTop = top + (v.y-y)/scale;
    const worldBottom = worldTop + v.height/scale;
    const offscreen = {};
    for (const t of state.teams || []) offscreen[t.id] = { above:0, below:0, visible:0 };
    for (const b of state.balls || []) {
      const count = offscreen[b.teamId]; if (!count || b.active === false || b.eliminated) continue;
      if (b.y + b.radius < worldTop) count.above++;
      else if (b.y - b.radius > worldBottom) count.below++;
      else count.visible++;
    }
    const lookAt = worldTop + (worldBottom-worldTop)*0.55;
    const stage = state.arena.course.stages.find(s => lookAt >= s.startY && lookAt < s.endY)
      || state.arena.course.stages[state.arena.course.stages.length-1];
    return { ...layout, worldTop, worldBottom, offscreen, stageId:stage.id,
      pan: Math.abs(y-v.y) };
  }
  function courseLayout(state,v,left,top,right,bottom,directive={}) {
    const baseScale = v.width/(right-left);
    // Preserve both lanes horizontally; previous 4.5% crop made the
    // vertical-only offscreen ledger incorrectly claim edge balls were visible.
    const zoomBoost = 1.0;
    const scale = baseScale * zoomBoost;
    const worldHeight = v.height/scale;
    const balls = (state.balls || []).filter(b=>b.active !== false && !b.eliminated);
    const fronts = (state.teams || []).map(t=>{
      const ys = balls.filter(b=>b.teamId===t.id).map(b=>b.y).sort((a,b)=>b-a);
      return ys.length ? ys[Math.min(ys.length-1,Math.floor(ys.length*0.36))] : null;
    }).filter(Number.isFinite);
    const front = fronts.length ? Math.max(...fronts) : top;
    // A nearby rival pack gets the same frame; otherwise show honest counts
    // of balls above/below rather than claiming both teams are visible.
    const rear = fronts.length ? Math.min(...fronts) : front;
    const nearFinish = (bottom - front) < worldHeight * 0.42;
    const center = nearFinish ? (bottom - worldHeight * 0.50) : (front - worldHeight * 0.12);
    const focusCenter = (!nearFinish && front-rear < worldHeight*0.60) ? (front+rear)/2 + worldHeight*0.10 : center;
    const worldTop = clamp(focusCenter-worldHeight*0.50, top, bottom-worldHeight);
    const x = v.x - (v.width * (zoomBoost - 1)) * 0.5;
    const y = v.y-(worldTop-top)*scale;
    return describeCourseView({x,y,left,top,scale,relativeZoom:scale/(v.height/(bottom-top)),
      focus:true,course:true,viewport:v},state);
  }
  function marbleViewport(w, h) {
    return { x: w * 0.035, y: h * 0.185, width: w * 0.835, height: h * 0.655 };
  }
  function boundsOfBalls(balls) {
    if (!balls.length) return null;
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (const b of balls) {
      left = Math.min(left, b.x - b.radius); right = Math.max(right, b.x + b.radius);
      top = Math.min(top, b.y - b.radius); bottom = Math.max(bottom, b.y + b.radius);
    }
    return { left, right, top, bottom };
  }
  function marbleLayout(state, w, h, directive = {}) {
    const a = state.arena;
    const v = marbleViewport(w, h);
    const left = a.leftX - 14, right = a.rightX + 14;
    const top = a.topY - 14, bottom = a.bottomY + 14;
    const aw = right - left, ah = bottom - top;
    if (a.course) return courseLayout(state, v, left, top, right, bottom, directive);
    const fit = Math.min(v.width / aw, v.height / ah);
    const base = fit * 0.96;
    const balls = (state.balls || []).filter(b => !b.eliminated && b.active !== false);
    // EditorialEngine uses <event>_impact while the live camera uses <event>_emphasis.
    // Both paths drive the same projection; do not lose mechanical focus on export.
    const reason = ({ barrier_break_impact: 'barrier_break_emphasis',
      comeback_trigger_impact: 'comeback_emphasis', multiplication_impact: 'multiplication_emphasis' })[directive.reason] || directive.reason;
    const storyFocus = directive.storyFocus;
    const hasStoryFocus = Number.isFinite(storyFocus?.x)&&Number.isFinite(storyFocus?.y)&&storyFocus.x>=left&&storyFocus.x<=right&&storyFocus.y>=top&&storyFocus.y<=bottom;
    const climaxReason = hasStoryFocus || ['barrier_break_emphasis', 'comeback_emphasis', 'multiplication_emphasis', 'close_finish_emphasis', 'climax_slowmo'].includes(reason);
    let scale = Math.min(fit, base * clamp(finiteMarbleValue(directive.zoom, 1), 0.98, 1.18));
    let focus = false;
    const bounds = boundsOfBalls(balls);
    // Keep the actual selected machine/crossing in the same crop as all
    // competing marbles. If they cannot fit, fall back to the wider arena.
    if(bounds&&hasStoryFocus&&!state.isFinished){
      bounds.left=Math.min(bounds.left,storyFocus.x-35);bounds.right=Math.max(bounds.right,storyFocus.x+35);
      bounds.top=Math.min(bounds.top,storyFocus.y-35);bounds.bottom=Math.max(bounds.bottom,storyFocus.y+35);
    }
    // Establish the live competitors at a larger scale when they really fit.
    // Maintain the same world and physics; crop only empty arena space.
    const opening = state.arenaRevision === 4 && Number.isFinite(state.simTime) &&
      state.simTime < 1.35 && !state.isFinished && bounds;
    if (opening) {
      const margin = 90;
      const focusFit = Math.min(v.width / (bounds.right - bounds.left + margin * 2),
        v.height / (bounds.bottom - bounds.top + margin * 2));
      const release = 1 - clamp((state.simTime - .65) / .70, 0, 1);
      scale = Math.max(scale, Math.min(focusFit, fit * (1 + .32 * release)));
      focus = scale > fit + .001;
    }
    // Only the sparse survival climax or intense climax moments can push in slightly.
    // Every surviving ball (and a local margin) remains visible.
    if (!opening && state.winCondition === 'last_standing' && (!state.isFinished || state.arenaRevision === 4) && bounds && balls.length <= 8 && state.simTime > 3) {
      const margin = state.arenaRevision === 4 ? 84 : 112;
      const focusFit = Math.min(v.width / (bounds.right - bounds.left + margin * 2),
        v.height / (bounds.bottom - bounds.top + margin * 2));
      const strength = clamp((9 - balls.length) / 8, 0, 1);
      // Keep the genuine survivor visible during the result hold rather than
      // snapping back to an empty arena at the finish.
      scale = Math.max(scale, Math.min(focusFit, fit * (1 + (state.arenaRevision === 4 ? .65 : .18) * strength)));
      focus = scale > fit + 0.001;
    } else if (!opening && climaxReason && bounds && !state.isFinished) {
      const margin = 96;
      const focusFit = Math.min(v.width / (bounds.right - bounds.left + margin * 2),
        v.height / (bounds.bottom - bounds.top + margin * 2));
      // Reserve the stronger push-in for real mechanical turning points; all active balls must fit.
      const maxPush = hasStoryFocus ? 1.30 : reason === 'comeback_emphasis' ? 1.25 :
        reason === 'multiplication_emphasis' ? 1.19 : 1.16;
      scale = Math.max(scale, Math.min(focusFit, fit * maxPush));
      focus = scale > fit + 0.001;
    }
    let x = v.x + (v.width - aw * scale) / 2;
    let y = v.y + (v.height - ah * scale) / 2;
    const centeredX = x, centeredY = y;
    if (focus && bounds) {
      const cx = (bounds.left + bounds.right) / 2, cy = (bounds.top + bounds.bottom) / 2;
      x = v.x + v.width / 2 - (cx - left) * scale;
      y = v.y + v.height / 2 - (cy - top) * scale;
      // Keep the crop within the arena when it is larger than the viewport;
      // otherwise center that entire dimension instead of showing empty space.
      x = aw*scale <= v.width ? centeredX : clamp(x,v.x+v.width-aw*scale,v.x);
      y = ah*scale <= v.height ? centeredY : clamp(y,v.y+v.height-ah*scale,v.y);
    } else {
      x = clamp(x + finiteMarbleValue(directive.panX, 0) * scale, v.x, v.x + v.width - aw * scale);
      y = clamp(y + finiteMarbleValue(directive.panY, 0) * scale, v.y, v.y + v.height - ah * scale);
    }
    // Centering against the arena edge can shift a tight crop. Verify the
    // final projection, not merely the theoretical fit, before accepting it.
    if (focus && bounds && (x + (bounds.left-left)*scale < v.x ||
        x + (bounds.right-left)*scale > v.x+v.width ||
        y + (bounds.top-top)*scale < v.y ||
        y + (bounds.bottom-top)*scale > v.y+v.height)) {
      scale = fit; focus = false;
      x = v.x + (v.width-aw*scale)/2;
      y = v.y + (v.height-ah*scale)/2;
    }
    return { x: finiteMarbleValue(x, v.x), y: finiteMarbleValue(y, v.y), left, top,
      scale: Math.max(0.01, finiteMarbleValue(scale, fit)),
      relativeZoom: finiteMarbleValue(scale / Math.max(0.0001, base), 1), focus,
      pan: finiteMarbleValue(Math.hypot(x - centeredX, y - centeredY), 0), viewport: v,
      ...(hasStoryFocus&&!state.isFinished?{storyFocus}: {}) };
  }

  function smoothMarbleFocus(current, target, state, dt) {
    if (target.course) {
      if (!current?.course) return target;
      const a = 1 - Math.exp(-Math.max(0, dt) * 9);
      const maxStep = Math.max(0, dt) * 1900 * target.scale;
      const desired = (target.y - current.y) * a;
      const x = current.x + (target.x - current.x) * a;
      const scale = current.scale + (target.scale - current.scale) * a;
      const v=target.viewport;
      const minY=v.y+v.height-(state.arena.bottomY+14-target.top)*scale;
      const y=clamp(current.y+clamp(desired,-maxStep,maxStep),minY,v.y);
      return describeCourseView({ ...target, x, scale, y }, state);
    }
    if (!current || state.isFinished || (!target.focus && !current.focus)) return target;
    const a = 1 - Math.exp(-Math.max(0, dt) * 10);
    const scale = current.scale + (target.scale - current.scale) * a;
    const x = current.x + (target.x - current.x) * a;
    const y = current.y + (target.y - current.y) * a;
    const b = boundsOfBalls((state.balls || []).filter(ball => !ball.eliminated && ball.active !== false));
    if (!b) return target;
    if(target.storyFocus){
      b.left=Math.min(b.left,target.storyFocus.x-35);b.right=Math.max(b.right,target.storyFocus.x+35);
      b.top=Math.min(b.top,target.storyFocus.y-35);b.bottom=Math.max(b.bottom,target.storyFocus.y+35);
    }
    const v = target.viewport;
    // Never interpolate into a crop that clips an actual marble.
    if (x + (b.left - target.left) * scale < v.x ||
        x + (b.right - target.left) * scale > v.x + v.width ||
        y + (b.top - target.top) * scale < v.y ||
        y + (b.bottom - target.top) * scale > v.y + v.height) return target;
    return { ...target, x, y, scale, focus: target.focus || Math.abs(scale-target.scale)>0.001,
      relativeZoom: target.relativeZoom * scale / target.scale };
  }

  // One projection implementation; compatibility callers delegate here.
  CameraDirector.marbleViewport = marbleViewport;
  CameraDirector.marbleLayout = marbleLayout;
  CameraDirector.smoothMarbleFocus = smoothMarbleFocus;
  CameraDirector.boundsOfBalls = boundsOfBalls;

  if (typeof window !== 'undefined') {
    window.CameraDirector = CameraDirector;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { CameraDirector };
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
