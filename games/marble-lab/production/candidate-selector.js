'use strict';

// Select only from honestly simulated, reproducible races. A high heuristic
// score never overrides failed creative preflight. No result is manufactured.
const { validateFinish } = require('./quality');
const { analyzeCompetition } = require('./machine-analysis');
const MAX_CANDIDATES = 100;
const PROFILES = new Set(['QUICK', 'STANDARD', 'EXTENDED']);
const TARGET_SECONDS = { QUICK: 14, STANDARD: 23, EXTENDED: 45 };

function validateOptions({ seed = 1337, count = 12, profile = 'QUICK', fps = 60 } = {}) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    throw new RangeError('Seed must be an unsigned 32-bit integer');
  }
  if (!Number.isInteger(count) || count < 1 || count > MAX_CANDIDATES) {
    throw new RangeError('Candidate count must be between 1 and ' + MAX_CANDIDATES);
  }
  if (seed + count - 1 > 0xffffffff) throw new RangeError('Candidate seeds overflow uint32');
  if (!PROFILES.has(profile)) throw new RangeError('Unknown duration profile');
  if (![30, 60].includes(fps)) throw new RangeError('FPS must be 30 or 60');
  return { seed, count, profile, fps };
}

function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value));
}

function scoreCandidate(report) {
  const metrics = report?.metrics || {};
  const duration = metrics.outputDuration;
  const payoff = metrics.firstPayoffSeconds;
  const gap = metrics.longestGapSeconds;
  const margin = metrics.marginRatio;
  // Missing metrics cannot silently become favorable scores.
  if (!Number.isFinite(duration) || !Number.isFinite(payoff) ||
      !Number.isFinite(gap) || !Number.isFinite(margin)) return 0;
  const target = TARGET_SECONDS[report.profile] || TARGET_SECONDS.STANDARD;
  const durationFit = clamp(1 - Math.abs(duration - target) / target, 0, 1);
  const earlyReward = clamp(1 - payoff / 3, 0, 1);
  const continuity = clamp(1 - gap / 4, 0, 1);
  const closeness = clamp(1 - margin, 0, 1);
  const leadChanges = Number.isFinite(metrics.leadChanges) ? metrics.leadChanges : 0;
  const eventCounts = metrics.eventCounts && typeof metrics.eventCounts === 'object' ? metrics.eventCounts : {};
  const dramaTypes = ['multiplication', 'barrier_break', 'tile_break', 'tile_boost', 'elimination', 'shield_block', 'gravity_shift', 'comeback_trigger', 'near_miss', 'lead', 'gate'];
  const distinctDrama = dramaTypes.filter(t => (eventCounts[t] || 0) > 0).length;
  const totalDrama = dramaTypes.reduce((sum, t) => sum + (eventCounts[t] || 0), 0);
  const maxSingleDrama = dramaTypes.reduce((max, t) => Math.max(max, eventCounts[t] || 0), 0);
  const dominance = totalDrama >= 6 ? maxSingleDrama / totalDrama : 0;
  const repetitionPenalty = Object.keys(eventCounts).length > 0 && totalDrama >= 4
    ? (distinctDrama <= 1 ? 10 : 0) + (dominance > 0.85 ? clamp((dominance - 0.85) / 0.15, 0, 1) * 15 : 0)
    : 0;
  const dramaBonus = clamp(Math.min(10, leadChanges * 5) + Math.min(5, distinctDrama * 1.25), 0, 15);
  const lateCloseness = Number.isFinite(metrics.competition?.lateCloseFraction) ? metrics.competition.lateCloseFraction : closeness;
  const rawScore = durationFit * 15 + earlyReward * 25 + continuity * 20 + closeness * 15 + lateCloseness * 10 + dramaBonus - repetitionPenalty;
  const story=metrics.story;
  // Keep historical fixtures and pre-V4 reports compatible. For measured V4
  // trajectories, sustained narrative evidence outweighs raw event counts.
  const adjusted=story?.status==='MEASURED_TRACE'&&Number.isFinite(story.score)&&story.score>=0&&story.score<=100
    ? clamp(rawScore,0,100)*.45+story.score*.55:rawScore;
  return Math.round(clamp(adjusted, 0, 100) * 100) / 100;
}

