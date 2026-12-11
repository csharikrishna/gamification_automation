// Core Visual - FX Engine
// Object-pooled particles (hard cap), frame-rate-independent physics & easing,
// collision sparks/flashes, multiplication pop transitions, barrier cracking/destruction debris,
// gate activation pulses, shield absorption/recovery rings, elimination bursts,
// restrained motion trails, and pop-in floating callouts.

(function (root) {
  'use strict';

  function clamp(val, min, max) {
    return val < min ? min : (val > max ? max : val);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function createFxRng(seed) {
    let s = (seed >>> 0) || 0x517cc1b7;
    return function nextFloat() {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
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

  const DEFAULT_OPTIONS = {
    maxParticles: 180,
    maxFlashes: 16,
    maxPulses: 24,
    maxTrails: 120,
    maxCallouts: 20,
    fxSeed: 918273
  };

  class FXEngine {
    constructor(options = {}) {
      this.opts = Object.assign({}, DEFAULT_OPTIONS, options);
      this.maxParticles = Math.max(1, Math.floor(this.opts.maxParticles));
      this.maxFlashes = Math.max(1, Math.floor(this.opts.maxFlashes));
      this.maxPulses = Math.max(1, Math.floor(this.opts.maxPulses));
      this.maxTrails = Math.max(1, Math.floor(this.opts.maxTrails));
      this.maxCallouts = Math.max(1, Math.floor(this.opts.maxCallouts));
      this.fxRng = createFxRng(this.opts.fxSeed);

      this._initPools();
      this._seenEventIds = new Set();
      this._trailTick = 0;
    }

    _initPools() {
      this.particlePool = new Array(this.maxParticles);
      for (let i = 0; i < this.maxParticles; i++) {
        this.particlePool[i] = {
          active: false,
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
          radius: 3,
          color: '#ffffff',
          life: 0,
          maxLife: 0.4,
          gravity: 220,
          drag: 1.5,
          rotation: 0,
          vRot: 0,
          shape: 'circle'
        };
      }
      this.activeParticles = 0;

      this.flashPool = new Array(this.maxFlashes);
      for (let i = 0; i < this.maxFlashes; i++) {
        this.flashPool[i] = { active: false, x: 0, y: 0, radius: 40, color: '#ffffff', life: 0, maxLife: 0.16 };
      }
      this.activeFlashes = 0;

      this.pulsePool = new Array(this.maxPulses);
      for (let i = 0; i < this.maxPulses; i++) {
        this.pulsePool[i] = {
          active: false,
          kind: 'shockwave',
          x: 0,
          y: 0,
          radius: 10,
          maxRadius: 90,
          color: '#38bdf8',
          life: 0,
          maxLife: 0.4
        };
      }
      this.activePulses = 0;

      this.trailPool = new Array(this.maxTrails);
      for (let i = 0; i < this.maxTrails; i++) {
        this.trailPool[i] = { active: false, x: 0, y: 0, vx: 0, vy: 0, radius: 6, color: '#ffffff', life: 0, maxLife: 0.22 };
      }
      this.activeTrails = 0;

      this.calloutPool = new Array(this.maxCallouts);
      for (let i = 0; i < this.maxCallouts; i++) {
        this.calloutPool[i] = {
          active: false,
          x: 0,
          y: 0,
          vy: -48,
          text: '',
          color: '#ffffff',
          scale: 1,
          life: 0,
          maxLife: 0.85
        };
      }
      this.activeCallouts = 0;
    }

    reset() {
      for (let i = 0; i < this.particlePool.length; i++) this.particlePool[i].active = false;
      for (let i = 0; i < this.flashPool.length; i++) this.flashPool[i].active = false;
      for (let i = 0; i < this.pulsePool.length; i++) this.pulsePool[i].active = false;
      for (let i = 0; i < this.trailPool.length; i++) this.trailPool[i].active = false;
      for (let i = 0; i < this.calloutPool.length; i++) this.calloutPool[i].active = false;
      this.activeParticles = 0;
      this.activeFlashes = 0;
      this.activePulses = 0;
      this.activeTrails = 0;
      this.activeCallouts = 0;
      this._seenEventIds.clear();
      this._trailTick = 0;
    }

    _acquireFromPool(pool) {
      let oldestIdx = 0;
      let minLifeRatio = Infinity;
      for (let i = 0; i < pool.length; i++) {
        if (!pool[i].active) return { slot: pool[i], reused: false };
        const ratio = pool[i].maxLife > 0 ? pool[i].life / pool[i].maxLife : 0;
        if (ratio < minLifeRatio) {
          minLifeRatio = ratio;
          oldestIdx = i;
        }
      }
      // Hard cap reached: recycle oldest active slot without growing pool
      return { slot: pool[oldestIdx], reused: true };
    }

    _spawnParticle(x, y, vx, vy, radius, color, maxLife, gravity, shape, drag = 1.5, rotation = 0, vRot = 0) {
      const { slot, reused } = this._acquireFromPool(this.particlePool);
      if (!reused) this.activeParticles++;
      slot.active = true;
      slot.x = x;
      slot.y = y;
      slot.vx = vx;
      slot.vy = vy;
      slot.radius = radius;
      slot.color = color || '#ffffff';
      slot.life = maxLife;
      slot.maxLife = maxLife;
      slot.gravity = gravity;
      slot.drag = drag;
      slot.rotation = rotation;
      slot.vRot = vRot;
      slot.shape = shape || 'circle';
    }

    _spawnFlash(x, y, radius, color, maxLife) {
      const { slot, reused } = this._acquireFromPool(this.flashPool);
      if (!reused) this.activeFlashes++;
      slot.active = true;
      slot.x = x;
      slot.y = y;
      slot.radius = radius;
      slot.color = color || '#ffffff';
      slot.life = maxLife;
      slot.maxLife = maxLife;
    }

    _spawnPulse(kind, x, y, startRadius, maxRadius, color, maxLife) {
      const { slot, reused } = this._acquireFromPool(this.pulsePool);
      if (!reused) this.activePulses++;
      slot.active = true;
      slot.kind = kind;
      slot.x = x;
      slot.y = y;
      slot.radius = startRadius;
      slot.maxRadius = maxRadius;
      slot.color = color || '#38bdf8';
      slot.life = maxLife;
      slot.maxLife = maxLife;
    }

    _spawnTrail(x, y, radius, color, maxLife, vx = 0, vy = 0) {
      const { slot, reused } = this._acquireFromPool(this.trailPool);
      if (!reused) this.activeTrails++;
      slot.active = true;
      slot.x = x;
      slot.y = y;
      slot.vx = vx;
      slot.vy = vy;
      slot.radius = radius;
      slot.color = color || '#ffffff';
      slot.life = maxLife;
      slot.maxLife = maxLife;
    }

    _spawnCallout(x, y, text, color, scale, maxLife) {
      if (!text) return;
      const { slot, reused } = this._acquireFromPool(this.calloutPool);
      if (!reused) this.activeCallouts++;
      slot.active = true;
      slot.x = x;
      slot.y = y;
      slot.vy = -52;
      slot.text = String(text);
      slot.color = color || '#ffffff';
      slot.scale = scale || 1.0;
      slot.life = maxLife;
      slot.maxLife = maxLife;
    }

    /**
     * Emit a VisualFXDirective:
     * { type: "burst"|"flash"|"shockwave"|"trail"|"shield_pulse"|"shield_recovery"|"gate_pulse"|"pop_ring"|"debris"|"sparks"|"floating_text", x, y, color, intensity, text }
     */
    emit(directive) {
      if (!directive || !directive.type) return;
      const x = Number(directive.x) || 0;
      const y = Number(directive.y) || 0;
      const color = directive.color || '#38bdf8';
      const intensity = clamp(Number(directive.intensity) || 0.6, 0.1, 1.0);
      const text = directive.text || null;

      switch (directive.type) {
        case 'burst': {
          const count = Math.min(18, Math.max(4, Math.round(6 + intensity * 10)));
          for (let i = 0; i < count; i++) {
            const angle = (i / count) * Math.PI * 2 + (this.fxRng() - 0.5) * 0.45;
            const speed = (90 + this.fxRng() * 210) * (0.7 + intensity * 0.6);
            const r = 2.4 + this.fxRng() * 3.2;
            const life = 0.28 + this.fxRng() * 0.25;
            const shape = (i % 3 === 0) ? 'diamond' : 'circle';
            this._spawnParticle(
              x, y,
              Math.cos(angle) * speed,
              Math.sin(angle) * speed,
              r, color, life, 260, shape, 1.6
            );
          }
          if (text) this._spawnCallout(x, y - 16, text, color, 1.0 + intensity * 0.2, 0.85);
          break;
        }
        case 'sparks': {
          const count = Math.min(10, Math.max(3, Math.round(3 + intensity * 5)));
          for (let i = 0; i < count; i++) {
            const angle = this.fxRng() * Math.PI * 2;
            const speed = (140 + this.fxRng() * 220) * (0.65 + intensity * 0.55);
            const life = 0.16 + this.fxRng() * 0.14;
            this._spawnParticle(
              x, y,
              Math.cos(angle) * speed,
              Math.sin(angle) * speed,
              2.2 + this.fxRng() * 1.4,
              color, life, 180, 'spark', 2.4
            );
          }
          break;
        }
        case 'debris': {
          const count = Math.min(14, Math.max(4, Math.round(4 + intensity * 10)));
          for (let i = 0; i < count; i++) {
            const angle = -Math.PI * 0.15 - this.fxRng() * Math.PI * 0.7 + (this.fxRng() - 0.5) * 1.6;
            const speed = (110 + this.fxRng() * 240) * (0.7 + intensity * 0.5);
            const r = 3.5 + this.fxRng() * 4.0;
            const life = 0.35 + this.fxRng() * 0.28;
            const rot = this.fxRng() * Math.PI * 2;
            const vRot = (this.fxRng() - 0.5) * 14;
            this._spawnParticle(
              x, y,
              Math.cos(angle) * speed,
              Math.sin(angle) * speed,
              r, color, life, 420, 'shard', 1.1, rot, vRot
            );
          }
          if (text) this._spawnCallout(x, y - 18, text, color, 1.05, 0.8);
          break;
        }
        case 'flash': {
          this._spawnFlash(x, y, 26 + intensity * 44, color, 0.14 + intensity * 0.08);
          break;
        }
        case 'shockwave': {
          this._spawnPulse('shockwave', x, y, 12, 64 + intensity * 80, color, 0.36 + intensity * 0.14);
          break;
        }
        case 'pop_ring': {
          this._spawnPulse('pop_ring', x, y, 8, 44 + intensity * 48, color, 0.26 + intensity * 0.1);
          break;
        }
        case 'gate_pulse': {
          this._spawnPulse('gate_pulse', x, y, 14, 58 + intensity * 56, color, 0.32 + intensity * 0.1);
          break;
        }
        case 'shield_pulse': {
          this._spawnPulse('shield_pulse', x, y, 16, 56 + intensity * 50, color, 0.38);
          this._spawnFlash(x, y, 32, color, 0.14);
          if (text) this._spawnCallout(x, y - 22, text, color, 1.05, 0.8);
          break;
        }
        case 'shield_recovery': {
          this._spawnPulse('shield_recovery', x, y, 14, 48 + intensity * 32, color, 0.42);
          if (text) this._spawnCallout(x, y - 20, text, color, 0.95, 0.7);
          break;
        }
        case 'anticipation': {
          this._spawnPulse('anticipation', x, y, 10, 52 + intensity * 36, color, 0.34);
          const count = Math.min(6, Math.max(2, Math.round(2 + intensity * 4)));
          for (let i = 0; i < count; i++) {
            const angle = (i / count) * Math.PI * 2 + this.fxRng() * 0.4;
            const speed = 45 + this.fxRng() * 55;
            this._spawnParticle(
              x + Math.cos(angle) * 28,
              y + Math.sin(angle) * 28,
              -Math.cos(angle) * speed,
              -Math.sin(angle) * speed,
              2.2, color, 0.28, 0, 'diamond', 0.5
            );
          }
          if (text) this._spawnCallout(x, y - 20, text, color, 0.95, 0.75);
          break;
        }
        case 'trail': {
          this._spawnTrail(x, y, 4 + intensity * 5, color, 0.16 + intensity * 0.08);
          break;
        }
        case 'floating_text': {
          this._spawnCallout(x, y, text || '!', color, 1.0 + intensity * 0.25, 0.9);
          break;
        }
        default:
          break;
      }
    }

    /**
     * Convert SimulationEvent[] up to currentTime into VisualFXDirectives (deduplicated by event.id).
     */
    processEvents(events, currentTime, options = {}) {
      if (!Array.isArray(events) || events.length === 0) return;
      const limitTime = typeof currentTime === 'number' ? currentTime : Infinity;

      for (let i = 0; i < events.length; i++) {
        const evt = events[i];
        if (!evt) continue;
        if (typeof evt.time === 'number' && evt.time > limitTime) continue;

        const key = evt.id || `${evt.type}_${evt.frame}_${i}`;
        if (this._seenEventIds.has(key)) continue;
        this._seenEventIds.add(key);

        // Evict oldest IDs incrementally; clearing the whole set can replay
        // recent collisions and create a burst of duplicated effects.
        if (this._seenEventIds.size > 4000) this._seenEventIds.delete(this._seenEventIds.values().next().value);

        const x = typeof evt.x === 'number' ? evt.x : 540;
        const y = typeof evt.y === 'number' ? evt.y : 960;
        const intensity = clamp((typeof evt.intensity === 'number' ? evt.intensity : 0.65) * (options.restrained ? 0.75 : 1), 0.1, 1.0);
        const callout = text => options.editorialCaptions ? undefined : text;
        const color = (evt.data && evt.data.color) || (evt.teamId === 'right' ? '#4ade80' : '#c084fc');

        if (evt.type === 'multiplication') {
          const factor = (evt.data && (evt.data.factor || evt.data.multiplier || evt.data.delta)) || 2;
          const label = evt.data && evt.data.label ? evt.data.label : `×${factor}!`;
          this.emit({ type: 'pop_ring', x, y, color, intensity });
          this.emit({ type: 'burst', x, y, color, intensity, text: callout(label) });
          this.emit({ type: 'flash', x, y, color, intensity: intensity * 0.7 });
        } else if (evt.type === 'course_stage') {
          this.emit({ type: 'gate_pulse', x, y, color: '#38bdf8', intensity: 0.72 });
          this.emit({ type: 'anticipation', x, y, color: '#facc15', intensity: 0.55 });
        } else if (evt.type === 'tile_boost') {
          this.emit({ type: 'gate_pulse', x, y, color, intensity: 0.6 });
        } else if (evt.type === 'tile_break') {
          this.emit({ type: 'sparks', x, y, color, intensity: 0.65 });
        } else if (evt.type === 'power_up' || evt.type === 'powerup') {
          const label = (evt.data && evt.data.label) || 'BOOST!';
          this.emit({ type: 'gate_pulse', x, y, color, intensity: Math.max(0.7, intensity) });
          this.emit({ type: 'burst', x, y, color, intensity: 0.75, text: callout(label) });
          this.emit({ type: 'flash', x, y, color, intensity: 0.65 });
        } else if (evt.type === 'tension' || evt.type === 'anticipation') {
          this.emit({ type: 'anticipation', x, y, color: '#facc15', intensity });
        } else if (evt.type === 'shield_block') {
          this.emit({ type: 'shield_pulse', x, y, color: '#38bdf8', intensity, text: callout('SHIELD!') });
          this.emit({ type: 'sparks', x, y, color: '#7dd3fc', intensity: intensity * 0.75 });
        } else if (evt.type === 'shield_recovery' || evt.type === 'shield_recover') {
          this.emit({ type: 'shield_recovery', x, y, color: '#38bdf8', intensity });
        } else if (evt.type === 'comeback_trigger') {
          this.emit({ type: 'shockwave', x, y, color: '#facc15', intensity: 0.95 });
          this.emit({ type: 'burst', x, y, color: '#facc15', intensity: 0.85, text: callout('COMEBACK!') });
        } else if (evt.type === 'elimination') {
          this.emit({ type: 'debris', x, y, color: '#fb7185', intensity: 0.85, text: callout('OUT!') });
          this.emit({ type: 'sparks', x, y, color: '#fda4af', intensity: 0.8 });
          this.emit({ type: 'shockwave', x, y, color: '#fb7185', intensity: 0.75 });
          this.emit({ type: 'flash', x, y, color: '#fb7185', intensity: 0.8 });
        } else if (evt.type === 'barrier_hit') {
          this.emit({ type: 'debris', x, y, color, intensity: intensity * 0.55 });
          this.emit({ type: 'flash', x, y, color, intensity: intensity * 0.45 });
        } else if (evt.type === 'barrier_break') {
          this.emit({ type: 'debris', x, y, color, intensity: 0.95, text: callout('BREAK!') });
          this.emit({ type: 'sparks', x, y, color, intensity: 0.85 });
          this.emit({ type: 'shockwave', x, y, color, intensity: 0.85 });
          this.emit({ type: 'flash', x, y, color, intensity: 0.75 });
        } else if (evt.type === 'gate') {
          this.emit({ type: 'gate_pulse', x, y, color, intensity: 0.75 });
          this.emit({ type: 'sparks', x, y, color, intensity: 0.55 });
        } else if (evt.type === 'gravity_shift') {
          this.emit({ type: 'shockwave', x: 540, y: 960, color: '#a78bfa', intensity: 0.75 });
          if (!options.editorialCaptions) this.emit({ type: 'floating_text', x: 540, y: 520, color: '#a78bfa', intensity: 0.8, text: 'GRAVITY SHIFT!' });
        } else if (evt.type === 'bounce') {
          this.emit({ type: 'flash', x, y, color, intensity: intensity * 0.35 });
          if (intensity >= 0.45) {
            this.emit({ type: 'sparks', x, y, color, intensity: intensity * 0.45 });
          }
        } else if (evt.type === 'near_miss') {
          this.emit({ type: 'sparks', x, y, color: '#facc15', intensity: 0.5 });
        } else if (evt.type === 'finish') {
          this.emit({ type: 'shockwave', x, y, color: '#ffd700', intensity: 1.0 });
          this.emit({ type: 'burst', x, y, color: '#ffd700', intensity: 1.0, text: callout('FINISH!') });
        }
      }
    }

    /**
     * Emit restrained motion trails for fast-moving balls without exceeding trail cap.
     */
    emitBallTrails(balls, defaultColor) {
      if (!Array.isArray(balls) || balls.length === 0) return;
      this._trailTick++;
      const stride = balls.length > 48 ? Math.ceil(balls.length / 36) : 1;
      for (let i = (this._trailTick % stride); i < balls.length; i += stride) {
        const b = balls[i];
        if (!b || b.eliminated) continue;
        const speedSq = (b.vx || 0) * (b.vx || 0) + (b.vy || 0) * (b.vy || 0);
        if (speedSq > 60000) {
          const speed = Math.sqrt(speedSq);
          const speedRatio = clamp((speed - 245) / 500, 0.2, 1.0);
          const r = clamp((b.radius || 10) * (0.32 + 0.14 * speedRatio), 2.5, 6.5);
          this._spawnTrail(b.x, b.y, r, b.color || defaultColor || '#ffffff', 0.12 + 0.05 * speedRatio, b.vx || 0, b.vy || 0);
        }
      }
    }

    update(dt = 1 / 60) {
      const step = clamp(Number(dt) || 1 / 60, 0.0001, 0.1);

      let pActive = 0;
      for (let i = 0; i < this.particlePool.length; i++) {
        const p = this.particlePool[i];
        if (!p.active) continue;
        p.life -= step;
        if (p.life <= 0) {
          p.active = false;
          continue;
        }
        const k = p.drag > 0 ? p.drag : 0;
        if (k > 1e-4) {
          const expD = Math.exp(-k * step);
          const intFactor = (1 - expD) / k;
          const gOverK = p.gravity / k;
          p.x += p.vx * intFactor;
          p.vx *= expD;
          p.y += (p.vy - gOverK) * intFactor + gOverK * step;
          p.vy = p.vy * expD + gOverK * (1 - expD);
        } else {
          p.x += p.vx * step;
          p.y += p.vy * step + 0.5 * p.gravity * step * step;
          p.vy += p.gravity * step;
        }
        p.rotation += p.vRot * step;
        pActive++;
      }
      this.activeParticles = pActive;

      let fActive = 0;
      for (let i = 0; i < this.flashPool.length; i++) {
        const f = this.flashPool[i];
        if (!f.active) continue;
        f.life -= step;
        if (f.life <= 0) {
          f.active = false;
          continue;
        }
        fActive++;
      }
      this.activeFlashes = fActive;

      let puActive = 0;
      for (let i = 0; i < this.pulsePool.length; i++) {
        const pu = this.pulsePool[i];
        if (!pu.active) continue;
        pu.life -= step;
        if (pu.life <= 0) {
          pu.active = false;
          continue;
        }
        puActive++;
      }
      this.activePulses = puActive;

      let tActive = 0;
      for (let i = 0; i < this.trailPool.length; i++) {
        const tr = this.trailPool[i];
        if (!tr.active) continue;
        tr.life -= step;
        if (tr.life <= 0) {
          tr.active = false;
          continue;
        }
        tActive++;
      }
      this.activeTrails = tActive;

      let cActive = 0;
      const calloutDragRate = 3.0;
      const calloutExp = Math.exp(-calloutDragRate * step);
      const calloutInt = (1 - calloutExp) / calloutDragRate;
      for (let i = 0; i < this.calloutPool.length; i++) {
        const c = this.calloutPool[i];
        if (!c.active) continue;
        c.life -= step;
        if (c.life <= 0) {
          c.active = false;
          continue;
        }
        c.y += c.vy * calloutInt;
        c.vy *= calloutExp;
        cActive++;
      }
      this.activeCallouts = cActive;
    }

    getActiveCounts() {
      return {
        particles: this.activeParticles,
        flashes: this.activeFlashes,
        pulses: this.activePulses,
        trails: this.activeTrails,
        callouts: this.activeCallouts
      };
    }

    render(ctx, theme = 'dark_arcade') {
      if (!ctx) return;
      const isDark = theme !== 'light_clean' && theme !== 'light';

      // 1. Restrained speed-gated motion trails
      ctx.save();
      for (let i = 0; i < this.trailPool.length; i++) {
        const tr = this.trailPool[i];
        if (!tr.active) continue;
        const lifeRatio = clamp(tr.life / tr.maxLife, 0, 1);
        const alpha = lifeRatio * (isDark ? 0.22 : 0.18);
        const radius = tr.radius * (0.35 + 0.65 * lifeRatio);
        ctx.fillStyle = hexToRgba(tr.color, alpha);
        ctx.beginPath();
        ctx.arc(tr.x, tr.y, radius, 0, Math.PI * 2);
        ctx.fill();
        if (tr.vx || tr.vy) {
          ctx.strokeStyle = hexToRgba(tr.color, alpha * 0.75);
          ctx.lineWidth = Math.max(1.5, radius * 0.9);
          ctx.beginPath();
          ctx.moveTo(tr.x, tr.y);
          ctx.lineTo(tr.x - tr.vx * 0.018 * lifeRatio, tr.y - tr.vy * 0.018 * lifeRatio);
          ctx.stroke();
        }
      }
      ctx.restore();

      // 2. Impact flashes (two-layer radial punch)
      ctx.save();
      for (let i = 0; i < this.flashPool.length; i++) {
        const f = this.flashPool[i];
        if (!f.active) continue;
        const t = clamp(f.life / f.maxLife, 0, 1);
        const r = f.radius * (1.15 - 0.35 * t);
        ctx.fillStyle = hexToRgba(f.color, t * (isDark ? 0.36 : 0.24));
        ctx.beginPath();
        ctx.arc(f.x, f.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = hexToRgba('#ffffff', t * (isDark ? 0.28 : 0.20));
        ctx.beginPath();
        ctx.arc(f.x, f.y, r * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 3. Shockwaves, Gate pulses, Pop rings & Shield absorption/recovery rings
      ctx.save();
      for (let i = 0; i < this.pulsePool.length; i++) {
        const pu = this.pulsePool[i];
        if (!pu.active) continue;
        const rawProgress = 1 - clamp(pu.life / pu.maxLife, 0, 1);
        // Ease-out cubic for crisp physical expansion
        const eased = 1 - Math.pow(1 - rawProgress, 3);
        const alpha = (1 - rawProgress) * (isDark ? 0.85 : 0.72);

        if (pu.kind === 'shield_recovery' || pu.kind === 'anticipation') {
          // Inward-contracting recovery / anticipation ring
          const r = lerp(pu.maxRadius, pu.radius, eased);
          ctx.strokeStyle = hexToRgba(pu.color, alpha);
          ctx.lineWidth = pu.kind === 'anticipation' ? 2.6 : 3.5;
          ctx.beginPath();
          ctx.arc(pu.x, pu.y, r, 0, Math.PI * 2);
          ctx.stroke();
        } else if (pu.kind === 'shield_pulse' || pu.kind === 'gate_pulse' || pu.kind === 'pop_ring') {
          const r = lerp(pu.radius, pu.maxRadius, eased);
          ctx.strokeStyle = hexToRgba(pu.color, alpha);
          ctx.lineWidth = pu.kind === 'shield_pulse' ? 4.5 : (pu.kind === 'pop_ring' ? 3.8 : 3.2);
          ctx.beginPath();
          ctx.arc(pu.x, pu.y, r, 0, Math.PI * 2);
          ctx.stroke();
          // Secondary inner echo ring
          ctx.strokeStyle = hexToRgba(pu.color, alpha * 0.48);
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(pu.x, pu.y, r * 0.72, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          const r = lerp(pu.radius, pu.maxRadius, eased);
          ctx.strokeStyle = hexToRgba(pu.color, alpha);
          ctx.lineWidth = 3.0;
          ctx.beginPath();
          ctx.arc(pu.x, pu.y, r, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.restore();

      // 4. Pooled particles (circle, diamond, tumbling shard, velocity spark)
      ctx.save();
      for (let i = 0; i < this.particlePool.length; i++) {
        const p = this.particlePool[i];
        if (!p.active) continue;
        const alpha = clamp(p.life / p.maxLife, 0, 1);
        if (p.shape === 'spark') {
          ctx.strokeStyle = hexToRgba(p.color, alpha);
          ctx.lineWidth = Math.max(1.5, p.radius * 0.85);
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.028, p.y - p.vy * 0.028);
          ctx.stroke();
        } else if (p.shape === 'shard') {
          ctx.fillStyle = hexToRgba(p.color, alpha);
          const cos = Math.cos(p.rotation);
          const sin = Math.sin(p.rotation);
          const w = p.radius * 1.3;
          const h = p.radius * 0.75;
          ctx.beginPath();
          ctx.moveTo(p.x + (-w * cos - (-h) * sin), p.y + (-w * sin + (-h) * cos));
          ctx.lineTo(p.x + (w * cos - (-h) * sin), p.y + (w * sin + (-h) * cos));
          ctx.lineTo(p.x + (w * 0.7 * cos - h * sin), p.y + (w * 0.7 * sin + h * cos));
          ctx.lineTo(p.x + (-w * cos - h * sin), p.y + (-w * sin + h * cos));
          ctx.closePath();
          ctx.fill();
          // Subtle bevel highlight edge on shard
          ctx.strokeStyle = hexToRgba('#ffffff', alpha * 0.42);
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(p.x + (-w * cos - (-h) * sin), p.y + (-w * sin + (-h) * cos));
          ctx.lineTo(p.x + (w * cos - (-h) * sin), p.y + (w * sin + (-h) * cos));
          ctx.stroke();
        } else if (p.shape === 'diamond') {
          ctx.fillStyle = hexToRgba(p.color, alpha);
          const s = p.radius * 1.25;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y - s);
          ctx.lineTo(p.x + s, p.y);
          ctx.lineTo(p.x, p.y + s);
          ctx.lineTo(p.x - s, p.y);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.fillStyle = hexToRgba(p.color, alpha);
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      // 5. Floating callout text with pop-in transition
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < this.calloutPool.length; i++) {
        const c = this.calloutPool[i];
        if (!c.active) continue;
        const t = clamp(c.life / c.maxLife, 0, 1);
        const elapsed = c.maxLife - c.life;
        let popScale = 1.0;
        if (elapsed < 0.08) {
          popScale = lerp(0.55, 1.16, elapsed / 0.08);
        } else if (elapsed < 0.16) {
          popScale = lerp(1.16, 1.0, (elapsed - 0.08) / 0.08);
        }
        const alpha = t < 0.25 ? t / 0.25 : 1.0;
        const fontSize = Math.round(34 * c.scale * popScale);
        ctx.globalAlpha = clamp(alpha, 0, 1);
        ctx.font = `800 ${fontSize}px "Inter", "Segoe UI", Arial, sans-serif`;
        ctx.lineWidth = 5;
        ctx.strokeStyle = isDark ? 'rgba(6, 10, 20, 0.92)' : 'rgba(255, 255, 255, 0.95)';
        ctx.strokeText(c.text, c.x, c.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
      }
      ctx.restore();
    }
  }

  if (typeof window !== 'undefined') {
    window.FXEngine = FXEngine;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { FXEngine };
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
