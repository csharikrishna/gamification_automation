// Editorial Engine
// Converts ConceptSpec + SimulationEvent[] + NarrativePlan into an EditorialTimeline
// with hook selection, dead-zone speed-ups, climax slow-mo, dynamic cover frame selection,
// camera markers, audio cues, caption overlays, and loop transition.

(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.EditorialEngine = api.EditorialEngine;
  }
})(typeof self !== 'undefined' ? self : this, function (root) {
  const CANVAS_WIDTH = 1080;
  const CANVAS_HEIGHT = 1920;
  const CANVAS_CENTER_X = CANVAS_WIDTH / 2;
  const CANVAS_CENTER_Y = CANVAS_HEIGHT / 2;
  const DEFAULT_SEED = 1337;
  const CLIMAX_FALLBACK_RATIO = 0.82;
  const CAMERA_MARKER_MIN_GAP_SEC = 0.35;
  const COVER_DENSITY_WINDOW_SEC = 0.4;
  const TIME_EPSILON = 1e-5;

  const DURATION_PROFILES = {
    QUICK: { defaultTargetSeconds: 15, minSeconds: 8, maxSeconds: 22 },
    STANDARD: { defaultTargetSeconds: 28, minSeconds: 18, maxSeconds: 42 },
    EXTENDED: { defaultTargetSeconds: 48, minSeconds: 35, maxSeconds: 75 }
  };

  const EVENT_TO_AUDIO_CUE = {
    intro: 'intro_hit',
    bounce: 'click',
    barrier_hit: 'click',
    tile_impact: 'click',
    tile_boost: 'powerup',
    course_stage: 'powerup',
    tile_break: 'barrier_break',
    gate: 'barrier_break',
    barrier_break: 'barrier_break',
    multiplication: 'powerup',
    shield_block: 'shield',
    elimination: 'elimination',
    tension: 'tension_riser',
    lead: 'rise_tone',
    comeback_trigger: 'rise_tone',
    gravity_shift: 'rise_tone',
    near_miss: 'rise_tone',
    tally: 'click',
    finish: 'payoff'
  };

  const COVER_EVENT_WEIGHTS = {
    finish: 1.35,
    comeback_trigger: 1.3,
    barrier_break: 1.25,
    tile_break: 1.2,
    tile_boost: 0.8,
    elimination: 1.2,
    multiplication: 1.15,
    gate: 1.1,
    shield_block: 1.0,
    lead: 0.95,
    tension: 0.85,
    near_miss: 0.8,
    gravity_shift: 0.75,
    barrier_hit: 0.65,
    intro: 0.4,
    tally: 0.25,
    bounce: 0.15
  };

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function roundTime(t) {
    return Math.round(t * 1e6) / 1e6;
  }

  function resolveTimelineExporter() {
    if (typeof TimelineExporter !== 'undefined') return TimelineExporter;
    if (root && root.TimelineExporter) return root.TimelineExporter;
    if (typeof require === 'function') {
      try { return require('./timeline-exporter').TimelineExporter; } catch (e) {}
    }
    throw new Error('EditorialEngine requires TimelineExporter');
  }

  function computeVideoTimeFromSegments(segments, simTime) {
    return resolveTimelineExporter().simTimeToVideoTime({ segments }, simTime);
  }

  // Trace-backed pacing, not a pixel-detector workaround. Only compress a
  // stable-score, mostly stalled stretch, protecting real action and the result.
  function gatePacingZones(trace, events) {
    if (!Array.isArray(trace) || trace.length < 2) return [];
    const scoreKey=s=>Array.isArray(s.teams)&&s.teams.length>0&&
      s.teams.every(t=>typeof t.id==='string'&&Number.isFinite(t.score))?
      JSON.stringify(s.teams.map(t=>[t.id,t.score])):null;
    const congested=s=>!s.finished && Number.isFinite(s.time) && Number.isFinite(s.active) &&
      s.active>0 && Number.isFinite(s.stalled) && s.stalled>=s.active*.5 && s.stalled<=s.active;
    const spans=[];
    for(let i=1;i<trace.length;i++){
      const a=trace[i-1],b=trace[i];
      if(!a||!b||!congested(a)||!congested(b)||a.time<2||b.time<=a.time||
        b.time-a.time>.75||scoreKey(a)===null||scoreKey(a)!==scoreKey(b)) continue;
      const last=spans.at(-1);
      if(last&&Math.abs(last.end-a.time)<1e-6)last.end=b.time;
      else spans.push({start:a.time,end:b.time});
    }
    // Narrative labels are not physical progress. Keep actual crossings,
    // near misses, destruction and power changes at readable speed; ordinary
    // contact noise and tension notifications must not fragment every stall.
    const protectedTypes=new Set(['gate','near_miss','finish','tile_boost','tile_break','barrier_break',
      'multiplication','shield_block','elimination','gravity_shift','comeback_trigger','course_stage','lead']);
    const protectedEvents=events.filter(e=>Number.isFinite(e.time)&&
      (protectedTypes.has(e.type)||(e.type==='tile_impact'&&(e.intensity||0)>=.85)))
      .map(e=>e.time).sort((a,b)=>a-b);
    const finish=events.find(e=>e.type==='finish'&&Number.isFinite(e.time));
    const result=[];
    function add(start,end){
      if(end-start>=.4)result.push({startTime:roundTime(start),endTime:roundTime(end),recommendedSpeed:1.7,reason:'TRACE_CONFIRMED_CONGESTION'});
    }
    for(const span of spans){
      let cursor=span.start;
      const end=Math.min(span.end,finish?finish.time-1.25:span.end);
      for(const time of protectedEvents){
        if(time+.3<=cursor)continue;
        if(time-.2>=end)break;
        add(cursor,Math.min(end,time-.2));cursor=Math.max(cursor,time+.3);
      }
      add(cursor,end);
    }
    return result;
  }

  class EditorialEngine {
    constructor(options = {}) {
      this.options = Object.assign({
        deadZoneSpeed: 1.75,
        climaxSlowMoRate: 0.7,
        climaxWindowBeforeSec: 1.25,
        climaxWindowAfterSec: 0.65,
        loopFadeSeconds: 0.35,
        enableLoopTransition: true,
        minClickGapSec: 0.035,
        fitTargetDuration: false
      }, options);
    }

    buildTimeline(conceptSpec = {}, events = [], narrativePlan = {}, overrides = {}) {
      const opts = Object.assign({}, this.options, overrides);
      const sortedEvents = (Array.isArray(events) ? events : [])
        .filter(e => e && Number.isFinite(e.time))
        .slice()
        .sort((a, b) => a.time - b.time);

      const profileKey = String(
        opts.durationProfile ||
        (conceptSpec.rules && conceptSpec.rules.durationProfile) ||
        'STANDARD'
      ).toUpperCase();
      const profile = DURATION_PROFILES[profileKey] || DURATION_PROFILES.STANDARD;

      const maxEventTime = sortedEvents.length > 0 ? sortedEvents[sortedEvents.length - 1].time : 0;
      const rawTotalSim =
        (Number.isFinite(opts.totalSimSeconds) && opts.totalSimSeconds > 0 ? opts.totalSimSeconds : null) ||
        (Number.isFinite(narrativePlan.durationSeconds) && narrativePlan.durationSeconds > 0 ? narrativePlan.durationSeconds : null) ||
        (conceptSpec.rules && Number.isFinite(conceptSpec.rules.targetDurationSeconds) && conceptSpec.rules.targetDurationSeconds > 0
          ? conceptSpec.rules.targetDurationSeconds
          : null) ||
        (maxEventTime > 0 ? maxEventTime + 1.0 : profile.defaultTargetSeconds);

      const totalSimSeconds = Math.max(1.0, roundTime(rawTotalSim));

      const requestedTargetOutput =
        (Number.isFinite(opts.targetOutputSeconds) && opts.targetOutputSeconds > 0 ? opts.targetOutputSeconds : null) ||
        (conceptSpec.rules && Number.isFinite(conceptSpec.rules.targetDurationSeconds) && conceptSpec.rules.targetDurationSeconds > 0
          ? conceptSpec.rules.targetDurationSeconds
          : null) ||
        profile.defaultTargetSeconds;

      const beats = Array.isArray(narrativePlan.beats) ? narrativePlan.beats : [];
      const congestionZones = conceptSpec.mode==='impossible_gate' ? gatePacingZones(opts.competitionTrace, sortedEvents) : [];
      const deadZones = [...(Array.isArray(narrativePlan.deadZones) ? narrativePlan.deadZones : []), ...congestionZones];

      const climaxWindow = this._findClimaxWindow(sortedEvents, beats, totalSimSeconds, opts);
      const storyPacing = conceptSpec.rules?.arenaRevision === 4 && opts.storyPacing !== false;
      const protectedWindows = storyPacing ? this._storyWindows(sortedEvents, totalSimSeconds, conceptSpec.mode, opts.competitionTrace, conceptSpec.rules?.courseLayout) : [];
      let segments = this._buildSegments(totalSimSeconds, beats, deadZones, climaxWindow, opts, protectedWindows);

      if (opts.fitTargetDuration && requestedTargetOutput > 0) {
        segments = this._scaleSegmentsToTarget(segments, requestedTargetOutput, protectedWindows);
      }

      const actualOutputSeconds = roundTime(computeVideoTimeFromSegments(segments, totalSimSeconds));
      // The opening is the actual live competition, never a future winner frame.
      const finishForCover = sortedEvents.find(e => e.type === 'finish');
      const coverFrameSeconds = storyPacing
        ? roundTime(Math.min(.45, totalSimSeconds * .5, Math.max(0, (finishForCover?.time ?? totalSimSeconds) * .5)))
        : this._selectCoverFrameSeconds(sortedEvents, beats, totalSimSeconds);
      const coverFrameVideoSeconds = roundTime(computeVideoTimeFromSegments(segments, coverFrameSeconds));

      const cameraMarkers = this._buildCameraMarkers(sortedEvents, beats, segments, conceptSpec.rules?.arenaRevision===4 && opts.storyCamera!==false, protectedWindows);
      const audioCues = this._buildAudioCues(sortedEvents, segments, opts);
      const finishEvent = sortedEvents.find(e => e.type === 'finish');
      const finishVideoTime = finishEvent ? computeVideoTimeFromSegments(segments, finishEvent.time) : null;
      const captionOverlays = this._buildCaptionOverlays(conceptSpec, beats, segments, actualOutputSeconds, opts, sortedEvents);

      const loopEnabled = opts.enableLoopTransition !== false && finishVideoTime !== null && actualOutputSeconds - finishVideoTime >= 0.85;
      const loopFadeSeconds = loopEnabled
        ? roundTime(clamp(opts.loopFadeSeconds || 0.35, 0.1, Math.min(1.5, actualOutputSeconds * 0.15)))
        : 0;
      const loopStartVideoTime = loopEnabled
        ? roundTime(Math.max(0, actualOutputSeconds - loopFadeSeconds))
        : actualOutputSeconds;

      return {
        conceptId: conceptSpec.id || narrativePlan.conceptId || 'marble_lab_concept',
        seed: Number.isFinite(conceptSpec.seed) ? conceptSpec.seed : (Number.isFinite(opts.seed) ? opts.seed : DEFAULT_SEED),
        durationProfile: profileKey,
        totalSimSeconds,
        targetOutputSeconds: actualOutputSeconds,
        coverFrameSeconds,
        coverFrameVideoSeconds,
        ...(storyPacing ? { coverPolicy: 'live_opening_no_spoiler', storyMix: true } : {}),
        segments,
        ...(protectedWindows.length ? { protectedWindows } : {}),
        ...(congestionZones.length ? { congestionZones } : {}),
        cameraMarkers,
        audioCues,
        captionOverlays,
        finishVideoTime,
        loopTransition: {
          enabled: loopEnabled,
          type: loopEnabled ? 'fade' : 'none',
          fadeSeconds: loopFadeSeconds,
          startVideoTime: loopStartVideoTime,
          endVideoTime: actualOutputSeconds
        }
      };
    }

    _findClimaxWindow(events, beats, totalSimSeconds, opts) {
      const finishEv = events.find(e => e.type === 'finish');
      const payoffBeat = beats.find(b => b.beatType === 'payoff_loop');
      const tensionBeat = beats.find(b => b.beatType === 'tension');

      let anchor = null;
      if (finishEv) {
        anchor = finishEv.time;
      } else if (payoffBeat && Number.isFinite(payoffBeat.startTime)) {
        anchor = payoffBeat.startTime;
      } else if (tensionBeat && Number.isFinite(tensionBeat.endTime)) {
        anchor = tensionBeat.endTime;
      } else if (events.length > 0) {
        // Fallback: peak intensity event in second half of simulation
        let best = null;
        let bestScore = -1;
        for (const ev of events) {
          if (ev.time < totalSimSeconds * 0.45) continue;
          const score = (ev.intensity || 0.5) * (COVER_EVENT_WEIGHTS[ev.type] || 0.5);
          if (score > bestScore) {
            bestScore = score;
            best = ev;
          }
        }
        if (best) anchor = best.time;
      }

      if (anchor === null) {
        anchor = totalSimSeconds * CLIMAX_FALLBACK_RATIO;
      }

      const start = clamp(anchor - opts.climaxWindowBeforeSec, Math.min(2.0, totalSimSeconds * 0.4), totalSimSeconds);
      const end = clamp(anchor + opts.climaxWindowAfterSec, start, totalSimSeconds);
      if (end - start < 0.2) return null;

      return { start: roundTime(start), end: roundTime(end) };
    }

    _storyWindows(events, totalSimSeconds, mode, trace, course) {
      const weights = { comeback_trigger: 5, barrier_break: 4, tile_break: 3, gravity_shift: 3, course_stage: 2, shield_block: 2, multiplication: 2, elimination: 2, near_miss: 2, tile_boost: 2, gate: 3 };
      const finish = events.find(e => e.type === 'finish');
      const end = clamp(finish?.time ?? totalSimSeconds, 0, totalSimSeconds);
      const candidates = events.filter(e => weights[e.type] && e.time >= 0 && e.time < end &&
        (e.type !== 'gate' || (typeof e.data?.gateId === 'string' &&
          (e.data.gateId.startsWith('narrow_gate_') && Number.isFinite(e.data.newWidth) ||
            mode==='impossible_gate'&&e.data.gateId==='finish_gate'))));
      const first = candidates[0];
      // Rank actual turning points by mode, timing, local score change and
      // rarity. Do not use the final winner to construct a synthetic event.
      const preferred = { giant_vs_swarm:['barrier_break'], comeback_machine:['comeback_trigger'],
        gravity_vs_chaos:['gravity_shift'], last_marble_standing:['elimination'],
        one_life_challenge:['elimination'], split_vs_shield:['shield_block','multiplication'],
        multiplication_vs_speed:['multiplication','tile_boost'], impossible_gate:['gate','near_miss'] };
      const promises = course ? ['course_stage','multiplication','tile_boost'] : preferred[mode] || [];
      const rows = Array.isArray(trace) ? trace.filter(r=>Number.isFinite(r?.time)&&r.teams?.length===2&&r.teams.every(t=>Number.isFinite(t.score))) : [];
      const counts = new Map();
      for(const e of candidates)counts.set(e.type,(counts.get(e.type)||0)+1);
      const gap = r => (r.teams[0].score-r.teams[1].score)/Math.max(1,r.teams[0].score,r.teams[1].score);
      const impact = e => {
        const a=rows.findLast(r=>r.time<=e.time-.35), b=rows.find(r=>r.time>=e.time+.55&&!r.finished);
        const change=a&&b?Math.min(1,Math.abs(gap(b)-gap(a))):0;
        const rare=1/Math.sqrt(counts.get(e.type)||1);
        return weights[e.type]+(promises.includes(e.type)?2:0)+2.2*e.time/Math.max(1,end)+
          2.5*change+rare+Math.max(0,Math.min(1,e.intensity||0))*.4;
      };
      const ranked = candidates.filter(e => e.time >= 1.5 && e.time < end - .7)
        .map(event=>({event,score:impact(event)})).sort((a,b)=>b.score-a.score||b.event.time-a.event.time);
      const highlight = ranked[0]?.event;
      const windows = end > 0 ? [{start: 0, end: Math.min(end, 1.35), rate: 1, reason: 'opening'}] : [];
      const add = (event, before, after, rate, reason) => {
        if (!event) return;
        const start = roundTime(Math.max(0, event.time - before));
        const stop = roundTime(Math.min(end, event.time + after));
        if (stop > start) windows.push({start, end: stop, rate, reason, sourceEventId: event.id ?? null});
      };
      add(first, .3, .45, 1, 'first_mechanical_payoff');
      if(highlight){
        const dramatic=['barrier_break','comeback_trigger','elimination'].includes(highlight.type);
        const rate=dramatic?.78:highlight.type==='gate'?.92:.85;
        // A high-frequency crossing is readable at near-real speed, whereas
        // an actual destruction/unlock can benefit from a slightly longer look.
        add(highlight,dramatic?.32:.22,dramatic?.48:.30,rate,'mechanical_highlight');
      }
      if (finish) windows.push({start: roundTime(Math.max(0,end-.5)), end: totalSimSeconds, rate: 1, reason: 'result'});
      return windows;
    }

    _buildSegments(totalSimSeconds, beats, deadZones, climaxWindow, opts, protectedWindows = []) {
      const points = new Set([0, totalSimSeconds]);

      for (const b of beats) {
        if (Number.isFinite(b.startTime)) points.add(roundTime(clamp(b.startTime, 0, totalSimSeconds)));
        if (Number.isFinite(b.endTime)) points.add(roundTime(clamp(b.endTime, 0, totalSimSeconds)));
      }
      for (const dz of deadZones) {
        if (Number.isFinite(dz.startTime)) points.add(roundTime(clamp(dz.startTime, 0, totalSimSeconds)));
        if (Number.isFinite(dz.endTime)) points.add(roundTime(clamp(dz.endTime, 0, totalSimSeconds)));
      }
      if (climaxWindow) {
        points.add(climaxWindow.start);
        points.add(climaxWindow.end);
      }

      for (const w of protectedWindows) {
        points.add(roundTime(w.start));
        points.add(roundTime(w.end));
      }
      const sortedPoints = Array.from(points).sort((a, b) => a - b);
      const deduped = [];
      for (const p of sortedPoints) {
        if (deduped.length === 0 || p - deduped[deduped.length - 1] > 1e-4) {
          deduped.push(p);
        }
      }
      if (deduped[deduped.length - 1] < totalSimSeconds) {
        deduped[deduped.length - 1] = totalSimSeconds;
      }

      const rawSegments = [];
      for (let i = 0; i < deduped.length - 1; i++) {
        const simStart = deduped[i];
        const simEnd = deduped[i + 1];
        if (simEnd - simStart <= TIME_EPSILON) continue;

        const mid = (simStart + simEnd) / 2;
        const beat = beats.find(b => mid >= b.startTime - TIME_EPSILON && mid <= b.endTime + TIME_EPSILON);
        const dz = deadZones.find(d => mid >= d.startTime - TIME_EPSILON && mid <= d.endTime + TIME_EPSILON);
        const inClimax = climaxWindow && mid >= climaxWindow.start - TIME_EPSILON && mid <= climaxWindow.end + TIME_EPSILON;

        let beatType = beat ? beat.beatType : this._inferBeatType(mid, totalSimSeconds);
        let playbackRate = 1.0;

        if (beatType === 'stop_scroll') {
          playbackRate = 1.0;
        } else if (inClimax) {
          playbackRate = clamp(opts.climaxSlowMoRate, 0.35, 0.95);
          if (!beat) beatType = 'tension';
        } else if (dz) {
          const rec = Number.isFinite(dz.recommendedSpeed) ? dz.recommendedSpeed : opts.deadZoneSpeed;
          playbackRate = clamp(rec, 1.15, 3.5);
        }

        for (const w of protectedWindows) {
          if (mid >= w.start && mid < w.end) playbackRate = Math.min(playbackRate, w.rate);
        }

        rawSegments.push({
          simStart: roundTime(simStart),
          simEnd: roundTime(simEnd),
          playbackRate: roundTime(playbackRate),
          beatType
        });
      }

      // Merge adjacent segments with identical beatType and playbackRate
      const merged = [];
      for (const seg of rawSegments) {
        const prev = merged[merged.length - 1];
        if (
          prev &&
          prev.beatType === seg.beatType &&
          Math.abs(prev.playbackRate - seg.playbackRate) < 1e-4
        ) {
          prev.simEnd = seg.simEnd;
        } else {
          merged.push(seg);
        }
      }

      // Guarantee exact boundary continuity
      if (merged.length === 0) {
        return [{ simStart: 0, simEnd: totalSimSeconds, playbackRate: 1.0, beatType: 'establish_challenge' }];
      }
      merged[0].simStart = 0;
      for (let i = 1; i < merged.length; i++) {
        merged[i].simStart = merged[i - 1].simEnd;
      }
      merged[merged.length - 1].simEnd = totalSimSeconds;

      return merged;
    }

    _scaleSegmentsToTarget(segments, targetOutputSeconds, protectedWindows = []) {
      if (protectedWindows.length) {
        // Split at window edges even if the segment builder merged identical
        // adjacent rates. Fit only the unprotected portion of the timeline.
        const split = segments.flatMap(s => {
          const cuts = [...new Set([s.simStart, s.simEnd, ...protectedWindows.flatMap(w => [w.start,w.end])
            .filter(t => t > s.simStart && t < s.simEnd)])].sort((a,b) => a-b);
          return cuts.slice(1).map((end,i) => ({ ...s, simStart: cuts[i], simEnd: end }));
        });
        const fixed = s => protectedWindows.some(w => s.simStart < w.end - TIME_EPSILON && s.simEnd > w.start + TIME_EPSILON);
        const duration = s => (s.simEnd-s.simStart)/s.playbackRate;
        const fixedTime = split.filter(fixed).reduce((n,s) => n+duration(s),0);
        const flexibleTime = split.filter(s=>!fixed(s)).reduce((n,s)=>n+duration(s),0);
        if (targetOutputSeconds <= fixedTime || flexibleTime <= 0) return segments;
        const factor = clamp(flexibleTime / (targetOutputSeconds-fixedTime), .5, 2.2);
        return split.map(s => fixed(s) ? s : { ...s, playbackRate: roundTime(clamp(s.playbackRate*factor,.35,4)) });
      }
      const currentTotal = segments.reduce((acc, s) => acc + (s.simEnd - s.simStart) / s.playbackRate, 0);
      if (currentTotal <= 0) return segments;
      const factor = clamp(currentTotal / targetOutputSeconds, 0.5, 2.2);
      return segments.map(s => ({
        ...s,
        playbackRate: roundTime(clamp(s.playbackRate * factor, 0.35, 4.0))
      }));
    }

    _inferBeatType(mid, totalSimSeconds) {
      const ratio = totalSimSeconds > 0 ? mid / totalSimSeconds : 0;
      if (ratio < 0.1) return 'stop_scroll';
      if (ratio < 0.25) return 'establish_challenge';
      if (ratio < 0.45) return 'first_payoff';
      if (ratio < 0.7) return 'escalation';
      if (ratio < 0.88) return 'tension';
      return 'payoff_loop';
    }

    _selectCoverFrameSeconds(events, beats, totalSimSeconds) {
      if (events.length === 0) {
        const fallbackBeat = beats.find(b => b.beatType === 'first_payoff' || b.beatType === 'escalation');
        if (fallbackBeat) {
          return roundTime(clamp((fallbackBeat.startTime + fallbackBeat.endTime) / 2, 0, totalSimSeconds));
        }
        return roundTime(clamp(totalSimSeconds * 0.35, 0, totalSimSeconds));
      }

      let bestTime = clamp(totalSimSeconds * 0.35, 0, totalSimSeconds);
      let bestScore = -1;

      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        // Avoid t=0 empty frame and very final fade-out frames
        if (ev.time < Math.min(0.25, totalSimSeconds * 0.05)) continue;
        if (ev.time > totalSimSeconds * 0.94 && ev.type !== 'finish') continue;

        const baseWeight = COVER_EVENT_WEIGHTS[ev.type] || 0.35;
        const intensity = Number.isFinite(ev.intensity) ? clamp(ev.intensity, 0.05, 1.0) : 0.5;

        // Local activity density within +/- COVER_DENSITY_WINDOW_SEC
        let densityBonus = 0;
        for (let j = Math.max(0, i - 6); j < Math.min(events.length, i + 6); j++) {
          if (i !== j && Math.abs(events[j].time - ev.time) <= COVER_DENSITY_WINDOW_SEC) {
            densityBonus += 0.08;
          }
        }

        const score = baseWeight * (0.5 + intensity) + Math.min(0.5, densityBonus);
        if (score > bestScore) {
          bestScore = score;
          bestTime = ev.time;
        }
      }

      return roundTime(clamp(bestTime, 0, totalSimSeconds));
    }

    _buildCameraMarkers(events, beats, segments, storyCamera=false, protectedWindows=[]) {
      const markers = [];
      let lastMarkerVideoTime = -1;
      const priorities={finish:100,comeback_trigger:90,barrier_break:80,tile_break:70,gravity_shift:65,
        elimination:60,course_stage:55,near_miss:50,shield_block:45,multiplication:40,lead:35,gate:15};
      const finish=events.find(e=>e.type==='finish');
      const highlightIds=new Set(protectedWindows.filter(w=>w.reason==='mechanical_highlight'&&w.sourceEventId!=null).map(w=>w.sourceEventId));
      // The result and actual high-value activations win over nearby routine
      // gates. Preserve chronological output and original playback mapping.
      for (const ev of events) {
        const isMajor =
          ev.type === 'finish' ||
          ev.type === 'barrier_break' || ev.type === 'tile_break' ||
          ev.type === 'comeback_trigger' ||
          ev.type === 'elimination' ||
          ev.type === 'gate' ||
          (ev.type === 'gravity_shift' && (ev.intensity || 0) >= 0.5) ||
          (ev.type === 'multiplication' && (ev.intensity || 0) >= 0.6) ||
          (ev.type === 'lead' && (ev.intensity || 0) >= 0.5);

        const storyHighlight=storyCamera&&highlightIds.has(ev.id);
        if (!isMajor && !storyHighlight && !(storyCamera&&['course_stage','near_miss','shield_block'].includes(ev.type))) continue;
        if(storyCamera&&finish&&ev!==finish&&ev.time>=finish.time)continue;

        const videoTime = roundTime(computeVideoTimeFromSegments(segments, ev.time));
        if (!storyCamera && videoTime - lastMarkerVideoTime < CAMERA_MARKER_MIN_GAP_SEC) continue;
        if(storyCamera&&ev.type!=='finish'&&videoTime<.65)continue;

        const intensity = clamp(ev.intensity || 0.7, 0.1, 1.0);
        const x = Number.isFinite(ev.x) ? ev.x : CANVAS_CENTER_X;
        const y = Number.isFinite(ev.y) ? ev.y : CANVAS_CENTER_Y;
        const duration = roundTime(clamp(0.7 + intensity * 0.45, 0.7, 1.15));

        markers.push({
          time: videoTime,
          simTime: roundTime(ev.time),
          duration,
          x: Math.round(x),
          y: Math.round(y),
          panX: Math.round(clamp((x - CANVAS_CENTER_X) * 0.14, -75, 75)),
          panY: Math.round(clamp((y - CANVAS_CENTER_Y) * 0.08, -90, 90)),
          zoom: roundTime(clamp(1.05 + intensity * 0.17, 1.0, 1.25)),
          shake: ev.type === 'finish' || ev.type === 'barrier_break' || ev.type === 'elimination'
            ? roundTime(clamp(0.35 + intensity * 0.5, 0, 1.0))
            : roundTime(clamp(intensity * 0.25, 0, 1.0)),
          focusTeam: ev.teamId || null,
          reason: `${ev.type}_impact`,
          ...(storyCamera?{priority:storyHighlight?95:(priorities[ev.type]||10),sourceEventId:ev.id??null,
            ...(storyHighlight?{storyHighlight:true}: {})}: {})
        });

        lastMarkerVideoTime = videoTime;
      }

      if(storyCamera){
        const selected=[];
        for(const m of markers.slice().sort((a,b)=>b.priority-a.priority||a.time-b.time)){
          if(selected.some(other=>Math.abs(other.time-m.time)<.65))continue;
          // A routine contact does not get the same visual emphasis as a
          // genuine turning point. Keep the existing visibility-safe framing.
          if(m.priority<50){m.shake=0;m.zoom=Math.min(m.zoom,1.10);m.duration=Math.min(m.duration,.7);}
          else m.shake=Math.min(m.shake,.35);
          selected.push(m);
        }
        markers.splice(0,markers.length,...selected.sort((a,b)=>a.time-b.time));
      }

      // Ensure at least an opening establishing camera marker if none generated
      if (markers.length === 0) {
        const firstBeat = beats[0];
        markers.push({
          time: 0,
          simTime: 0,
          duration: 1.0,
          x: CANVAS_CENTER_X,
          y: CANVAS_CENTER_Y,
          panX: 0,
          panY: 0,
          zoom: 1.04,
          shake: 0,
          focusTeam: null,
          reason: firstBeat ? firstBeat.beatType : 'establish_frame'
        });
      }

      return markers;
    }

    _buildAudioCues(events, segments, opts) {
      const cues = [];
      let lastClickVideoTime = -1;

      for (const ev of events) {
        const cue = EVENT_TO_AUDIO_CUE[ev.type] || 'click';
        const videoTime = roundTime(computeVideoTimeFromSegments(segments, ev.time));

        if (cue === 'click') {
          if (videoTime - lastClickVideoTime < opts.minClickGapSec) continue;
          lastClickVideoTime = videoTime;
        }

        const intensity = clamp(Number.isFinite(ev.intensity) ? ev.intensity : 0.6, 0.05, 1.0);
        const isHighPriority = cue === 'barrier_break' || cue === 'elimination' || cue === 'payoff';

        cues.push({
          time: videoTime,
          cue,
          lane: ev.lane === 'left' || ev.lane === 'right' ? ev.lane : 'center',
          intensity: roundTime(intensity),
          pitchSemitones: ev.type === 'gate' || ev.type === 'barrier_break' ? Math.round((intensity - 0.5) * 6) : 0,
          duckMusicDb: cue === 'payoff' ? -8 : (isHighPriority ? -6 : 0)
        });
      }

      return cues;
    }

    _buildCaptionOverlays(conceptSpec, beats, segments, outputDurationSeconds, opts, events = []) {
      const overlays = [];
      const hook = conceptSpec.openingHook || {};
      const finish = events.find(e => e.type === 'finish');
      const eventMap = new Map(events.map(e => [e.id, e]));
      const toVideo = time => computeVideoTimeFromSegments(segments, Math.max(0, time));
      const finishTime = finish ? toVideo(finish.time) : null;
      if (hook.headline) overlays.push({ startTime: 0, endTime: Math.min(1.35, outputDurationSeconds),
        text: hook.headline, position: 'top', kind: 'hook', priority: 2 });

      for (const b of beats) {
        // Opening/establishment is already presented by the HUD. Predictions
        // and eventual results are not event captions.
        if (!b.headline || ['stop_scroll', 'establish_challenge', 'payoff_loop'].includes(b.beatType)) continue;
        const anchor = eventMap.get(b.anchorEventId);
        if (!anchor || anchor.type === 'finish') continue;
        const startTime = toVideo(Math.max(b.startTime, anchor.time));
        const endTime = Math.min(toVideo(Math.max(b.startTime, b.endTime)), startTime + 1.1,
          finishTime ?? outputDurationSeconds);
        if (endTime - startTime < 0.25) continue;
        overlays.push({ startTime, endTime, text: b.headline, position: 'top',
          kind: b.beatType || 'beat', sourceEventId: anchor.id, priority: 1 });
      }
      // Winner text is derived exclusively from the authoritative finish.
      // Never copy a payoff beat's earlier narrative window or a prediction.
      if (finish && finishTime !== null && outputDurationSeconds > finishTime) {
        const winner = finish.data?.winner;
        overlays.push({ startTime: finishTime, endTime: outputDurationSeconds,
          text: winner ? winner + ' — WINNER' : 'DRAW', position: 'center',
          kind: 'payoff_loop', requiresFinish: true, sourceEventId: finish.id, priority: 10 });
      }
      return overlays.sort((a, b) => a.startTime - b.startTime);
    }
  }

  return { EditorialEngine, gatePacingZones };
});