function candidateRecord(seed, plan) {
  const report = plan?.qualityReport;
  if (!report || !Array.isArray(report.issues) || !plan.result?.isFinished ||
      plan.conceptSpec?.seed !== seed) {
    throw new Error('Planner returned an invalid or mismatched candidate');
  }
  const draw = plan.result.isDraw === true || plan.result.winnerId == null;
  const issues = report.issues.map(issue => ({ code: issue.code, severity: issue.severity }));
  // A draw can be intentional in other formats. Competitive winner-reveal
  // episodes require an unambiguous outcome.
  if (draw && !issues.some(issue=>issue.code==='DRAW')) issues.push({ code: 'DRAW', severity: 'warning' });
  if (plan.conceptSpec.rules?.arenaRevision === 4) {
    const codes = validateFinish(plan.conceptSpec, plan.events, plan.result, plan.competitionTrace);
    if (!analyzeCompetition(plan.competitionTrace, plan.result).valid) codes.push('INVALID_COMPETITION_TRACE');
    for (const code of codes) if (!issues.some(issue => issue.code === code)) issues.push({ code, severity: 'error' });
  }
  // A stated finish line must be what ended the round. Rounds that fell back
  // to the clock or ran out of blocks are rejected, not relabelled.
  if (plan.conceptSpec.rules?.targetScore != null && plan.result.finishReason !== 'target') {
    issues.push({ code: 'TARGET_NOT_REACHED', severity: 'error' });
  }
  const passed = report.passed === true && issues.length === 0;
  return {
    seed,
    passed,
    heuristicScore: scoreCandidate(report),
    duration: plan.outputDuration,
    winner: plan.result.winner || null,
    winnerId: plan.result.winnerId,
    conceptSpec: plan.conceptSpec,
    metrics: report.metrics,
    issues,
    timelinePath: plan.timelinePath || null,
    qualityPath: plan.qualityPath || null
  };
}

function compareCandidates(a, b) {
  if (a.passed !== b.passed) return a.passed ? -1 : 1;
  if (a.issues.length !== b.issues.length) return a.issues.length - b.issues.length;
  if (a.heuristicScore !== b.heuristicScore) return b.heuristicScore - a.heuristicScore;
  return a.seed - b.seed;
}

/**
 * The injected planner must run the exact render pipeline in dry-run mode.
 * Sequential evaluation avoids contention for output files or worker resources.
 * Errors are recorded per candidate; no failed candidate can be recommended.
 */
async function qualifyCandidates(options, planner) {
  if (typeof planner !== 'function') throw new TypeError('Planner is required');
  const { seed, count, profile, fps } = validateOptions(options);
  const candidates = [];
  for (let offset = 0; offset < count; offset++) {
    const candidateSeed = seed + offset;
    try {
      const plan = await planner({
        ...options, seed: candidateSeed, profile, fps,
        dryRun: true, strictQuality: false
      });
      candidates.push(candidateRecord(candidateSeed, plan));
    } catch (error) {
      candidates.push({
        seed: candidateSeed, passed: false, heuristicScore: 0,
        issues: [{ code: 'PLANNING_FAILED', severity: 'error', message: String(error.message || error) }]
      });
    }
  }
  candidates.sort(compareCandidates);
  const recommended = candidates.find(candidate => candidate.passed) || null;
  return {
    schemaVersion: 1,
    mode: options.mode,
    experience: options.experience || 'arena',
    profile,
    fps,
    requested: count,
    passedCount: candidates.filter(candidate => candidate.passed).length,
    recommendedSeed: recommended?.seed ?? null,
    candidates,
    disclaimer: 'Heuristic qualification of genuine simulated outcomes; not a retention forecast or visual certification.'
  };
}

module.exports = { validateOptions, scoreCandidate, candidateRecord, compareCandidates, qualifyCandidates };
