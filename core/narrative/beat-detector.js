/**
 * BeatDetector
 * Analyzes actual SimulationEvent[] and ConceptSpec to detect the 6 narrative
 * beats and dead zones (low-activity vs intentional suspense pauses).
 *
 * Strictly truth-grounded: never fabricates events or outcomes.
 */

(function (root) {
  'use strict';

  const BEAT_TYPES = Object.freeze({
    STOP_SCROLL: 'stop_scroll',
    ESTABLISH_CHALLENGE: 'establish_challenge',
    FIRST_PAYOFF: 'first_payoff',
    ESCALATION: 'escalation',
    TENSION: 'tension',
    PAYOFF_LOOP: 'payoff_loop'
  });

  const HIGH_SIGNAL_TYPES = new Set([
    'finish',
    'multiplication',
    'elimination',
    'barrier_break',
    'tile_break',
    'tile_boost',
    'shield_block',
    'comeback_trigger',
    'gravity_shift',
    'near_miss',
    'lead',
    'tension',
    'gate',
    'course_stage'
  ]);

  const HOOK_PRIORITY = {
    near_miss: 0.25,
    barrier_break: 0.22,
    shield_block: 0.2,
    multiplication: 0.18,
    elimination: 0.18,
    comeback_trigger: 0.16,
    gravity_shift: 0.15,
    bounce: 0.08,
    intro: 0.05
  };

  const PAYOFF_TYPES = new Set([
    'multiplication',
    'elimination',
    'barrier_break',
    'tile_break',
    'tile_boost',
    'shield_block',
    'gate'
  ]);

  const ESCALATION_TYPES = new Set([
    'lead',
    'comeback_trigger',
    'gravity_shift',
    'elimination',
    'barrier_break',
    'tile_break',
    'tile_boost',
    'multiplication',
    'course_stage'
  ]);

  const TENSION_TYPES = new Set([
    'tension',
    'near_miss',
    'comeback_trigger',
    'lead',
    'shield_block',
    'elimination'
  ]);

  function roundTime(t) {
    return Math.round(t * 1000) / 1000;
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  class BeatDetector {
    constructor(options = {}) {
      this.deadZoneMinSeconds = typeof options.deadZoneMinSeconds === 'number'
        ? options.deadZoneMinSeconds
        : 1.8;
      this.lowIntensityThreshold = typeof options.lowIntensityThreshold === 'number'
        ? options.lowIntensityThreshold
        : 0.35;
      this.suspenseMaxSeconds = typeof options.suspenseMaxSeconds === 'number'
        ? options.suspenseMaxSeconds
        : 3.5;
    }

    /**
     * Normalizes and sorts simulation events chronologically without mutating input.
     * @param {Array} events
     * @returns {Array}
     */
    normalizeEvents(events) {
      if (!Array.isArray(events)) return [];
      const normalized = [];
      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        if (!ev || typeof ev !== 'object') continue;
        const time = typeof ev.time === 'number' && Number.isFinite(ev.time)
          ? Math.max(0, ev.time)
          : 0;
        const frame = typeof ev.frame === 'number' && Number.isFinite(ev.frame)
          ? ev.frame
          : i;
        const intensity = typeof ev.intensity === 'number' && Number.isFinite(ev.intensity)
          ? clamp(ev.intensity, 0, 1)
          : 0.3;
        normalized.push({
          id: ev.id != null ? String(ev.id) : null,
          type: typeof ev.type === 'string' ? ev.type : 'unknown',
          time,
          frame,
          teamId: ev.teamId != null ? String(ev.teamId) : null,
          lane: ev.lane || 'center',
          intensity,
          data: ev.data && typeof ev.data === 'object' ? ev.data : {}
        });
      }
      normalized.sort((a, b) => (a.time - b.time) || (a.frame - b.frame));
      return normalized;
    }

    /**
     * Computes actual simulation duration from events or explicit options.
     * @param {Array} sortedEvents
     * @param {Object|null} conceptSpec
     * @param {Object} options
     * @returns {number}
     */
    resolveDuration(sortedEvents, conceptSpec = null, options = {}) {
      if (typeof options.durationSeconds === 'number' && Number.isFinite(options.durationSeconds) && options.durationSeconds > 0) {
        return roundTime(options.durationSeconds);
      }
      if (sortedEvents.length > 0) {
        const lastTime = sortedEvents[sortedEvents.length - 1].time;
        if (lastTime > 0) return roundTime(lastTime);
      }
      const target = conceptSpec && conceptSpec.rules && typeof conceptSpec.rules.targetDurationSeconds === 'number'
        ? conceptSpec.rules.targetDurationSeconds
        : 0;
      return roundTime(Math.max(0, target));
    }

    /**
     * Picks the best event in [start, end] according to a scoring function.
     * @private
     */
    _pickBestEvent(events, start, end, scoreFn) {
      let best = null;
      let bestScore = -Infinity;
      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        if (ev.time < start || ev.time > end) continue;
        const score = scoreFn(ev);
        if (score > bestScore) {
          bestScore = score;
          best = ev;
        }
      }
      return best;
    }

    /**
     * Picks the first event in [start, end] matching a predicate.
     * @private
     */
    _pickFirstEvent(events, start, end, predicate) {
      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        if (ev.time < start || ev.time > end) continue;
        if (!predicate || predicate(ev)) return ev;
      }
      return null;
    }

    /**
     * Computes the 6 beat time windows adapted to actual simulation duration.
     * @private
     */
    _computeWindows(sortedEvents, duration) {
      if (duration <= 0) {
        return {
          stop_scroll: [0, 0],
          establish_challenge: [0, 0],
          first_payoff: [0, 0],
          escalation: [0, 0],
          tension: [0, 0],
          payoff_loop: [0, 0]
        };
      }

      const finishEv = sortedEvents.find((e) => e.type === 'finish');

      if (duration >= 19) {
        const payoffStart = finishEv
          ? clamp(roundTime(Math.max(13.5, finishEv.time - 1.5)), 13.5, duration)
          : roundTime(Math.max(13.5, duration - 2.0));
        return {
          stop_scroll: [0, 1.0],
          establish_challenge: [1.0, 3.0],
          first_payoff: [3.0, 7.0],
          escalation: [7.0, 13.0],
          tension: [13.0, payoffStart],
          payoff_loop: [payoffStart, duration]
        };
      }

      // Proportional scaling for shorter simulations (< 19s)
      const t1 = roundTime(Math.min(1.0, duration * 0.12));
      const remaining = Math.max(0, duration - t1);
      // Proportions matching 2 : 4 : 6 : 4.5 : 2 (sum = 18.5)
      const t2 = roundTime(t1 + remaining * (2 / 18.5));
      const t3 = roundTime(t2 + remaining * (4 / 18.5));
      const t4 = roundTime(t3 + remaining * (6 / 18.5));
      const defaultPayoffStart = roundTime(t4 + remaining * (4.5 / 18.5));
      const payoffStart = finishEv
        ? clamp(roundTime(Math.max(t4, finishEv.time - 1.0)), t4, duration)
        : defaultPayoffStart;

      return {
        stop_scroll: [0, t1],
        establish_challenge: [t1, t2],
        first_payoff: [t2, t3],
        escalation: [t3, t4],
        tension: [t4, payoffStart],
        payoff_loop: [payoffStart, duration]
      };
    }

    /**
     * Detects the 6 retention narrative beats strictly from actual events + ConceptSpec.
     * @param {Array} events
     * @param {Object|null} conceptSpec
     * @param {Object} options
     * @returns {Array}
     */
    detectBeats(events, conceptSpec = null, options = {}) {
      const sorted = this.normalizeEvents(events);
      const duration = this.resolveDuration(sorted, conceptSpec, options);
      const w = this._computeWindows(sorted, duration);
      const beats = [];

      // 1. Immediate Hook (0-1s stop_scroll)
      let hookEv = this._pickBestEvent(sorted, w.stop_scroll[0], w.stop_scroll[1], (ev) => {
        return ev.intensity + (HOOK_PRIORITY[ev.type] || 0);
      });
      if (!hookEv && duration > w.stop_scroll[1]) {
        hookEv = this._pickBestEvent(sorted, w.stop_scroll[0], Math.min(duration, w.stop_scroll[1] + 0.5), (ev) => {
          return ev.intensity + (HOOK_PRIORITY[ev.type] || 0);
        });
      }
      beats.push({
        beatType: BEAT_TYPES.STOP_SCROLL,
        startTime: w.stop_scroll[0],
        endTime: w.stop_scroll[1],
        anchorEventId: hookEv ? hookEv.id : null,
        headline: (conceptSpec && conceptSpec.openingHook && conceptSpec.openingHook.headline) || null,
        summary: hookEv
          ? `Immediate ${hookEv.type} hook at ${hookEv.time.toFixed(2)}s (intensity ${hookEv.intensity.toFixed(2)}).`
          : 'No opening collision or ability event recorded in stop-scroll window.',
        intensity: hookEv ? roundTime(hookEv.intensity) : 0
      });

      // 2. Challenge Establishment (1-3s)
      const challengeEv = this._pickBestEvent(sorted, w.establish_challenge[0], w.establish_challenge[1], (ev) => {
        const bonus = (ev.type === 'gate' || ev.type === 'lead' || ev.type === 'intro') ? 0.2 : 0;
        return ev.intensity + bonus;
      });
      beats.push({
        beatType: BEAT_TYPES.ESTABLISH_CHALLENGE,
        startTime: w.establish_challenge[0],
        endTime: w.establish_challenge[1],
        anchorEventId: challengeEv ? challengeEv.id : null,
        headline: (conceptSpec && (conceptSpec.curiosityQuestion || (conceptSpec.openingHook && conceptSpec.openingHook.subline))) || null,
        summary: challengeEv
          ? `Challenge established via ${challengeEv.type} at ${challengeEv.time.toFixed(2)}s.`
          : ((conceptSpec && conceptSpec.premise) || 'Challenge framing window with no high-signal event.'),
        intensity: challengeEv ? roundTime(challengeEv.intensity) : 0.25
      });

      // 3. First Payoff (3-7s)
      let payoffEv = this._pickFirstEvent(
        sorted,
        w.first_payoff[0],
        w.first_payoff[1],
        (ev) => PAYOFF_TYPES.has(ev.type)
      );
      if (!payoffEv) {
        payoffEv = this._pickBestEvent(sorted, w.first_payoff[0], w.first_payoff[1], (ev) => ev.intensity);
      }
      beats.push({
        beatType: BEAT_TYPES.FIRST_PAYOFF,
        startTime: w.first_payoff[0],
        endTime: w.first_payoff[1],
        anchorEventId: payoffEv ? payoffEv.id : null,
        headline: payoffEv ? `${payoffEv.type.replace(/_/g, ' ').toUpperCase()}` : null,
        summary: payoffEv
          ? `First payoff (${payoffEv.type}) triggered at ${payoffEv.time.toFixed(2)}s${payoffEv.teamId ? ` by ${payoffEv.teamId}` : ''}.`
          : 'No payoff event recorded in first-payoff window.',
        intensity: payoffEv ? roundTime(payoffEv.intensity) : 0
      });

      // 4. Escalation (7-13s)
      const escalationEv = this._pickBestEvent(sorted, w.escalation[0], w.escalation[1], (ev) => {
        const bonus = ESCALATION_TYPES.has(ev.type) ? 0.25 : 0;
        return ev.intensity + bonus;
      });
      beats.push({
        beatType: BEAT_TYPES.ESCALATION,
        startTime: w.escalation[0],
        endTime: w.escalation[1],
        anchorEventId: escalationEv ? escalationEv.id : null,
        headline: escalationEv && escalationEv.type === 'lead'
          ? 'LEAD CHANGE'
          : (escalationEv && escalationEv.type === 'comeback_trigger'
            ? 'COMEBACK SURGE'
            : (escalationEv && escalationEv.type === 'barrier_break'
              ? 'FORTRESS BREACHED'
              : (escalationEv && escalationEv.type === 'tile_break'
                ? 'ARMOR SHATTERED'
                : (escalationEv && escalationEv.type === 'tile_boost'
                  ? 'POWER SURGE'
                  : (escalationEv && escalationEv.type === 'course_stage'
                    ? (escalationEv.data && escalationEv.data.label ? String(escalationEv.data.label) : 'NEXT STAGE')
                    : null))))),
        summary: escalationEv
          ? `Escalation driven by ${escalationEv.type} at ${escalationEv.time.toFixed(2)}s.`
          : 'No escalation event recorded in escalation window.',
        intensity: escalationEv ? roundTime(escalationEv.intensity) : 0
      });

      // 5. Tension (13-19s+)
      const tensionEv = this._pickBestEvent(sorted, w.tension[0], w.tension[1], (ev) => {
        const bonus = TENSION_TYPES.has(ev.type) ? 0.25 : 0;
        return ev.intensity + bonus;
      });
      beats.push({
        beatType: BEAT_TYPES.TENSION,
        startTime: w.tension[0],
        endTime: w.tension[1],
        anchorEventId: tensionEv ? tensionEv.id : null,
        headline: tensionEv ? 'FINAL STRETCH' : null,
        summary: tensionEv
          ? `Climax tension peaked on ${tensionEv.type} at ${tensionEv.time.toFixed(2)}s.`
          : 'No tension event recorded prior to finish.',
        intensity: tensionEv ? roundTime(tensionEv.intensity) : 0
      });

      // 6. Final Payoff & Loop
      const finishEv = sorted.find((ev) => ev.type === 'finish') || null;
      const finalEv = finishEv || this._pickBestEvent(sorted, w.payoff_loop[0], w.payoff_loop[1], (ev) => ev.intensity);
      const verifiedWinner = finishEv
        ? (finishEv.data && finishEv.data.winner != null
          ? String(finishEv.data.winner)
          : (finishEv.teamId || (finishEv.data && finishEv.data.leader != null ? String(finishEv.data.leader) : null)))
        : null;

      const loopCue = (conceptSpec && conceptSpec.payoff && conceptSpec.payoff.loopTransition)
        ? ` Loop cue: ${conceptSpec.payoff.loopTransition}`
        : '';

      beats.push({
        beatType: BEAT_TYPES.PAYOFF_LOOP,
        startTime: w.payoff_loop[0],
        endTime: w.payoff_loop[1],
        anchorEventId: finalEv ? finalEv.id : null,
        headline: verifiedWinner
          ? `${verifiedWinner.toUpperCase()} WINS`
          : ((conceptSpec && conceptSpec.payoff && conceptSpec.payoff.replayPrompt) || null),
        summary: finishEv
          ? `Verified finish at ${finishEv.time.toFixed(2)}s${verifiedWinner ? ` — winner: ${verifiedWinner}` : ''}.${loopCue}`
          : `Simulation ended at ${duration.toFixed(2)}s without a finish event.${loopCue}`,
        intensity: finalEv ? roundTime(finalEv.intensity) : 0
      });

      return beats;
    }

    /**
     * Detects dead zones (>1.8s of low-intensity inactivity) and distinguishes
     * intentional suspense pauses from low-activity lulls.
     * @param {Array} events
     * @param {Object} options
     * @returns {Array<{startTime: number, endTime: number, reason: string, recommendedSpeed: number}>}
     */
    detectDeadZones(events, options = {}) {
      const sorted = this.normalizeEvents(events);
      const duration = this.resolveDuration(sorted, null, options);
      if (duration <= this.deadZoneMinSeconds) return [];

      const activeEvents = sorted.filter(
        (ev) => ev.intensity >= this.lowIntensityThreshold || HIGH_SIGNAL_TYPES.has(ev.type)
      );

      const deadZones = [];
      let cursor = 0;

      for (let i = 0; i < activeEvents.length; i++) {
        const ev = activeEvents[i];
        const gap = ev.time - cursor;
        if (gap > this.deadZoneMinSeconds) {
          deadZones.push(this._classifyDeadZone(cursor, ev.time, ev, duration));
        }
        cursor = Math.max(cursor, ev.time);
      }

      if (duration - cursor > this.deadZoneMinSeconds) {
        deadZones.push(this._classifyDeadZone(cursor, duration, null, duration));
      }

      return deadZones;
    }

    /**
     * Classifies a gap as either an intentional suspense pause or low_activity.
     * @private
     */
    _classifyDeadZone(startTime, endTime, nextActiveEvent, totalDuration) {
      const gap = endTime - startTime;
      const isLateGame = totalDuration > 0 && startTime >= totalDuration * 0.45;
      const isClimaxNext = nextActiveEvent != null && (
        nextActiveEvent.type === 'finish' ||
        nextActiveEvent.type === 'tension' ||
        nextActiveEvent.type === 'near_miss' ||
        nextActiveEvent.type === 'comeback_trigger' ||
        (nextActiveEvent.type === 'elimination' && nextActiveEvent.intensity >= 0.7)
      ) && nextActiveEvent.intensity >= 0.65;

      if (isLateGame && isClimaxNext && gap <= this.suspenseMaxSeconds) {
        return {
          startTime: roundTime(startTime),
          endTime: roundTime(endTime),
          reason: 'suspense_pause',
          recommendedSpeed: 1.0
        };
      }

      const speed = clamp(1.25 + (gap - this.deadZoneMinSeconds) * 0.35, 1.25, 2.5);
      return {
        startTime: roundTime(startTime),
        endTime: roundTime(endTime),
        reason: 'low_activity',
        recommendedSpeed: Math.round(speed * 100) / 100
      };
    }
  }

  BeatDetector.BEAT_TYPES = BEAT_TYPES;

  if (typeof window !== 'undefined') {
    window.BeatDetector = BeatDetector;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { BeatDetector, BEAT_TYPES };
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
