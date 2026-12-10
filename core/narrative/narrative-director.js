/**
 * NarrativeDirector
 * Builds a truth-verified NarrativePlan strictly from actual SimulationEvent[]
 * and ConceptSpec: 6-beat arc, dead zones, leadChanges, replayScore (0-100),
 * and loop-ending recommendations.
 */

(function (root) {
  'use strict';

  let BeatDetectorRef = null;
  if (typeof require === 'function') {
    try {
      BeatDetectorRef = require('./beat-detector.js').BeatDetector;
    } catch (_) {
      BeatDetectorRef = null;
    }
  }
  if (!BeatDetectorRef && typeof window !== 'undefined' && window.BeatDetector) {
    BeatDetectorRef = window.BeatDetector;
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  class NarrativeDirector {
    constructor(options = {}) {
      const DetectorClass = options.BeatDetector || BeatDetectorRef;
      if (!DetectorClass && !options.beatDetector) {
        throw new Error('NarrativeDirector requires BeatDetector to be loaded.');
      }
      this.beatDetector = options.beatDetector || new DetectorClass(options);
    }

    /**
     * Counts actual lead changes across chronological SimulationEvent[].
     * @param {Array} sortedEvents
     * @returns {number}
     */
    computeLeadChanges(sortedEvents) {
      let currentLeader = null;
      let leadChanges = 0;

      for (let i = 0; i < sortedEvents.length; i++) {
        const ev = sortedEvents[i];
        const hasLeaderPayload = ev.data && ev.data.leader != null;
        if (ev.type !== 'lead' && !hasLeaderPayload) continue;

        const nextLeader = hasLeaderPayload
          ? String(ev.data.leader)
          : (ev.teamId != null ? String(ev.teamId) : null);

        if (nextLeader == null) continue;
        if (currentLeader !== null && nextLeader !== currentLeader) {
          leadChanges++;
        }
        currentLeader = nextLeader;
      }

      return leadChanges;
    }

    /**
     * Extracts verified winner strictly from an actual 'finish' SimulationEvent.
     * Returns null if no finish event occurred.
     * @param {Array} sortedEvents
     * @returns {string|null}
     */
    extractVerifiedWinner(sortedEvents) {
      for (let i = sortedEvents.length - 1; i >= 0; i--) {
        const ev = sortedEvents[i];
        if (ev.type !== 'finish') continue;
        if (ev.data && ev.data.isDraw === true) return null;
        if (ev.data && ev.data.winner != null) return String(ev.data.winner);
        if (ev.teamId != null) return String(ev.teamId);
        if (ev.data && ev.data.leader != null) return String(ev.data.leader);
        return null;
      }
      return null;
    }

    /**
     * Computes a 0..100 replayability / retention score from actual simulation dynamics.
     * @param {Object} params
     * @returns {number}
     */
    computeReplayScore({ sortedEvents, beats, deadZones, leadChanges, winner, durationSeconds }) {
      if (!sortedEvents || sortedEvents.length === 0 || durationSeconds <= 0) {
        return 0;
      }

      let score = 20;

      // Event variety & density
      const distinctTypes = new Set(sortedEvents.map((e) => e.type));
      score += Math.min(18, distinctTypes.size * 3);

      // Strong opening hook (stop_scroll)
      const hookBeat = beats.find((b) => b.beatType === 'stop_scroll');
      if (hookBeat && hookBeat.anchorEventId) {
        score += Math.round(hookBeat.intensity * 15);
      }

      // Lead changes drive rewatch curiosity
      score += Math.min(22, leadChanges * 8);

      // High-drama mechanics (near_miss, comeback_trigger, elimination, barrier_break)
      let dramaCount = 0;
      let peakIntensity = 0;
      for (let i = 0; i < sortedEvents.length; i++) {
        const ev = sortedEvents[i];
        if (ev.intensity > peakIntensity) peakIntensity = ev.intensity;
        if (
          ev.type === 'near_miss' ||
          ev.type === 'comeback_trigger' ||
          ev.type === 'elimination' ||
          ev.type === 'barrier_break' ||
          ev.type === 'tile_break' ||
          ev.type === 'course_stage'
        ) {
          dramaCount++;
        }
      }
      score += Math.min(15, dramaCount * 4);
      score += Math.round(peakIntensity * 8);

      // Verified finish payoff bonus
      if (winner !== null) {
        score += 10;
      }

      // Penalty for unedited low_activity dead zones
      let lowActivitySeconds = 0;
      for (let i = 0; i < deadZones.length; i++) {
        const dz = deadZones[i];
        if (dz.reason === 'low_activity') {
          lowActivitySeconds += Math.max(0, dz.endTime - dz.startTime);
        }
      }
      score -= Math.min(25, Math.round(lowActivitySeconds * 4));

      return Math.round(clamp(score, 0, 100));
    }

    /**
     * Generates a loop-ending recommendation grounded in the final beat and ConceptSpec.
     * @param {Array} sortedEvents
     * @param {Object|null} conceptSpec
     * @param {Array} beats
     * @param {string|null} winner
     * @returns {Object}
     */
    buildLoopRecommendation(sortedEvents, conceptSpec, beats, winner) {
      const hookBeat = beats.find((b) => b.beatType === 'stop_scroll');
      const hasStrongHook = !!(hookBeat && hookBeat.intensity >= 0.65);
      const replayPrompt = (conceptSpec && conceptSpec.payoff && conceptSpec.payoff.replayPrompt) ||
        (winner ? `Did you predict ${winner} would win?` : 'Watch the opening again — spot the turning point.');

      if (winner && hasStrongHook) {
        return {
          style: 'seamless_hook_cut',
          fadeSeconds: 0.15,
          replayPrompt,
          reason: 'Verified finish with high-intensity opening hook supports a tight loop back to t=0.'
        };
      }

      if (winner) {
        return {
          style: 'winner_freeze_to_reset',
          fadeSeconds: 0.25,
          replayPrompt,
          reason: 'Verified finish; brief winner hold before cross-fading to opening frame.'
        };
      }

      return {
        style: 'cliffhanger_loop',
        fadeSeconds: 0.2,
        replayPrompt,
        reason: 'No finish event recorded; loop directly to opening premise.'
      };
    }

    /**
     * Builds a complete, truth-verified NarrativePlan from actual SimulationEvent[].
     * @param {Array} events
     * @param {Object|null} conceptSpec
     * @param {Object} options
     * @returns {Object} NarrativePlan
     */
    buildPlan(events, conceptSpec = null, options = {}) {
      if (!Array.isArray(events) && Array.isArray(conceptSpec)) {
        const swappedEvents = conceptSpec;
        conceptSpec = events && typeof events === 'object' ? events : null;
        events = swappedEvents;
      }
      const sortedEvents = this.beatDetector.normalizeEvents(events);
      const durationSeconds = this.beatDetector.resolveDuration(sortedEvents, conceptSpec, options);
      const beats = this.beatDetector.detectBeats(sortedEvents, conceptSpec, {
        ...options,
        durationSeconds
      });
      const deadZones = this.beatDetector.detectDeadZones(sortedEvents, {
        ...options,
        durationSeconds
      });
      const leadChanges = this.computeLeadChanges(sortedEvents);
      const winner = this.extractVerifiedWinner(sortedEvents);
      const replayScore = this.computeReplayScore({
        sortedEvents,
        beats,
        deadZones,
        leadChanges,
        winner,
        durationSeconds
      });
      const loopRecommendation = this.buildLoopRecommendation(
        sortedEvents,
        conceptSpec,
        beats,
        winner
      );

      return {
        conceptId: (conceptSpec && conceptSpec.id) ? String(conceptSpec.id) : 'unknown_concept',
        durationSeconds,
        beats,
        deadZones,
        leadChanges,
        winner,
        replayScore,
        loopRecommendation,
        verifiedTruth: true
      };
    }

    /**
     * Alias for buildPlan().
     */
    analyze(events, conceptSpec = null, options = {}) {
      return this.buildPlan(events, conceptSpec, options);
    }
  }

  if (typeof window !== 'undefined') {
    window.NarrativeDirector = NarrativeDirector;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { NarrativeDirector };
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
