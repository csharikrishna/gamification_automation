// AudioDirector: Converts SimulationEvent[] + optional NarrativePlan + optional EditorialTimeline
// into AudioDirective[] (with exact speed-ramp timestamp/frame remapping), and renders WAV audio
// with mass-dependent & material-responsive modal impacts, dynamic tension-building music,
// stereo panning, density management, event-synchronized ducking, and zero-clipping limiting.
// UMD-compatible for Node.js and browser Studio (index.html).

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    const fs = require('fs');
    const path = require('path');
    const { SoundProfiles } = require('./sound-profiles');
    const { PremiumAudio } = require('./premium-mixer');
    const { AudioSynthesizer } = require('./audio-mixer');
    module.exports = factory(fs, path, SoundProfiles, PremiumAudio, AudioSynthesizer);
  } else {
    root.AudioDirector = factory(null, null, root.SoundProfiles, null, null).AudioDirector;
  }
}(typeof self !== 'undefined' ? self : this, function (fs, path, SoundProfiles, PremiumAudio, AudioSynthesizer) {
  'use strict';

  const TAU = 2 * Math.PI;
  const PENTA = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24, 27];

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function semiToHz(baseHz, semitones) {
    return baseHz * Math.pow(2, (semitones || 0) / 12);
  }

  function noteHz(semi) {
    return 220 * Math.pow(2, semi / 12);
  }

  function hash01(a, b = 0) {
    let h = (Math.imul((a * 1e3) | 0, 2654435761) ^ Math.imul((b + 1) | 0, 1597334677)) >>> 0;
    h ^= h >>> 15;
    h = Math.imul(h, 2246822519) >>> 0;
    h ^= h >>> 13;
    return (h >>> 0) / 4294967296;
  }

  function laneToPan(lane, explicitPan) {
    if (typeof explicitPan === 'number' && Number.isFinite(explicitPan)) {
      return clamp(explicitPan, -0.85, 0.85);
    }
    if (lane === 'left') return -0.45;
    if (lane === 'right') return 0.45;
    return 0;
  }

  class AudioDirector {
    constructor(options = {}) {
      this.profile = options.profile || 'marble_lab_arcade';
      this.engine = options.engine || 'premium';
      this.sampleRate = options.sampleRate || (this.engine === 'synthesizer' ? 44100 : 48000);
      this.music = options.music;
      if (this.music !== undefined) {
        this._resolveMusicPolicy(this.music, true, options.musicGain);
      }
      this.fps = options.fps || 60;
    }

    _resolveMusicPolicy(musicOpt, profileEnabled, explicitGain) {
      const gainOverride = Number.isFinite(explicitGain) ? clamp(explicitGain, 0, 1) : null;
      if (musicOpt === undefined) {
        return { enabled: Boolean(profileEnabled), gain: gainOverride !== null ? gainOverride : 1.0 };
      }
      if (musicOpt === false || musicOpt === 'off' || musicOpt === 'none') {
        return { enabled: false, gain: 0 };
      }
      if (musicOpt === 'subtle') {
        return { enabled: true, gain: gainOverride !== null ? gainOverride : 0.38 };
      }
      if (musicOpt === true || musicOpt === 'full') {
        return { enabled: true, gain: gainOverride !== null ? gainOverride : 1.0 };
      }
      throw new Error(`Invalid AudioDirector music policy: ${String(musicOpt)}`);
    }

    /**
     * Build a deterministic, monotonic simTime <-> videoTime mapper from an EditorialTimeline.
     */
    buildTimeMapper(editorialTimeline) {
      if (!editorialTimeline) {
        return {
          simTimeToVideoTime: (t) => Math.max(0, Number(t) || 0),
          videoTimeToSimTime: (v) => Math.max(0, Number(v) || 0),
          playbackRateAt: () => 1.0,
          simTimeToVideoFrame: (t, fps = this.fps) => Math.round(Math.max(0, Number(t) || 0) * fps)
        };
      }

      if (typeof editorialTimeline.simTimeToVideoTime === 'function') {
        const simToVid = (t) => Math.max(0, editorialTimeline.simTimeToVideoTime(t));
        const vidToSim = typeof editorialTimeline.videoTimeToSimTime === 'function'
          ? (v) => Math.max(0, editorialTimeline.videoTimeToSimTime(v))
          : (v) => Math.max(0, Number(v) || 0);
        const rateAt = typeof editorialTimeline.playbackRateAt === 'function'
          ? (t) => editorialTimeline.playbackRateAt(t)
          : () => 1.0;
        return {
          simTimeToVideoTime: simToVid,
          videoTimeToSimTime: vidToSim,
          playbackRateAt: rateAt,
          simTimeToVideoFrame: (t, fps = this.fps) => Math.round(simToVid(t) * fps)
        };
      }

      const rawSegments = Array.isArray(editorialTimeline.segments) ? editorialTimeline.segments : [];
      if (rawSegments.length === 0) {
        return {
          simTimeToVideoTime: (t) => Math.max(0, Number(t) || 0),
          videoTimeToSimTime: (v) => Math.max(0, Number(v) || 0),
          playbackRateAt: () => 1.0,
          simTimeToVideoFrame: (t, fps = this.fps) => Math.round(Math.max(0, Number(t) || 0) * fps)
        };
      }

      const sorted = rawSegments.slice().sort((a, b) => (a.simStart || 0) - (b.simStart || 0));
      let accVideo = 0;
      const segments = sorted.map((seg) => {
        const simStart = Number(seg.simStart) || 0;
        const simEnd = Math.max(simStart, Number(seg.simEnd) || simStart);
        const rate = (typeof seg.playbackRate === 'number' && seg.playbackRate > 0) ? seg.playbackRate : 1.0;
        const videoStart = accVideo;
        const videoDur = (simEnd - simStart) / rate;
        accVideo += videoDur;
        return { simStart, simEnd, playbackRate: rate, videoStart, videoEnd: accVideo };
      });

      const simTimeToVideoTime = (simTime) => {
        const t = Number(simTime) || 0;
        if (t <= segments[0].simStart) {
          return Math.max(0, t / segments[0].playbackRate);
        }
        for (let i = 0; i < segments.length; i++) {
          const s = segments[i];
          if (t >= s.simStart && t <= s.simEnd) {
            return s.videoStart + (t - s.simStart) / s.playbackRate;
          }
          if (i + 1 < segments.length && t > s.simEnd && t < segments[i + 1].simStart) {
            return s.videoEnd + (t - s.simEnd);
          }
        }
        const last = segments[segments.length - 1];
        return last.videoEnd + (t - last.simEnd) / last.playbackRate;
      };

      const videoTimeToSimTime = (videoTime) => {
        const v = Math.max(0, Number(videoTime) || 0);
        if (v <= segments[0].videoStart) {
          return Math.max(0, v * segments[0].playbackRate);
        }
        for (let i = 0; i < segments.length; i++) {
          const s = segments[i];
          if (v >= s.videoStart && v <= s.videoEnd) {
            return s.simStart + (v - s.videoStart) * s.playbackRate;
          }
          if (i + 1 < segments.length && v > s.videoEnd && v < segments[i + 1].videoStart) {
            return s.simEnd + (v - s.videoEnd);
          }
        }
        const last = segments[segments.length - 1];
        return last.simEnd + (v - last.videoEnd) * last.playbackRate;
      };

      const playbackRateAt = (simTime) => {
        const t = Number(simTime) || 0;
        if (t < segments[0].simStart) return segments[0].playbackRate;
        for (let i = 0; i < segments.length; i++) {
          if (t >= segments[i].simStart && t <= segments[i].simEnd) {
            return segments[i].playbackRate;
          }
        }
        return segments[segments.length - 1].playbackRate;
      };

      return {
        simTimeToVideoTime,
        videoTimeToSimTime,
        playbackRateAt,
        simTimeToVideoFrame: (simTime, fps = this.fps) => Math.round(simTimeToVideoTime(simTime) * fps)
      };
    }

    remapTime(simTime, editorialTimeline) {
      return this.buildTimeMapper(editorialTimeline).simTimeToVideoTime(simTime);
    }

    /**
     * Convert SimulationEvent[] + optional NarrativePlan + optional EditorialTimeline -> AudioDirective[].
     */
    direct(events = [], narrativePlan = null, editorialTimeline = null, options = {}) {
      const profileName = options.profile || this.profile;
      const fps = options.fps || this.fps || 60;
      const mapper = this.buildTimeMapper(editorialTimeline);

      const anchorIds = new Set();
      if (narrativePlan && Array.isArray(narrativePlan.beats)) {
        for (const beat of narrativePlan.beats) {
          if (beat && beat.anchorEventId) anchorIds.add(beat.anchorEventId);
        }
      }

      const directives = [];
      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        if (!ev) continue;
        const simTime = typeof ev.time === 'number' ? ev.time : 0;
        const videoTime = mapper.simTimeToVideoTime(simTime);
        const playbackRate = mapper.playbackRateAt(simTime);

        const isAnchor = ev.id && anchorIds.has(ev.id);
        const dir = SoundProfiles.mapEventToDirective(ev, profileName, { time: videoTime });
        dir.playbackRate = Number(playbackRate.toFixed(4));
        dir.videoFrame = Math.round(dir.time * fps);
        if (isAnchor) {
          dir.intensity = Number(clamp(dir.intensity + 0.1, 0, 1).toFixed(4));
        }
        directives.push(dir);
      }

      // Ensure narrative beats have corresponding structural audio cues if missing
      if (narrativePlan && Array.isArray(narrativePlan.beats)) {
        const hasCueNear = (cueName, t, windowSec) =>
          directives.some((d) => d.cue === cueName && Math.abs(d.time - t) <= windowSec);

        for (const beat of narrativePlan.beats) {
          if (!beat) continue;
          const beatSimTime = beat.startTime || 0;
          const beatTime = mapper.simTimeToVideoTime(beatSimTime);
          const beatRate = mapper.playbackRateAt(beatSimTime);
          if (beat.beatType === 'stop_scroll' && !hasCueNear('intro_hit', beatTime, 0.25)) {
            const d = SoundProfiles.mapEventToDirective(
              { type: 'intro', lane: 'center', intensity: beat.intensity ?? 0.95 },
              profileName,
              { time: beatTime }
            );
            d.playbackRate = Number(beatRate.toFixed(4));
            d.videoFrame = Math.round(d.time * fps);
            directives.push(d);
          } else if (beat.beatType === 'tension' && !hasCueNear('tension_riser', beatTime, 0.5)) {
            const d = SoundProfiles.mapEventToDirective(
              { type: 'tension', lane: 'center', intensity: beat.intensity ?? 0.88 },
              profileName,
              { time: beatTime }
            );
            d.playbackRate = Number(beatRate.toFixed(4));
            d.videoFrame = Math.round(d.time * fps);
            directives.push(d);
          }
          // Payoff sound comes only from the real finish event above.
          // Never synthesize a finish at the start of an earlier payoff beat.
        }
      }

      directives.sort((a, b) => a.time - b.time);
      return directives;
    }

    /**
     * Verify exact frame-to-event synchronization across normal, accelerated, and slow-motion segments.
     */
    verifySync(events = [], editorialTimeline = null, fps = this.fps) {
      const mapper = this.buildTimeMapper(editorialTimeline);
      const directives = this.direct(events, null, editorialTimeline, { fps });
      let maxDriftSec = 0;
      let maxFrameError = 0;
      let matchedCount = 0;
      let monotonic = true;

      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        const expectedTime = mapper.simTimeToVideoTime(ev.time || 0);
        const expectedFrame = Math.round(expectedTime * fps);
        const match = directives.find((d) =>
          Math.abs(d.time - expectedTime) <= 1e-5 && d.eventType === (ev.type || 'bounce')
        );
        if (match) {
          matchedCount++;
          maxDriftSec = Math.max(maxDriftSec, Math.abs(match.time - expectedTime));
          maxFrameError = Math.max(maxFrameError, Math.abs((match.videoFrame ?? expectedFrame) - expectedFrame));
        }
      }
      for (let i = 1; i < directives.length; i++) {
        if (directives[i].time < directives[i - 1].time) {
          monotonic = false;
          break;
        }
      }

      return {
        synchronized: monotonic && matchedCount === events.length && maxDriftSec <= 1e-4 && maxFrameError === 0,
        monotonic,
        matchedCount,
        maxDriftSec,
        maxFrameError,
        directiveCount: directives.length
      };
    }

    /**
     * Render WAV audio (both file if outPath is provided, and Buffer) from events or directives.
     */
    renderWav(events = [], durationSec = 10, outPath = null, options = {}) {
      if (!PremiumAudio && !AudioSynthesizer) {
        throw new Error('AudioDirector.renderWav requires Node.js audio mixers.');
      }

      const profile = SoundProfiles.getProfile(options.profile || this.profile);
      const engine = options.engine || this.engine;
      const sampleRate = options.sampleRate || (engine === 'synthesizer' ? 44100 : this.sampleRate);

      // Accept either raw SimulationEvent[] or pre-built AudioDirective[]
      const isDirectives = Array.isArray(events) && events.length > 0 && events[0].cue && !events[0].type;
      const directives = isDirectives
        ? events.slice().sort((a, b) => a.time - b.time)
        : this.direct(events, options.narrativePlan || null, options.editorialTimeline || null, {
          profile,
          fps: options.fps || this.fps
        });

      const safeDuration = Math.max(0.25, Number(durationSec) || 10);

      if (engine === 'synthesizer') {
        return this._renderWithSynthesizer(directives, safeDuration, outPath, sampleRate);
      }
      return this._renderWithPremium(directives, safeDuration, outPath, sampleRate, profile, options);
    }

    _renderWithSynthesizer(directives, durationSec, outPath, sampleRate) {
      const synth = new AudioSynthesizer(sampleRate);
      const mappedEvents = directives.map((d) => {
        let type = 'bounce';
        if (d.cue === 'barrier_break') type = 'gate';
        else if (d.cue === 'rise_tone') type = 'multiplication';
        else if (d.cue === 'tension_riser') type = 'tension';
        else if (d.cue === 'payoff') type = 'finish';
        else if (d.cue === 'intro_hit') type = 'intro';
        else if (d.cue === 'powerup') type = 'lead';
        else if (d.cue === 'gravity') type = 'tension';
        else if (d.cue === 'shield') type = 'gate';
        else if (d.cue === 'elimination') type = 'gate';

        return {
          type,
          time: d.time,
          lane: d.lane,
          impactForce: 0.8 + d.intensity * 1.0,
          pitch: semiToHz(560, d.pitchSemitones),
          volume: 0.06 + d.intensity * 0.12,
          final: d.cue === 'elimination' || d.intensity >= 0.92,
          count: d.count || Math.max(4, Math.round(d.intensity * 10))
        };
      });

      const targetPath = outPath || null;
      let buffer;
      if (targetPath) {
        fs.mkdirSync(path.dirname(targetPath), { recursive: true });
        synth.generateWav(mappedEvents, durationSec, targetPath);
        buffer = fs.readFileSync(targetPath);
      } else {
        const os = require('os');
        const tmp = path.join(os.tmpdir(), `audio_dir_${Date.now()}_${Math.random().toString(36).slice(2)}.wav`);
        synth.generateWav(mappedEvents, durationSec, tmp);
        buffer = fs.readFileSync(tmp);
        try { fs.unlinkSync(tmp); } catch (_) {}
      }

      return { outPath: targetPath, buffer, directives, sampleRate, durationSec };
    }

    _renderWithPremium(directives, durationSec, outPath, sampleRate, profile, options) {
      const mixer = new PremiumAudio(sampleRate);
      const n = Math.ceil(durationSec * mixer.sr);
      const dryL = new Float32Array(n);
      const dryR = new Float32Array(n);
      const sendL = new Float32Array(n);
      const sendR = new Float32Array(n);
      const duck = new Float32Array(n).fill(1);
      const bus = { dryL, dryR, sendL, sendR, n };

      // 1. Event-synchronized ducking from directive.duckMusicDb
      for (const d of directives) {
        if (typeof d.duckMusicDb === 'number' && d.duckMusicDb < 0) {
          const linearGain = Math.pow(10, d.duckMusicDb / 20);
          const depth = clamp(1 - linearGain, 0, 0.92);
          const duckLen = d.cue === 'payoff' ? 1.6
            : d.cue === 'tension_riser' ? 0.9
              : d.cue === 'intro_hit' ? 0.6
                : d.cue === 'elimination' ? 0.65
                  : d.cue === 'barrier_break' ? 0.55
                    : 0.45;
          mixer.duckAt(duck, d.time, depth, duckLen);
        }
      }

      // 2. Impact density management:
      //    - 60ms density bins for level scaling
      //    - 12ms micro-window polyphony cap (max 4 simultaneous clicks, keeping highest intensity)
      const win60 = Math.max(1, Math.floor(0.06 * mixer.sr));
      const bins = new Float32Array(Math.ceil(n / win60) + 1);
      const microWin = Math.max(1, Math.floor(0.012 * mixer.sr));
      const microMap = new Map();

      directives.forEach((d, idx) => {
        if (d.cue !== 'click') return;
        const at = Math.floor(d.time * mixer.sr);
        if (at < 0 || at >= n) return;
        const b60 = Math.floor(at / win60);
        if (b60 >= 0 && b60 < bins.length) bins[b60] += 1;

        const mKey = Math.floor(at / microWin);
        let list = microMap.get(mKey);
        if (!list) {
          list = [];
          microMap.set(mKey, list);
        }
        list.push({ idx, intensity: d.intensity });
      });

      const suppressedClicks = new Set();
      for (const list of microMap.values()) {
        if (list.length > 4) {
          list.sort((a, b) => b.intensity - a.intensity);
          for (let k = 4; k < list.length; k++) {
            suppressedClicks.add(list[k].idx);
          }
        }
      }

      const gateCount = { left: 0, right: 0, center: 0 };
      const payoffDir = directives.find((d) => d.cue === 'payoff');
      const tensionDir = directives.find((d) => d.cue === 'tension_riser');

      // 3. Render each directive onto PremiumAudio's dry/send buses
      directives.forEach((d, idx) => {
        const at = Math.floor(d.time * mixer.sr);
        if (at < 0 || at >= n) return;
        const pan = laneToPan(d.lane, d.pan);

        if (d.cue === 'click') {
          if (suppressedClicks.has(idx)) return;
          const dens = bins[Math.floor(at / win60)] || 1;
          const level = 1 / Math.pow(Math.max(1, dens / 2), 0.65);
          this._renderModalImpact(mixer, bus, at, pan, d, idx, level, duck);
        } else if (d.cue === 'barrier_break') {
          const k = gateCount[d.lane] = (gateCount[d.lane] || 0) + 1;
          this._renderGateOrBarrier(mixer, bus, at, pan, d, k);
        } else if (d.cue === 'rise_tone') {
          this._renderMultiplicationCue(mixer, bus, at, pan, d, idx);
        } else if (d.cue === 'intro_hit') {
          mixer.whooshHit(bus, at);
        } else if (d.cue === 'tension_riser') {
          const riserDur = payoffDir && payoffDir.time > d.time
            ? clamp(payoffDir.time - d.time, 0.6, 3.5)
            : 2.0;
          mixer.riser(bus, at, riserDur);
        } else if (d.cue === 'payoff') {
          mixer.finishHit(bus, at);
        } else if (d.cue === 'shield') {
          this._renderShieldChime(mixer, bus, at, pan, d);
        } else if (d.cue === 'elimination') {
          this._renderEliminationHit(mixer, bus, at, pan, d);
        } else if (d.cue === 'powerup') {
          this._renderPowerupSweep(mixer, bus, at, pan, d);
        } else if (d.cue === 'gravity') {
          this._renderGravityShift(mixer, bus, at, pan, d);
        }
      });

      // 4. Dynamic tension-building music bed (supports full / subtle / off, fail-closed on invalid policy)
      const musicPolicy = this._resolveMusicPolicy(
        options.music !== undefined ? options.music : this.music,
        profile.musicEnabled,
        options.musicGain
      );
      if (musicPolicy.enabled && musicPolicy.gain > 0) {
        const tensionAt = tensionDir ? tensionDir.time : durationSec * 0.65;
        const finishAt = payoffDir ? payoffDir.time : Math.max(0.5, durationSec - 2.5);
        this._renderDynamicMusicBed(mixer, bus, durationSec, duck, directives, tensionAt, finishAt, musicPolicy.gain);
      }

      // 5. Room reverb + soft limiting + restrained mastering (~ -13 LUFS target, zero clipping) + edge fades
      const [wetL, wetR] = mixer.reverb(sendL, sendR);
      const outL = new Float32Array(n);
      const outR = new Float32Array(n);
      for (let s = 0; s < n; s++) {
        outL[s] = mixer.soft(dryL[s] + wetL[s] * 0.30);
        outR[s] = mixer.soft(dryR[s] + wetR[s] * 0.30);
      }

      // 4ms fade-in + 200ms fade-out to prevent edge clicks
      const fadeIn = Math.min(n, Math.floor(0.004 * mixer.sr));
      for (let s = 0; s < fadeIn; s++) {
        const g = s / fadeIn;
        outL[s] *= g;
        outR[s] *= g;
      }
      const fadeOut = Math.min(n, Math.floor(0.2 * mixer.sr));
      for (let s = Math.max(0, n - fadeOut); s < n; s++) {
        const g = (n - s) / fadeOut;
        outL[s] *= g;
        outR[s] *= g;
      }

      const mastering = this._applyRestrainedMastering(outL, outR, mixer.sr, options);

      const buffer = mixer.wav([outL, outR]);
      if (outPath) {
        fs.mkdirSync(path.dirname(outPath), { recursive: true });
        fs.writeFileSync(outPath, buffer);
      }

      return {
        outPath: outPath || null,
        buffer,
        directives,
        sampleRate: mixer.sr,
        durationSec,
        peak: mastering.peak,
        mastering
      };
    }

    /**
     * Mass-dependent & material-responsive modal impact synthesis (glass/ceramic/metal/stone + tile/barrier/peg/wall).
     */
    _renderModalImpact(mixer, bus, at, pan, d, idx, level, duck) {
      const matKey = d.material && SoundProfiles.MATERIAL_PROFILES[d.material] ? d.material : 'glass';
      const mat = SoundProfiles.MATERIAL_PROFILES[matKey];
      const tgtKey = d.targetMaterial && SoundProfiles.TARGET_MATERIALS[d.targetMaterial] ? d.targetMaterial : 'peg';
      const tgt = SoundProfiles.TARGET_MATERIALS[tgtKey];

      const mass = typeof d.mass === 'number' && d.mass > 0 ? d.mass : 1.0;
      const speedNorm = typeof d.impactSpeed === 'number' && d.impactSpeed > 0
        ? clamp(d.impactSpeed / mat.refSpeed, 0.25, 1.6)
        : clamp(0.45 + d.intensity * 0.95, 0.25, 1.5);

      const duckFactor = 0.6 + 0.4 * duck[Math.min(duck.length - 1, at)];
      const amp = mat.gain * Math.pow(speedNorm, 1.15) * level * (0.85 + 0.3 * hash01(idx, 1)) * duckFactor;
      if (amp < 0.003) return;

      // Base frequency combines material range, target surface multiplier, and mass/profile pitchSemitones
      const rawBase = mat.baseHzRange[0] + (mat.baseHzRange[1] - mat.baseHzRange[0]) * hash01(idx, 2);
      const massModulatedBase = clamp(semiToHz(rawBase * tgt.freqMul, d.pitchSemitones), 110, 8000);

      // Playback rate & mass adjust decay tail without shifting onset
      const rate = d.playbackRate || 1.0;
      const rateDecayScale = clamp(1 / Math.sqrt(Math.max(0.25, rate)), 0.65, 1.45);
      const massDecayScale = clamp(0.8 + 0.22 * Math.sqrt(mass), 0.7, 1.75);
      const decayScale = tgt.decayMul * rateDecayScale * massDecayScale;

      const bright = 0.45 + 0.55 * Math.min(1, speedNorm);
      const [L, R] = mixer.gains(pan);
      const send = clamp((mat.reverbSend + tgt.reverbSend) * 0.5, 0.1, 0.55);
      const w = mixer.put(bus, at, L, R, send);

      const modes = mat.modes.map(([ratio, decay, g], j) => ({
        f: massModulatedBase * ratio * (1 + 0.004 * (hash01(idx, 3 + j) - 0.5)),
        d: decay * decayScale * (0.85 + 0.3 * Math.min(1, speedNorm)),
        g: g * (j === 0 ? 1 : bright),
        ph: hash01(idx, 9 + j) * TAU
      }));

      // Add low-end thud mode for tile / barrier / fortress / floor / heavy mass impacts
      if (tgt.subGain > 0 || mass >= 1.5) {
        const subFreq = clamp(massModulatedBase * 0.32, 62, 320);
        const massSub = mass >= 1.5 ? clamp(0.22 + Math.log2(mass) * 0.14, 0.22, 0.72) : 0;
        const subGain = Math.max(tgt.subGain, massSub);
        modes.push({ f: subFreq, d: 0.085 * decayScale, g: subGain, ph: 0 });
        if (mass >= 3.0 || tgtKey === 'fortress') {
          modes.push({ f: Math.max(48, subFreq * 0.55), d: 0.105 * decayScale, g: subGain * 0.65, ph: 0 });
        }
      }

      const maxDecay = Math.max(...modes.map((m) => m.d));
      const len = Math.min(Math.floor(0.8 * mixer.sr), Math.floor(maxDecay * 4.5 * mixer.sr));
      const clickLen = Math.floor(0.0018 * mixer.sr);
      const clickAmt = mat.clickMix * tgt.clickMul;
      let seed = (idx * 2654435761 + 17) >>> 0;

      for (let s = 0; s < len; s++) {
        const t = s / mixer.sr;
        let y = 0;
        for (let m = 0; m < modes.length; m++) {
          const md = modes[m];
          y += md.g * Math.exp(-t / md.d) * Math.sin(TAU * md.f * t + md.ph);
        }
        if (s < clickLen) {
          seed = (seed * 1664525 + 1013904223) >>> 0;
          y += clickAmt * ((seed / 4294967296) - 0.5) * 2 * (1 - s / clickLen);
        }
        w(s, y * amp * 0.48);
      }
    }

    /**
     * Gate activation (ascending lock-in chime), Tile destruction (ceramic crack + debris),
     * Fortress break (heavy masonry boom + stone crumble), vs Barrier break (shatter + sub thump + pentatonic chime).
     */
    _renderGateOrBarrier(mixer, bus, at, pan, d, k) {
      if (d.eventType === 'gate' && d.subType === 'activate') {
        const [L, R] = mixer.gains(pan * 0.75);
        const w = mixer.put(bus, at, L, R, 0.45);
        const len = Math.floor(0.55 * mixer.sr);
        const note = semiToHz(noteHz(PENTA[Math.min(PENTA.length - 1, k + 2)] + 12), d.pitchSemitones * 0.5);
        const amp = 0.26 * (0.6 + 0.4 * d.intensity);
        for (let s = 0; s < len; s++) {
          const t = s / mixer.sr;
          const sweepF = note * (0.55 + 0.45 * Math.min(1, t / 0.06));
          const env = Math.exp(-t / 0.16) * Math.min(1, t / 0.004);
          const body = Math.sin(TAU * sweepF * t) + 0.35 * Math.sin(TAU * sweepF * 2 * t) * Math.exp(-t / 0.08);
          w(s, body * env * amp);
        }
        return;
      }

      if (d.eventType === 'tile_break' || d.eventType === 'tile_destroy' || d.targetMaterial === 'tile') {
        const [L, R] = mixer.gains(pan * 0.85);
        const w = mixer.put(bus, at, L, R, 0.35);
        const len = Math.floor(0.52 * mixer.sr);
        const baseF = clamp(semiToHz(420, d.pitchSemitones), 180, 960);
        const amp = 0.30 * (0.55 + 0.45 * d.intensity);
        let seed = (at * 1103515245 + 97) >>> 0;
        let hp = 0;
        for (let s = 0; s < len; s++) {
          const t = s / mixer.sr;
          seed = (seed * 1664525 + 1013904223) >>> 0;
          const nz = (seed / 4294967296) * 2 - 1;
          hp = 0.72 * (hp + nz - (s === 0 ? 0 : nz * 0.5));
          const crack = nz * Math.exp(-t / 0.025) * 0.65 + hp * Math.exp(-t / 0.14) * 0.18;
          const thud = Math.sin(TAU * (82 + 95 * Math.exp(-t / 0.035)) * t) * Math.exp(-t / 0.09) * 0.55;
          const snap = (Math.sin(TAU * baseF * t) + 0.45 * Math.sin(TAU * baseF * 2.32 * t)) * Math.exp(-t / 0.055) * 0.45;
          w(s, (crack + thud + snap) * amp);
        }
        return;
      }

      if (d.eventType === 'fortress_break' || d.targetMaterial === 'fortress') {
        const [L, R] = mixer.gains(pan * 0.65);
        const w = mixer.put(bus, at, L, R, 0.50);
        const len = Math.floor(0.95 * mixer.sr);
        const note = semiToHz(noteHz(PENTA[Math.min(PENTA.length - 1, k + 1)] + 6), d.pitchSemitones * 0.4);
        const amp = 0.36 * (0.6 + 0.4 * d.intensity);
        let seed = (at * 747796405 + 53) >>> 0;
        let lp = 0;
        for (let s = 0; s < len; s++) {
          const t = s / mixer.sr;
          seed = (seed * 1664525 + 1013904223) >>> 0;
          const nz = (seed / 4294967296) * 2 - 1;
          lp += 0.18 * (nz - lp);
          const crumble = lp * Math.exp(-t / 0.22) * 0.55 + nz * Math.exp(-t / 0.04) * 0.35;
          const boom = Math.sin(TAU * (46 + 75 * Math.exp(-t / 0.055)) * t) * Math.exp(-t / 0.24) * 0.72;
          const bell = (Math.sin(TAU * note * t) + 0.32 * Math.sin(TAU * note * 2.76 * t)) * Math.exp(-t / 0.45) * 0.28;
          w(s, (crumble + boom + bell) * amp);
        }
        return;
      }

      // Barrier break / gate shatter
      mixer.gate(bus, at, { lane: d.lane, final: d.intensity >= 0.9 }, k, pan);
    }

    /**
     * Multiplication & lead-change cues with pitch-shifted sparkle arpeggio.
     */
    _renderMultiplicationCue(mixer, bus, at, pan, d, idx) {
      const count = d.count || Math.max(3, Math.round(d.intensity * 8));
      const notes = Math.min(7, 3 + Math.floor(Math.log2(Math.max(2, count))));
      const baseShift = clamp(d.pitchSemitones * 0.35, -6, 9);
      const amp = 0.075 * (0.6 + 0.4 * d.intensity);

      for (let j = 0; j < notes; j++) {
        const start = at + Math.floor(j * 0.042 * mixer.sr);
        const f = semiToHz(noteHz(PENTA[(j + 3) % PENTA.length] + 24), baseShift);
        const stepPan = clamp(pan + (j % 2 ? 0.22 : -0.22), -0.9, 0.9);
        const [L, R] = mixer.gains(stepPan);
        const w = mixer.put(bus, start, L, R, 0.55);
        const len = Math.floor(0.32 * mixer.sr);
        for (let s = 0; s < len; s++) {
          const t = s / mixer.sr;
          const env = Math.exp(-t / 0.085) * Math.min(1, t / 0.003);
          w(s, (Math.sin(TAU * f * t) + 0.3 * Math.sin(TAU * f * 3.01 * t)) * env * amp);
        }
      }

      if (d.eventType === 'lead' || (d.intensity >= 0.78 && d.eventType !== 'multiplication')) {
        mixer.leadCue(bus, at, pan);
      }
    }

    /**
     * Shield absorb (resonant upward shimmer) vs Shield break (crystalline shatter + metallic drop).
     */
    _renderShieldChime(mixer, bus, at, pan, d) {
      const [L, R] = mixer.gains(pan);
      const isBreak = d.subType === 'break';
      const w = mixer.put(bus, at, L, R, isBreak ? 0.55 : 0.45);
      const baseF = semiToHz(isBreak ? 520 : 660, d.pitchSemitones);
      const len = Math.floor((isBreak ? 0.60 : 0.45) * mixer.sr);
      const amp = (isBreak ? 0.28 : 0.23) * (0.5 + 0.5 * d.intensity);
      let seed = (at * 1597334677 + 31) >>> 0;

      for (let s = 0; s < len; s++) {
        const t = s / mixer.sr;
        if (isBreak) {
          seed = (seed * 1664525 + 1013904223) >>> 0;
          const shatter = ((seed / 4294967296) * 2 - 1) * Math.exp(-t / 0.055) * 0.5;
          const fDrop = baseF * (0.45 + 0.55 * Math.exp(-t / 0.14));
          const ring = (Math.sin(TAU * fDrop * t) + 0.4 * Math.sin(TAU * fDrop * 2.41 * t)) * Math.exp(-t / 0.18);
          const thud = Math.sin(TAU * 75 * t) * Math.exp(-t / 0.08) * 0.55;
          w(s, (shatter + ring + thud) * amp);
        } else {
          const env = Math.exp(-t / 0.12) * Math.min(1, t / 0.004);
          const fGlide = baseF * (0.94 + 0.08 * Math.min(1, t / 0.04));
          const body = Math.sin(TAU * fGlide * t) + 0.45 * Math.sin(TAU * fGlide * 2.0 * t) + 0.2 * Math.sin(TAU * fGlide * 3.14 * t);
          w(s, body * env * amp);
        }
      }
    }

    _renderEliminationHit(mixer, bus, at, pan, d) {
      const [L, R] = mixer.gains(pan * 0.7);
      const w = mixer.put(bus, at, L, R, 0.5);
      const baseF = clamp(semiToHz(130, d.pitchSemitones), 55, 260);
      const len = Math.floor(0.65 * mixer.sr);
      const amp = 0.34 * (0.5 + 0.5 * d.intensity);
      let seed = (at * 2654435761) >>> 0;
      for (let s = 0; s < len; s++) {
        const t = s / mixer.sr;
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const nz = ((seed / 4294967296) * 2 - 1) * Math.exp(-t / 0.06) * 0.35;
        const f = baseF * (0.4 + 0.6 * Math.exp(-t / 0.12));
        const sub = Math.sin(TAU * f * t) * Math.exp(-t / 0.22);
        const dropChime = Math.sin(TAU * (baseF * 3.2 * Math.exp(-t / 0.25)) * t) * Math.exp(-t / 0.14) * 0.25;
        w(s, (sub + nz + dropChime) * amp);
      }
    }

    _renderPowerupSweep(mixer, bus, at, pan, d) {
      const notes = [0, 4, 7, 12];
      const baseF = semiToHz(440, d.pitchSemitones);
      const amp = 0.14 * (0.5 + 0.5 * d.intensity);
      notes.forEach((semi, j) => {
        const start = at + Math.floor(j * 0.05 * mixer.sr);
        const [L, R] = mixer.gains(clamp(pan + (j % 2 ? 0.2 : -0.2), -0.9, 0.9));
        const w = mixer.put(bus, start, L, R, 0.5);
        const f = semiToHz(baseF, semi);
        const len = Math.floor(0.32 * mixer.sr);
        for (let s = 0; s < len; s++) {
          const t = s / mixer.sr;
          const env = Math.exp(-t / 0.1) * Math.min(1, t / 0.005);
          w(s, (Math.sin(TAU * f * t) + 0.3 * Math.sin(TAU * f * 2 * t)) * env * amp);
        }
      });
    }

    /**
     * Gravity shift / inversion warp: frequency-gliding sub-swell + filtered noise whoosh + stereo shimmer.
     */
    _renderGravityShift(mixer, bus, at, pan, d) {
      const isInvert = d.subType === 'invert';
      const [L, R] = mixer.gains(pan * 0.65);
      const w = mixer.put(bus, at, L, R, 0.52);
      const len = Math.floor(0.68 * mixer.sr);
      const amp = 0.28 * (0.55 + 0.45 * d.intensity);
      const baseF = clamp(semiToHz(isInvert ? 260 : 190, d.pitchSemitones), 75, 480);
      let seed = (at * 1597334677 + 71) >>> 0;
      let lp = 0;
      let phase = 0;
      let shimmerPhase = 0;

      for (let s = 0; s < len; s++) {
        const t = s / mixer.sr;
        const p = t / 0.68;
        const env = Math.sin(Math.PI * Math.min(1, p)) * Math.exp(-t / 0.42);
        const glide = isInvert
          ? baseF * (1.85 - 1.25 * p) // downward gravity-flip warp
          : baseF * (0.65 + 0.95 * Math.sin(Math.PI * p * 0.85)); // spatial gravity shift swell

        phase += TAU * glide / mixer.sr;
        shimmerPhase += TAU * (glide * 1.5) / mixer.sr;

        seed = (seed * 1664525 + 1013904223) >>> 0;
        const nz = (seed / 4294967296) * 2 - 1;
        lp += (0.04 + 0.22 * Math.sin(Math.PI * p)) * (nz - lp);

        const warp = Math.sin(phase) * 0.62 + Math.sin(shimmerPhase) * 0.26;
        const whoosh = lp * 0.42;
        w(s, (warp + whoosh) * env * amp);
      }
    }

    /**
     * Dynamic tension-building music bed:
     * Evolves harmonic richness, pulse rate, and rhythmic drive toward tension/climax, then resolves at finish.
     */
    _renderDynamicMusicBed(mixer, bus, seconds, duck, directives, tensionAt, finishAt, gain = 1) {
      const n = bus.n;
      const prog = [[0, 3, 7], [-4, 0, 3], [3, 7, 10], [-2, 2, 5]];
      const startFade = Math.max(1, Math.floor(0.5 * mixer.sr));

      // Precompute tension spike times from high-drama cues
      const dramaTimes = directives
        .filter((d) =>
          d.cue === 'tension_riser' ||
          d.cue === 'barrier_break' ||
          d.cue === 'elimination' ||
          d.cue === 'powerup' ||
          d.cue === 'gravity'
        )
        .map((d) => d.time);

      for (let s = 0; s < n; s++) {
        const t = s / mixer.sr;
        const chordIdx = Math.floor(t / 2) % prog.length;
        const chord = t > finishAt ? [0, 7, 12] : prog[chordIdx];

        // Tension progression: 0 -> 1 approaching finishAt, plus local swells around drama events
        const baseProgression = t < tensionAt
          ? 0.45 + 0.35 * (t / Math.max(1, tensionAt))
          : (t < finishAt ? 0.80 + 0.20 * ((t - tensionAt) / Math.max(0.5, finishAt - tensionAt)) : 0.55);

        let localSwell = 0;
        for (let i = 0; i < dramaTimes.length; i++) {
          const dt = t - dramaTimes[i];
          if (dt >= -0.4 && dt <= 0.8) {
            localSwell = Math.max(localSwell, 0.18 * (1 - Math.abs(dt) / 0.8));
          }
        }
        const tension = clamp(baseProgression + localSwell, 0.35, 1.0);
        const afterFinish = t > finishAt ? Math.max(0.32, 1 - (t - finishAt) / 2.2) : 1.0;

        let pad = 0;
        for (let j = 0; j < 3; j++) {
          const f = noteHz(chord[j] - 12);
          pad += Math.sin(TAU * f * t)
            + 0.45 * Math.sin(TAU * f * 1.003 * t + j)
            + (0.14 + 0.18 * tension) * Math.sin(TAU * f * 2 * t);
        }

        // Rhythmic pulse accelerates from 120 BPM (0.5s) to 150 BPM (0.4s) during peak tension
        const beatPeriod = t >= tensionAt && t < finishAt ? 0.4 : 0.5;
        const beat = t % beatPeriod;
        const kickGate = (t > 0.8 && t < finishAt) ? 1 : 0;
        const kick = Math.sin(TAU * (48 + 42 * Math.exp(-beat / 0.03)) * beat) * Math.exp(-beat / 0.11) * kickGate;

        const hatT = (t + beatPeriod * 0.5) % beatPeriod;
        const hatGate = (t > tensionAt * 0.45 && t < finishAt) ? (0.35 + 0.35 * tension) : 0;
        const hat = (((s * 1103515245 + 12345) >>> 16) / 32768 - 1) * Math.exp(-hatT / 0.012) * hatGate;

        // Subtle tension arp during active build
        const arpStep = Math.floor(t / (beatPeriod * 0.5)) % 3;
        const arpT = t % (beatPeriod * 0.5);
        const arpFreq = noteHz(chord[arpStep] + 12);
        const arp = t < finishAt
          ? Math.sin(TAU * arpFreq * t) * Math.exp(-arpT / 0.09) * (0.012 * tension)
          : 0;

        const fadeIn = Math.min(1, s / startFade);
        const v = (pad * 0.017 * tension * afterFinish + kick * 0.105 * tension + hat * 0.024 + arp) * duck[s] * fadeIn * gain;
        bus.dryL[s] += v;
        bus.dryR[s] += v;
        bus.sendL[s] += (pad * 0.006 + arp * 0.4) * duck[s] * fadeIn * gain;
        bus.sendR[s] += (pad * 0.006 + arp * 0.4) * duck[s] * fadeIn * gain;
      }
    }

    /**
     * Restrained mastering pass:
     * Measures pre-master K-weighted LUFS, applies linked-stereo gain toward ~ -13 LUFS
     * (preserving panning and avoiding over-boosting sparse SFX-only renders), then enforces
     * a smooth soft-knee true-peak ceiling (<= 0.891 / -1 dBTP) with zero clipping.
     */
    _applyRestrainedMastering(outL, outR, sampleRate, options = {}) {
      const targetLufs = typeof options.targetLufs === 'number' ? options.targetLufs : -13.0;
      const ceiling = typeof options.ceiling === 'number' ? clamp(options.ceiling, 0.5, 0.95) : 0.891;
      const knee = ceiling * 0.84;

      const pre = AudioDirector.analyzeLoudness([outL, outR], sampleRate);
      let gainDb = 0;

      if (Number.isFinite(pre.integratedLufs) && pre.integratedLufs > -45) {
        const rawDeltaDb = targetLufs - pre.integratedLufs;
        const maxMakeupDb = pre.activeBlockRatio >= 0.25 ? 9.5 : 3.0;
        gainDb = clamp(rawDeltaDb, -12.0, maxMakeupDb);
      }

      const gain = Math.pow(10, gainDb / 20);
      const n = outL.length;
      for (let s = 0; s < n; s++) {
        let l = outL[s] * gain;
        let r = outR[s] * gain;
        const m = Math.max(Math.abs(l), Math.abs(r));
        if (m > knee) {
          // Linked stereo soft-knee limiting so L/R balance is preserved
          const excess = m - knee;
          const span = Math.max(1e-6, ceiling - knee);
          const compressed = knee + span * Math.tanh(excess / span);
          const scale = Math.min(1, compressed / m);
          l *= scale;
          r *= scale;
        }
        // Hard safety ceiling strictly < 1.0 (zero Int16 clipping)
        if (Math.abs(l) > 0.95) l = Math.sign(l) * 0.95;
        if (Math.abs(r) > 0.95) r = Math.sign(r) * 0.95;
        outL[s] = l;
        outR[s] = r;
      }

      const post = AudioDirector.analyzeLoudness([outL, outR], sampleRate);
      return {
        ...post,
        gainAppliedDb: Number(gainDb.toFixed(2)),
        targetLufs
      };
    }

    /**
     * ITU-R BS.1770-4 K-weighted integrated LUFS, peak, dynamic range, and stereo balance analyzer.
     * Accepts [Float32Array, Float32Array] or a 16-bit stereo WAV Buffer.
     */
    static analyzeLoudness(input, sampleRate = 48000) {
      let chL;
      let chR;
      let sr = sampleRate;

      if (Buffer.isBuffer(input)) {
        sr = input.readUInt32LE(24);
        const channels = input.readUInt16LE(22);
        const dataBytes = input.length - 44;
        const frames = Math.floor(dataBytes / (channels * 2));
        chL = new Float32Array(frames);
        chR = new Float32Array(frames);
        let o = 44;
        for (let i = 0; i < frames; i++) {
          const l = input.readInt16LE(o) / 32768;
          const r = channels > 1 ? input.readInt16LE(o + 2) / 32768 : l;
          chL[i] = l;
          chR[i] = r;
          o += channels * 2;
        }
      } else if (Array.isArray(input) && input.length >= 2) {
        chL = input[0];
        chR = input[1];
      } else {
        throw new Error('AudioDirector.analyzeLoudness expects [Float32Array, Float32Array] or WAV Buffer');
      }

      const n = chL.length;
      if (n === 0) {
        return {
          integratedLufs: -Infinity,
          peak: 0,
          peakDb: -Infinity,
          rmsDb: -Infinity,
          dynamicRangeDb: 0,
          stereoBalanceDb: 0,
          activeBlockRatio: 0
        };
      }

      // Stage 1: ITU-R BS.1770-4 high-shelf pre-filter (+4 dB @ ~1682 Hz)
      const f1 = 1681.974450955533;
      const g1 = 3.999843853973347;
      const q1 = 0.7071752369554196;
      const k1 = Math.tan((Math.PI * f1) / sr);
      const vh = Math.pow(10, g1 / 20);
      const vb = Math.pow(vh, 0.4996667741545416);
      const a0_1 = 1 + k1 / q1 + k1 * k1;
      const s1b0 = (vh + (vb * k1) / q1 + k1 * k1) / a0_1;
      const s1b1 = (2 * (k1 * k1 - vh)) / a0_1;
      const s1b2 = (vh - (vb * k1) / q1 + k1 * k1) / a0_1;
      const s1a1 = (2 * (k1 * k1 - 1)) / a0_1;
      const s1a2 = (1 - k1 / q1 + k1 * k1) / a0_1;

      // Stage 2: RLB high-pass filter (~38.14 Hz)
      const f2 = 38.13547087602444;
      const q2 = 0.5003270373238773;
      const k2 = Math.tan((Math.PI * f2) / sr);
      const a0_2 = 1 + k2 / q2 + k2 * k2;
      const s2b0 = 1 / a0_2;
      const s2b1 = -2 / a0_2;
      const s2b2 = 1 / a0_2;
      const s2a1 = (2 * (k2 * k2 - 1)) / a0_2;
      const s2a2 = (1 - k2 / q2 + k2 * k2) / a0_2;

      const kwL = new Float32Array(n);
      const kwR = new Float32Array(n);
      let l1x1 = 0, l1x2 = 0, l1y1 = 0, l1y2 = 0;
      let l2x1 = 0, l2x2 = 0, l2y1 = 0, l2y2 = 0;
      let r1x1 = 0, r1x2 = 0, r1y1 = 0, r1y2 = 0;
      let r2x1 = 0, r2x2 = 0, r2y1 = 0, r2y2 = 0;

      let peak = 0;
      let sumSqL = 0;
      let sumSqR = 0;

      for (let i = 0; i < n; i++) {
        const xl = chL[i];
        const xr = chR[i];
        const al = Math.abs(xl);
        const ar = Math.abs(xr);
        if (al > peak) peak = al;
        if (ar > peak) peak = ar;
        sumSqL += xl * xl;
        sumSqR += xr * xr;

        const y1L = s1b0 * xl + s1b1 * l1x1 + s1b2 * l1x2 - s1a1 * l1y1 - s1a2 * l1y2;
        l1x2 = l1x1; l1x1 = xl; l1y2 = l1y1; l1y1 = y1L;
        const y2L = s2b0 * y1L + s2b1 * l2x1 + s2b2 * l2x2 - s2a1 * l2y1 - s2a2 * l2y2;
        l2x2 = l2x1; l2x1 = y1L; l2y2 = l2y1; l2y1 = y2L;
        kwL[i] = y2L;

        const y1R = s1b0 * xr + s1b1 * r1x1 + s1b2 * r1x2 - s1a1 * r1y1 - s1a2 * r1y2;
        r1x2 = r1x1; r1x1 = xr; r1y2 = r1y1; r1y1 = y1R;
        const y2R = s2b0 * y1R + s2b1 * r2x1 + s2b2 * r2x2 - s2a1 * r2y1 - s2a2 * r2y2;
        r2x2 = r2x1; r2x1 = y1R; r2y2 = r2y1; r2y1 = y2R;
        kwR[i] = y2R;
      }

      // 400ms gated loudness blocks with 100ms step
      const win = Math.max(1, Math.floor(0.4 * sr));
      const step = Math.max(1, Math.floor(0.1 * sr));
      const blockEnergies = [];
      if (n <= win) {
        let e = 0;
        for (let i = 0; i < n; i++) e += kwL[i] * kwL[i] + kwR[i] * kwR[i];
        blockEnergies.push(e / n);
      } else {
        for (let start = 0; start + win <= n; start += step) {
          let e = 0;
          for (let i = start; i < start + win; i++) e += kwL[i] * kwL[i] + kwR[i] * kwR[i];
          blockEnergies.push(e / win);
        }
      }

      const absGateThresh = Math.pow(10, (-70 + 0.691) / 10);
      const absGated = blockEnergies.filter((e) => e >= absGateThresh);
      let integratedLufs = -Infinity;
      if (absGated.length > 0) {
        const absMean = absGated.reduce((a, b) => a + b, 0) / absGated.length;
        const absLufs = -0.691 + 10 * Math.log10(absMean);
        const relThresh = Math.pow(10, (absLufs - 10 + 0.691) / 10);
        const relGated = absGated.filter((e) => e >= relThresh);
        const finalMean = relGated.length > 0
          ? relGated.reduce((a, b) => a + b, 0) / relGated.length
          : absMean;
        integratedLufs = -0.691 + 10 * Math.log10(Math.max(1e-12, finalMean));
      }

      const rmsL = Math.sqrt(sumSqL / n);
      const rmsR = Math.sqrt(sumSqR / n);
      const rms = Math.sqrt((sumSqL + sumSqR) / (2 * n));
      const peakDb = peak > 0 ? 20 * Math.log10(peak) : -Infinity;
      const rmsDb = rms > 0 ? 20 * Math.log10(rms) : -Infinity;
      const dynamicRangeDb = Number.isFinite(peakDb) && Number.isFinite(rmsDb) ? Math.max(0, peakDb - rmsDb) : 0;
      const stereoBalanceDb = (rmsL > 1e-9 && rmsR > 1e-9) ? 20 * Math.log10(rmsL / rmsR) : 0;
      const activeBlockRatio = blockEnergies.length > 0 ? absGated.length / blockEnergies.length : 0;

      return {
        integratedLufs: Number.isFinite(integratedLufs) ? Number(integratedLufs.toFixed(2)) : -Infinity,
        peak: Number(peak.toFixed(4)),
        peakDb: Number.isFinite(peakDb) ? Number(peakDb.toFixed(2)) : -Infinity,
        rmsDb: Number.isFinite(rmsDb) ? Number(rmsDb.toFixed(2)) : -Infinity,
        dynamicRangeDb: Number(dynamicRangeDb.toFixed(2)),
        stereoBalanceDb: Number(stereoBalanceDb.toFixed(2)),
        activeBlockRatio: Number(activeBlockRatio.toFixed(3))
      };
    }
  }

  return { AudioDirector };
}));
