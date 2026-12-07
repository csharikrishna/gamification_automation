// AudioDirector: Converts SimulationEvent[] + optional NarrativePlan + optional EditorialTimeline
// into AudioDirective[] (with accurate speed-ramp timestamp remapping), and renders WAV audio
// by wrapping/delegating to PremiumAudio or AudioSynthesizer with event-synchronized ducking and risers.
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

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function laneToPan(lane) {
    if (lane === 'left') return -0.45;
    if (lane === 'right') return 0.45;
    return 0;
  }

  function semiToHz(baseHz, semitones) {
    return baseHz * Math.pow(2, (semitones || 0) / 12);
  }

  class AudioDirector {
    constructor(options = {}) {
      this.profile = options.profile || 'marble_lab_arcade';
      this.engine = options.engine || 'premium';
      this.sampleRate = options.sampleRate || (this.engine === 'synthesizer' ? 44100 : 48000);
      this.music = options.music;
    }

    /**
     * Build a deterministic, monotonic simTime -> videoTime mapper from an EditorialTimeline.
     */
    buildTimeMapper(editorialTimeline) {
      if (!editorialTimeline) {
        return {
          simTimeToVideoTime: (t) => Math.max(0, Number(t) || 0),
          playbackRateAt: () => 1.0
        };
      }

      if (typeof editorialTimeline.simTimeToVideoTime === 'function') {
        return {
          simTimeToVideoTime: (t) => Math.max(0, editorialTimeline.simTimeToVideoTime(t)),
          playbackRateAt: (t) => (typeof editorialTimeline.playbackRateAt === 'function' ? editorialTimeline.playbackRateAt(t) : 1.0)
        };
      }

      const rawSegments = Array.isArray(editorialTimeline.segments) ? editorialTimeline.segments : [];
      if (rawSegments.length === 0) {
        return {
          simTimeToVideoTime: (t) => Math.max(0, Number(t) || 0),
          playbackRateAt: () => 1.0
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

      return {
        simTimeToVideoTime: (simTime) => {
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
        },
        playbackRateAt: (simTime) => {
          const t = Number(simTime) || 0;
          for (let i = 0; i < segments.length; i++) {
            if (t >= segments[i].simStart && t <= segments[i].simEnd) {
              return segments[i].playbackRate;
            }
          }
          return 1.0;
        }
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

        const isAnchor = ev.id && anchorIds.has(ev.id);
        const dir = SoundProfiles.mapEventToDirective(ev, profileName, { time: videoTime });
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
          const beatTime = mapper.simTimeToVideoTime(beat.startTime || 0);
          if (beat.beatType === 'stop_scroll' && !hasCueNear('intro_hit', beatTime, 0.25)) {
            directives.push(SoundProfiles.mapEventToDirective(
              { type: 'intro', lane: 'center', intensity: beat.intensity ?? 0.95 },
              profileName,
              { time: beatTime }
            ));
          } else if (beat.beatType === 'tension' && !hasCueNear('tension_riser', beatTime, 0.5)) {
            directives.push(SoundProfiles.mapEventToDirective(
              { type: 'tension', lane: 'center', intensity: beat.intensity ?? 0.88 },
              profileName,
              { time: beatTime }
            ));
          } else if (beat.beatType === 'payoff_loop' && !hasCueNear('payoff', beatTime, 0.5)) {
            directives.push(SoundProfiles.mapEventToDirective(
              { type: 'finish', lane: 'center', intensity: beat.intensity ?? 1.0 },
              profileName,
              { time: beatTime }
            ));
          }
        }
      }

      directives.sort((a, b) => a.time - b.time);
      return directives;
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
        : this.direct(events, options.narrativePlan || null, options.editorialTimeline || null, { profile });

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
          count: Math.max(4, Math.round(d.intensity * 10))
        };
      });

      const targetPath = outPath || null;
      let buffer;
      if (targetPath) {
        fs.mkdirSync(path.dirname(targetPath), { recursive: true });
        synth.generateWav(mappedEvents, durationSec, targetPath);
        buffer = fs.readFileSync(targetPath);
      } else {
        // Synthesize without writing if no outPath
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
          const duckLen = d.cue === 'payoff' ? 1.6 : d.cue === 'tension_riser' ? 0.9 : d.cue === 'intro_hit' ? 0.6 : 0.5;
          mixer.duckAt(duck, d.time, depth, duckLen);
        }
      }

      // 2. Impact density bins for leveling busy passages
      const win = Math.floor(0.06 * mixer.sr);
      const bins = new Float32Array(Math.ceil(n / win) + 1);
      for (const d of directives) {
        if (d.cue === 'click') {
          const binIdx = Math.floor((d.time * mixer.sr) / win);
          if (binIdx >= 0 && binIdx < bins.length) bins[binIdx] += 1;
        }
      }

      let gateCount = { left: 0, right: 0, center: 0 };
      const payoffDir = directives.find((d) => d.cue === 'payoff');
      const tensionDir = directives.find((d) => d.cue === 'tension_riser');

      // 3. Render each directive onto PremiumAudio's dry/send buses
      directives.forEach((d, idx) => {
        const at = Math.floor(d.time * mixer.sr);
        if (at < 0 || at >= n) return;
        const pan = laneToPan(d.lane);

        if (d.cue === 'click') {
          const dens = bins[Math.floor(at / win)] || 1;
          const level = 1 / Math.sqrt(Math.max(1, dens / 3));
          mixer.impact(bus, at, {
            mat: 'peg',
            speed: 220 + d.intensity * 520,
            lane: d.lane
          }, idx, pan, level, duck);
        } else if (d.cue === 'barrier_break') {
          const k = gateCount[d.lane] = (gateCount[d.lane] || 0) + 1;
          mixer.gate(bus, at, { lane: d.lane, final: d.intensity >= 0.9 }, k, pan);
        } else if (d.cue === 'rise_tone') {
          mixer.sparkle(bus, at, Math.max(3, Math.round(d.intensity * 8)), pan, idx);
          if (d.intensity >= 0.72) mixer.leadCue(bus, at, pan);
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
        }
      });

      // 4. Music bed
      const useMusic = options.music !== undefined ? options.music : (this.music !== undefined ? this.music : profile.musicEnabled);
      if (useMusic !== false) {
        const tensionAt = tensionDir ? tensionDir.time : durationSec * 0.7;
        const finishAt = payoffDir ? payoffDir.time : Math.max(0.5, durationSec - 2.5);
        mixer.musicBed(bus, durationSec, duck, tensionAt, finishAt);
      }

      // 5. Room reverb + soft limiting + end fade
      const [wetL, wetR] = mixer.reverb(sendL, sendR);
      const outL = new Float32Array(n);
      const outR = new Float32Array(n);
      for (let s = 0; s < n; s++) {
        outL[s] = mixer.soft(dryL[s] + wetL[s] * 0.32);
        outR[s] = mixer.soft(dryR[s] + wetR[s] * 0.32);
      }

      const fade = Math.floor(0.2 * mixer.sr);
      for (let s = Math.max(0, n - fade); s < n; s++) {
        const g = (n - s) / fade;
        outL[s] *= g;
        outR[s] *= g;
      }

      const buffer = mixer.wav([outL, outR]);
      if (outPath) {
        fs.mkdirSync(path.dirname(outPath), { recursive: true });
        fs.writeFileSync(outPath, buffer);
      }

      return { outPath: outPath || null, buffer, directives, sampleRate: mixer.sr, durationSec };
    }

    _renderShieldChime(mixer, bus, at, pan, d) {
      const [L, R] = mixer.gains(pan);
      const w = mixer.put(bus, at, L, R, 0.45);
      const baseF = semiToHz(660, d.pitchSemitones);
      const len = Math.floor(0.45 * mixer.sr);
      const amp = 0.24 * (0.5 + 0.5 * d.intensity);
      for (let s = 0; s < len; s++) {
        const t = s / mixer.sr;
        const env = Math.exp(-t / 0.12) * Math.min(1, t / 0.004);
        const body = Math.sin(TAU * baseF * t) + 0.45 * Math.sin(TAU * baseF * 2.0 * t) + 0.2 * Math.sin(TAU * baseF * 3.14 * t);
        w(s, body * env * amp);
      }
    }

    _renderEliminationHit(mixer, bus, at, pan, d) {
      const [L, R] = mixer.gains(pan * 0.7);
      const w = mixer.put(bus, at, L, R, 0.5);
      const baseF = semiToHz(130, d.pitchSemitones);
      const len = Math.floor(0.65 * mixer.sr);
      const amp = 0.36 * (0.5 + 0.5 * d.intensity);
      let seed = (at * 2654435761) >>> 0;
      for (let s = 0; s < len; s++) {
        const t = s / mixer.sr;
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const nz = ((seed / 4294967296) * 2 - 1) * Math.exp(-t / 0.06) * 0.35;
        const f = baseF * (0.4 + 0.6 * Math.exp(-t / 0.12));
        const sub = Math.sin(TAU * f * t) * Math.exp(-t / 0.22);
        w(s, (sub + nz) * amp);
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
  }

  return { AudioDirector };
}));
