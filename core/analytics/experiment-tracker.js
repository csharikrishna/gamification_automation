// Burstpoint Analytics — Controlled Experiment Tracker
// Tracks the 10-Short controlled experiment roadmap (isolating one variable at a time:
// hookStyle, mode/mechanic, durationProfile) and generates evidence-based next-experiment recommendations.
// UMD compatible for Node.js and browser (index.html).

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    const { AnalyticsEngine } = require('./analytics-engine');
    module.exports = factory(AnalyticsEngine);
  } else {
    const impl = factory(root.AnalyticsEngine);
    root.ExperimentTracker = impl.ExperimentTracker;
  }
}(typeof self !== 'undefined' ? self : this, function (AnalyticsEngine) {
  'use strict';

  const DEFAULT_ROADMAP = [
    // Phase 1 (Shorts 1-3): Isolate hookStyle (mode & durationProfile held constant)
    {
      slot: 1,
      phase: 'phase_1_hook',
      isolatedVariable: 'hookStyle',
      testValue: 'simple_competition',
      heldConstant: { mode: 'multiplication_vs_speed', durationProfile: 'STANDARD' },
      primarySignal: 'stayedToWatch'
    },
    {
      slot: 2,
      phase: 'phase_1_hook',
      isolatedVariable: 'hookStyle',
      testValue: 'unexpected_mechanics',
      heldConstant: { mode: 'multiplication_vs_speed', durationProfile: 'STANDARD' },
      primarySignal: 'stayedToWatch'
    },
    {
      slot: 3,
      phase: 'phase_1_hook',
      isolatedVariable: 'hookStyle',
      testValue: 'direct_prediction',
      heldConstant: { mode: 'multiplication_vs_speed', durationProfile: 'STANDARD' },
      primarySignal: 'stayedToWatch'
    },
    // Phase 2 (Shorts 4-7): Isolate mode/mechanic (winning hookStyle & durationProfile held constant)
    {
      slot: 4,
      phase: 'phase_2_mechanic',
      isolatedVariable: 'mode',
      testValue: 'multiplication_vs_speed',
      heldConstant: { hookStyle: 'winner_from_phase_1', durationProfile: 'STANDARD' },
      primarySignal: 'avgPercentageViewed'
    },
    {
      slot: 5,
      phase: 'phase_2_mechanic',
      isolatedVariable: 'mode',
      testValue: 'giant_vs_swarm',
      heldConstant: { hookStyle: 'winner_from_phase_1', durationProfile: 'STANDARD' },
      primarySignal: 'avgPercentageViewed'
    },
    {
      slot: 6,
      phase: 'phase_2_mechanic',
      isolatedVariable: 'mode',
      testValue: 'split_vs_shield',
      heldConstant: { hookStyle: 'winner_from_phase_1', durationProfile: 'STANDARD' },
      primarySignal: 'avgPercentageViewed'
    },
    {
      slot: 7,
      phase: 'phase_2_mechanic',
      isolatedVariable: 'mode',
      testValue: 'comeback_machine',
      heldConstant: { hookStyle: 'winner_from_phase_1', durationProfile: 'STANDARD' },
      primarySignal: 'avgPercentageViewed'
    },
    // Phase 3 (Shorts 8-10): Isolate durationProfile (winning hookStyle & mode held constant)
    {
      slot: 8,
      phase: 'phase_3_duration',
      isolatedVariable: 'durationProfile',
      testValue: 'QUICK',
      heldConstant: { hookStyle: 'winner_from_phase_1', mode: 'winner_from_phase_2' },
      primarySignal: 'avgPercentageViewed'
    },
    {
      slot: 9,
      phase: 'phase_3_duration',
      isolatedVariable: 'durationProfile',
      testValue: 'STANDARD',
      heldConstant: { hookStyle: 'winner_from_phase_1', mode: 'winner_from_phase_2' },
      primarySignal: 'avgPercentageViewed'
    },
    {
      slot: 10,
      phase: 'phase_3_duration',
      isolatedVariable: 'durationProfile',
      testValue: 'EXTENDED',
      heldConstant: { hookStyle: 'winner_from_phase_1', mode: 'winner_from_phase_2' },
      primarySignal: 'avgPercentageViewed'
    }
  ];

  function cloneSlots(template) {
    return template.map(item => ({
      ...item,
      heldConstant: { ...item.heldConstant },
      status: 'planned',
      videoId: null,
      conceptId: null,
      record: null,
      isolationViolation: false,
      isolationNotes: []
    }));
  }

  class ExperimentTracker {
    constructor(options = {}) {
      const template = Array.isArray(options.roadmap) && options.roadmap.length > 0
        ? options.roadmap
        : DEFAULT_ROADMAP;
      this.slots = cloneSlots(template);
      this.engine = options.engine || (AnalyticsEngine ? new AnalyticsEngine() : null);
    }

    getRoadmap() {
      return this.slots.map(s => ({ ...s, heldConstant: { ...s.heldConstant } }));
    }

    /**
     * Checks whether a recorded run respected single-variable isolation for its slot.
     */
    _checkIsolation(slot, actualParams) {
      const notes = [];
      let violation = false;

      if (actualParams[slot.isolatedVariable] && actualParams[slot.isolatedVariable] !== slot.testValue) {
        violation = true;
        notes.push(`Expected ${slot.isolatedVariable}="${slot.testValue}", got "${actualParams[slot.isolatedVariable]}".`);
      }

      for (const [key, expected] of Object.entries(slot.heldConstant || {})) {
        if (!expected || String(expected).startsWith('winner_from_')) continue;
        const actual = actualParams[key];
        if (actual && actual !== expected) {
          violation = true;
          notes.push(`Confounded: held-constant variable "${key}" changed from "${expected}" to "${actual}".`);
        }
      }

      return { violation, notes };
    }

    /**
     * Records an AnalyticsRecord (and optional ConceptSpec/params) against a roadmap slot.
     */
    recordRun(slotNumber, analyticsRecord, conceptMeta = {}) {
      const slot = this.slots.find(s => s.slot === slotNumber);
      if (!slot) {
        throw new Error(`Invalid experiment slot: ${slotNumber}. Expected 1..${this.slots.length}.`);
      }

      const actualParams = {
        hookStyle: analyticsRecord.hookStyle || conceptMeta?.openingHook?.style || '',
        mode: analyticsRecord.mode || conceptMeta?.mode || '',
        durationProfile: analyticsRecord.durationProfile || conceptMeta?.rules?.durationProfile || ''
      };

      const check = this._checkIsolation(slot, actualParams);

      slot.status = 'completed';
      slot.videoId = analyticsRecord.videoId || null;
      slot.conceptId = analyticsRecord.conceptId || conceptMeta?.id || null;
      slot.record = analyticsRecord;
      slot.isolationViolation = check.violation;
      slot.isolationNotes = check.notes;

      // Resolve downstream phase constants if a phase just completed
      this._updatePhaseWinners();

      return {
        slot: slot.slot,
        status: slot.status,
        isolationViolation: slot.isolationViolation,
        isolationNotes: slot.isolationNotes
      };
    }

    _resolvePhaseWinner(phaseName, signalKey) {
      const completed = this.slots.filter(s => s.phase === phaseName && s.status === 'completed' && s.record && !s.isolationViolation);
      if (completed.length === 0) return null;

      let best = completed[0];
      let bestScore = best.record.metrics?.[signalKey] ?? -Infinity;
      for (let i = 1; i < completed.length; i++) {
        const val = completed[i].record.metrics?.[signalKey] ?? -Infinity;
        if (val > bestScore) {
          best = completed[i];
          bestScore = val;
        }
      }
      return best.testValue;
    }

    _updatePhaseWinners() {
      const p1Done = this.slots.filter(s => s.phase === 'phase_1_hook').every(s => s.status === 'completed');
      const p1Winner = p1Done ? this._resolvePhaseWinner('phase_1_hook', 'stayedToWatch') : null;
      if (p1Winner) {
        for (const s of this.slots) {
          if (s.heldConstant.hookStyle === 'winner_from_phase_1') {
            s.heldConstant.hookStyle = p1Winner;
          }
        }
      }

      const p2Done = this.slots.filter(s => s.phase === 'phase_2_mechanic').every(s => s.status === 'completed');
      const p2Winner = p2Done ? this._resolvePhaseWinner('phase_2_mechanic', 'avgPercentageViewed') : null;
      if (p2Winner) {
        for (const s of this.slots) {
          if (s.heldConstant.mode === 'winner_from_phase_2') {
            s.heldConstant.mode = p2Winner;
          }
        }
      }
    }

    getProgress() {
      const completed = this.slots.filter(s => s.status === 'completed');
      const nextPlanned = this.slots.find(s => s.status !== 'completed');
      return {
        totalSlots: this.slots.length,
        completedCount: completed.length,
        remainingCount: this.slots.length - completed.length,
        currentPhase: nextPlanned ? nextPlanned.phase : 'completed',
        isolationViolations: completed.filter(s => s.isolationViolation).length,
        slots: this.getRoadmap()
      };
    }

    /**
     * Generates an evidence-based next-experiment recommendation using completed slots
     * and channel medians from AnalyticsEngine (never hardcoded thresholds).
     */
    recommendNextExperiment(records = []) {
      const completedRecords = this.slots
        .filter(s => s.status === 'completed' && s.record)
        .map(s => s.record);
      const allRecords = records.length > 0 ? records : completedRecords;

      const channelStats = this.engine
        ? this.engine.computeChannelMedians(allRecords)
        : { sampleSize: allRecords.length, medians: {} };

      const windowEval = this.engine && allRecords.length > 0
        ? this.engine.evaluateWindows(allRecords)
        : null;

      const nextSlot = this.slots.find(s => s.status !== 'completed');
      if (nextSlot) {
        const phaseRecords = this.slots
          .filter(s => s.phase === nextSlot.phase && s.status === 'completed' && s.record);

        const signal = nextSlot.primarySignal;
        const channelMedianSignal = channelStats.medians?.[signal] ?? null;

        let rationale = `Roadmap slot ${nextSlot.slot}/10 (${nextSlot.phase}): isolate ${nextSlot.isolatedVariable}="${nextSlot.testValue}" while holding ${JSON.stringify(nextSlot.heldConstant)} constant.`;
        if (channelMedianSignal !== null) {
          rationale += ` Current channel median ${signal} is ${channelMedianSignal} across ${channelStats.sampleSize} observations.`;
        }
        if (phaseRecords.length > 0) {
          const leader = this._resolvePhaseWinner(nextSlot.phase, signal);
          rationale += ` In-phase leader so far: "${leader}".`;
        }

        return {
          status: 'roadmap_in_progress',
          slot: nextSlot.slot,
          phase: nextSlot.phase,
          isolatedVariable: nextSlot.isolatedVariable,
          recommendedValue: nextSlot.testValue,
          heldConstant: { ...nextSlot.heldConstant },
          primarySignal: signal,
          channelMedianBaseline: channelMedianSignal,
          windowSampleCounts: windowEval ? {
            '48h': windowEval.windows['48h'].sampleSize,
            '7d': windowEval.windows['7d'].sampleSize
          } : null,
          isolationCheck: { singleVariableOnly: true },
          rationale
        };
      }

      // All 10 roadmap slots complete: recommend next single-variable iteration based on weakest metric vs median
      const medians = channelStats.medians || {};
      const p1Winner = this._resolvePhaseWinner('phase_1_hook', 'stayedToWatch') || 'unexpected_mechanics';
      const p2Winner = this._resolvePhaseWinner('phase_2_mechanic', 'avgPercentageViewed') || 'multiplication_vs_speed';
      const p3Winner = this._resolvePhaseWinner('phase_3_duration', 'avgPercentageViewed') || 'STANDARD';

      // Check 48h vs 7d or latest slot performance against channel median
      const latest = completedRecords[completedRecords.length - 1];
      const stayed = latest?.metrics?.stayedToWatch ?? null;
      const retention = latest?.metrics?.avgPercentageViewed ?? null;

      let isolatedVariable = 'hookStyle';
      let primarySignal = 'stayedToWatch';
      let reasonDetail = 'No below-median deficit detected; test a fresh hookStyle variant against current winner.';

      if (stayed !== null && medians.stayedToWatch !== null && stayed < medians.stayedToWatch) {
        isolatedVariable = 'hookStyle';
        primarySignal = 'stayedToWatch';
        reasonDetail = `Latest stayedToWatch (${stayed}) is below channel median (${medians.stayedToWatch}); isolate hookStyle next.`;
      } else if (retention !== null && medians.avgPercentageViewed !== null && retention < medians.avgPercentageViewed) {
        isolatedVariable = 'durationProfile';
        primarySignal = 'avgPercentageViewed';
        reasonDetail = `Latest avgPercentageViewed (${retention}) is below channel median (${medians.avgPercentageViewed}); isolate durationProfile next.`;
      }

      return {
        status: 'roadmap_complete_follow_up',
        slot: this.slots.length + 1,
        phase: 'post_roadmap_iteration',
        isolatedVariable,
        recommendedValue: isolatedVariable === 'hookStyle' ? 'direct_prediction' : 'QUICK',
        heldConstant: {
          hookStyle: p1Winner,
          mode: p2Winner,
          durationProfile: p3Winner
        },
        primarySignal,
        channelMedianBaseline: medians[primarySignal] ?? null,
        isolationCheck: { singleVariableOnly: true },
        rationale: `All 10 controlled slots complete. ${reasonDetail}`
      };
    }
  }

  return { ExperimentTracker, DEFAULT_ROADMAP };
}));
