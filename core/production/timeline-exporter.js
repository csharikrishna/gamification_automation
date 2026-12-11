// Timeline Exporter
// Serializes EditorialTimeline and provides exact, monotonic, invertible
// simTime <-> videoTime remapping so video frames and audio stay 100% synchronized.

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.TimelineExporter = api.TimelineExporter;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  function getSegments(timeline) {
    if (!timeline || !Array.isArray(timeline.segments) || timeline.segments.length === 0) {
      return [];
    }
    return timeline.segments;
  }

  function safeRate(seg) {
    return seg && Number.isFinite(seg.playbackRate) && seg.playbackRate > 0
      ? seg.playbackRate
      : 1.0;
  }

  class TimelineExporter {
    constructor(timeline = null) {
      this.timeline = timeline;
    }

    simTimeToVideoTime(t) {
      return TimelineExporter.simTimeToVideoTime(this.timeline, t);
    }

    videoTimeToSimTime(t) {
      return TimelineExporter.videoTimeToSimTime(this.timeline, t);
    }

    static simTimeToVideoTime(timeline, simTime) {
      if (!Number.isFinite(simTime)) {
        throw new Error(`TimelineExporter.simTimeToVideoTime: invalid simTime (${simTime})`);
      }
      if (simTime <= 0) return 0;

      const segments = getSegments(timeline);
      if (segments.length === 0) return simTime;

      let accVideo = 0;
      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        const rate = safeRate(seg);
        if (simTime <= seg.simStart) {
          return accVideo;
        }
        if (simTime <= seg.simEnd) {
          return accVideo + (simTime - seg.simStart) / rate;
        }
        accVideo += (seg.simEnd - seg.simStart) / rate;
      }

      const last = segments[segments.length - 1];
      return accVideo + (simTime - last.simEnd) / safeRate(last);
    }

    static videoTimeToSimTime(timeline, videoTime) {
      if (!Number.isFinite(videoTime)) {
        throw new Error(`TimelineExporter.videoTimeToSimTime: invalid videoTime (${videoTime})`);
      }
      if (videoTime <= 0) return 0;

      const segments = getSegments(timeline);
      if (segments.length === 0) return videoTime;

      let accVideo = 0;
      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        const rate = safeRate(seg);
        const segVideoDur = (seg.simEnd - seg.simStart) / rate;
        if (videoTime <= accVideo + segVideoDur) {
          return seg.simStart + (videoTime - accVideo) * rate;
        }
        accVideo += segVideoDur;
      }

      const last = segments[segments.length - 1];
      return last.simEnd + (videoTime - accVideo) * safeRate(last);
    }

    static getPlaybackRateAtSimTime(timeline, simTime) {
      const segments = getSegments(timeline);
      if (segments.length === 0) return 1.0;
      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        if (simTime >= seg.simStart && simTime <= seg.simEnd) {
          return safeRate(seg);
        }
      }
      return simTime < segments[0].simStart
        ? safeRate(segments[0])
        : safeRate(segments[segments.length - 1]);
    }

    static getPlaybackRateAtVideoTime(timeline, videoTime) {
      const simTime = TimelineExporter.videoTimeToSimTime(timeline, videoTime);
      return TimelineExporter.getPlaybackRateAtSimTime(timeline, simTime);
    }

    static getOutputDuration(timeline) {
      if (!timeline) return 0;
      const segments = getSegments(timeline);
      if (segments.length === 0) {
        return Number.isFinite(timeline.targetOutputSeconds) ? timeline.targetOutputSeconds : 0;
      }
      const totalSim = Number.isFinite(timeline.totalSimSeconds)
        ? timeline.totalSimSeconds
        : segments[segments.length - 1].simEnd;
      return TimelineExporter.simTimeToVideoTime(timeline, totalSim);
    }

    static remapEventsToVideoTime(timeline, events = []) {
      return (Array.isArray(events) ? events : []).map(ev => {
        const simTime = ev.time !== undefined ? ev.time : (ev.t !== undefined ? ev.t : 0);
        return {
          ...ev,
          simTime,
          time: TimelineExporter.simTimeToVideoTime(timeline, simTime)
        };
      });
    }

    static getCameraMarkerAtVideoTime(timeline, videoTime) {
      if (!timeline || !Array.isArray(timeline.cameraMarkers) || !Number.isFinite(videoTime)) {
        return null;
      }
      let best = null;
      let bestWeight = 0;
      for (let i = 0; i < timeline.cameraMarkers.length; i++) {
        const m = timeline.cameraMarkers[i];
        if (!m || !Number.isFinite(m.time)) continue;
        const dur = Number.isFinite(m.duration) && m.duration > 0 ? m.duration : 0.9;
        if (videoTime >= m.time && videoTime <= m.time + dur) {
          const progress = (videoTime - m.time) / dur;
          const weight = Math.sin(progress * Math.PI);
          if (weight >= bestWeight) {
            bestWeight = weight;
            best = { ...m, weight: Math.round(weight * 1e6) / 1e6 };
          }
        }
      }
      return best;
    }

    static getCaptionOverlaysAtVideoTime(timeline, videoTime) {
      if (!timeline || !Array.isArray(timeline.captionOverlays) || !Number.isFinite(videoTime)) {
        return [];
      }
      return timeline.captionOverlays.filter(
        o => o && Number.isFinite(o.startTime) && Number.isFinite(o.endTime) &&
          videoTime >= o.startTime && videoTime <= o.endTime
      );
    }

    static selectVisibleCaption(timeline, videoTime, state = {}) {
      const finished = state.isFinished === true;
      const overlays = TimelineExporter.getCaptionOverlaysAtVideoTime(timeline, videoTime)
        .filter(o => o.kind !== 'hook' &&
          (!(o.requiresFinish || o.kind === 'payoff_loop' || o.kind === 'replay_prompt') || finished) &&
          (!o.sourceEventId || (state.events || []).some(e => e.id === o.sourceEventId)));
      if (finished) return overlays.find(o => o.kind === 'payoff_loop') || null;
      return overlays.sort((a,b) => (b.priority || 0) - (a.priority || 0) || b.startTime - a.startTime)[0] || null;
    }

    static getLoopTransitionState(timeline, videoTime) {
      const lt = timeline && timeline.loopTransition;
      if (!lt || !lt.enabled || !Number.isFinite(lt.fadeSeconds) || lt.fadeSeconds <= 0 || !Number.isFinite(videoTime)) {
        return { active: false, progress: 0, fadeAlpha: 0 };
      }
      const totalOut = TimelineExporter.getOutputDuration(timeline);
      const start = Number.isFinite(lt.startVideoTime) ? lt.startVideoTime : Math.max(0, totalOut - lt.fadeSeconds);
      if (videoTime < start) {
        return { active: false, progress: 0, fadeAlpha: 0 };
      }
      const progress = Math.max(0, Math.min(1, (videoTime - start) / lt.fadeSeconds));
      return {
        active: true,
        progress: Math.round(progress * 1e6) / 1e6,
        fadeAlpha: Math.round(progress * 1e6) / 1e6
      };
    }

    static serialize(timeline, options = {}) {
      if (!timeline) {
        throw new Error('TimelineExporter.serialize: timeline is required');
      }
      const segments = getSegments(timeline).map(seg => ({
        ...seg,
        videoStart: TimelineExporter.simTimeToVideoTime(timeline, seg.simStart),
        videoEnd: TimelineExporter.simTimeToVideoTime(timeline, seg.simEnd)
      }));

      const payload = {
        version: '1.0.0',
        conceptId: timeline.conceptId,
        seed: timeline.seed,
        durationProfile: timeline.durationProfile || 'STANDARD',
        totalSimSeconds: timeline.totalSimSeconds,
        targetOutputSeconds: timeline.targetOutputSeconds,
        outputDurationSeconds: TimelineExporter.getOutputDuration(timeline),
        coverFrameSeconds: timeline.coverFrameSeconds,
        coverFrameVideoSeconds: TimelineExporter.simTimeToVideoTime(timeline, timeline.coverFrameSeconds || 0),
        segments,
        cameraMarkers: timeline.cameraMarkers || [],
        audioCues: timeline.audioCues || [],
        captionOverlays: timeline.captionOverlays || [],
        finishVideoTime: timeline.finishVideoTime ?? null,
        loopTransition: timeline.loopTransition || { enabled: false, fadeSeconds: 0 }
      };

      const pretty = options.pretty !== false;
      return JSON.stringify(payload, null, pretty ? 2 : 0);
    }

    static exportToFile(timeline, outPath, options = {}) {
      if (typeof require !== 'function') {
        throw new Error('TimelineExporter.exportToFile is only available in Node.js');
      }
      const fs = require('fs');
      const path = require('path');
      const absPath = path.resolve(outPath);
      const dir = path.dirname(absPath);
      fs.mkdirSync(dir, { recursive: true });
      const json = TimelineExporter.serialize(timeline, options);
      fs.writeFileSync(absPath, json, 'utf8');
      return absPath;
    }
  }

  return { TimelineExporter };
});
