'use strict';

// This is a deterministic editorial preflight, not a prediction of YouTube retention.
// The simulation remains the authority for all outcomes.
const { TimelineExporter } = require('../../../core/production/timeline-exporter');
const { analyzeCompetition } = require('./machine-analysis');
const {analyzeStory}=require('./story-analysis');

const PROFILE_MIN = Object.freeze({ QUICK: 8, STANDARD: 12, EXTENDED: 20 });
const PROFILE_MAX = Object.freeze({ QUICK: 22, STANDARD: 42, EXTENDED: 75 });
const MEANINGFUL_TYPES = new Set([
  'multiplication', 'barrier_hit', 'barrier_break', 'elimination', 'shield_block',
  'gravity_shift', 'comeback_trigger', 'near_miss', 'lead', 'gate'
]);
const PAYOFF_TYPES = new Set([
  'multiplication', 'barrier_hit', 'barrier_break', 'elimination', 'shield_block',
  'gravity_shift', 'comeback_trigger', 'gate'
]);
const PHYSICAL_ACTION_TYPES = new Set([
  'tile_impact', 'tile_boost', 'tile_break', 'multiplication',
  'barrier_hit', 'barrier_break', 'shield_block', 'bounce', 'gate', 'elimination'
]);

function eventVideoTime(event, timeline) {
  return TimelineExporter.simTimeToVideoTime(timeline, event.time);
}

function evaluateQuality({ concept = {}, events = [], result = null, timeline = {}, outputDuration = 0, competitionTrace = null } = {}) {
  const issues = [];
  const add = (code, message, severity = 'warning') => issues.push({ code, message, severity });
  const validEvents = events.filter(event => event && Number.isFinite(event.time));
  const finish = validEvents.find(event => event.type === 'finish');
  const profile = String(timeline.durationProfile || concept.rules?.durationProfile || 'STANDARD').toUpperCase();
  const v3 = concept.rules?.arenaRevision >= 3;
  const v4 = concept.rules?.arenaRevision === 4;
  const minimum = v3 && profile === 'QUICK' ? 11.5 : (PROFILE_MIN[profile] || PROFILE_MIN.STANDARD);
  const maximum = PROFILE_MAX[profile] || PROFILE_MAX.STANDARD;
  const validDuration = Number.isFinite(outputDuration) && outputDuration > 0;
  if (!validDuration) add('INVALID_DURATION', 'Output duration must be finite and positive', 'error');
  else if (outputDuration < minimum) add('TOO_SHORT', 'Race ends before the selected format has time to develop.');
  else if (outputDuration > maximum) add('TOO_LONG', 'Race exceeds the selected format duration.');
  if (!finish || !result?.isFinished) add('NO_RESOLUTION', 'No authoritative finish event or result.', 'error');
  if (v4) {
    const outcomeErrors = validateFinish(concept, events, result, competitionTrace);
    for (const code of outcomeErrors) add(code, 'Finish, result and competition evidence must agree.', 'error');
  }
  if (!Array.isArray(concept.competitors) || concept.competitors.length !== 2) {
    add('NO_MATCHUP', 'A competitive Short requires exactly two visible competitors.', 'error');
  }
  const firstPayoff = validEvents.find(event => PAYOFF_TYPES.has(event.type) || (v4 && ['tile_boost', 'tile_break'].includes(event.type)));
  const firstPayoffSeconds = firstPayoff ? eventVideoTime(firstPayoff, timeline) : null;
  if (firstPayoffSeconds === null || firstPayoffSeconds > 3) {
    add('LATE_FIRST_PAYOFF', 'No meaningful gameplay reward in the first three seconds.');
  }
  const firstAction = v4 ? validEvents.find(event => PHYSICAL_ACTION_TYPES.has(event.type)) : null;
  const firstActionSeconds = firstAction ? eventVideoTime(firstAction, timeline) : null;
  if (v4 && (firstActionSeconds === null || firstActionSeconds > 1.8)) {
    add('LATE_FIRST_ACTION', 'No physical collision or machine contact in the first 1.8 seconds.');
  }

  const finishSeconds = finish ? eventVideoTime(finish, timeline) : null;
  const activeEnd = finishSeconds === null ? outputDuration : finishSeconds;
  const moments = validEvents
    .filter(event => MEANINGFUL_TYPES.has(event.type) || (v4 && ['tile_boost', 'tile_break'].includes(event.type)))
    .map(event => eventVideoTime(event, timeline))
    .filter(time => time >= 0 && time <= activeEnd)
    .sort((a, b) => a - b);
  let longestGap = 0;
  let previous = 0;
  for (const time of moments.concat(activeEnd)) {
    longestGap = Math.max(longestGap, time - previous);
    previous = time;
  }
  if (longestGap > 4) add('LONG_INACTIVITY', 'More than four seconds without a meaningful event; inspect for suspense versus inactivity.');
  if (finishSeconds !== null && outputDuration - finishSeconds > 1.35) {
    add('LONG_OUTRO', 'Final result remains on screen too long.');
  }
  if (finishSeconds !== null && outputDuration - finishSeconds < 0.35) {
    add('UNREADABLE_RESULT', 'Final result may not remain visible long enough.', 'error');
  }

  const left = result?.winningScore;
  const right = result?.losingScore;
  const marginRatio = Number.isFinite(left) && Number.isFinite(right)
    ? Math.abs(left - right) / Math.max(1, Math.abs(left), Math.abs(right)) : null;
  const limit = v3 ? ({ giant_vs_swarm: 0.55, multiplication_vs_speed: 0.55,
    gravity_vs_chaos: 0.65, comeback_machine: 0.60, impossible_gate: 0.65 }[concept.mode] ?? 0.65) : 0.85;
  if (concept?.rules?.winCondition !== 'last_standing' && marginRatio !== null && marginRatio > limit) {
    add('ONE_SIDED', 'Final score is highly one-sided; consider another concept or seed, not a fabricated reversal.');
  }
  if (Number.isFinite(left) && Number.isFinite(right) && left <= 0 && right <= 0) {
    add('ZERO_SCORE_STALL', 'Both competitors finished with zero score; race stalled.', 'error');
  }
  if (v3 && result?.isDraw) add('DRAW', 'Winner-reveal format ended in a draw.');
  if (v3 && (!Number.isFinite(left) || !Number.isFinite(right))) add('MISSING_SCORE', 'Authoritative final scores required.', 'error');
  if (v3 && concept.mode === 'comeback_machine' && !validEvents.some(e => e.type === 'comeback_trigger')) {
    add('NO_COMEBACK_BOOST', 'The advertised comeback mechanic never activated.');
  }
  if (v3 && concept.mode === 'giant_vs_swarm' && !validEvents.some(e => e.type === 'barrier_break')) {
    add('NO_BARRIER_BREAK', 'The fortress never produced a destruction payoff.');
  }
  if (moments.length < 3) {
    add('LOW_EVENT_DENSITY', 'Race has fewer than three meaningful gameplay events.');
  }
  const eventCounts = {};
  const meaningfulCounts = {};
  for (const event of validEvents) {
    eventCounts[event.type] = (eventCounts[event.type] || 0) + 1;
    if (MEANINGFUL_TYPES.has(event.type) || (v4 && ['tile_boost', 'tile_break'].includes(event.type))) {
      meaningfulCounts[event.type] = (meaningfulCounts[event.type] || 0) + 1;
    }
  }
  if (v4 && concept.mode !== 'giant_vs_swarm' && !validEvents.some(e => ['tile_impact', 'tile_boost', 'tile_break'].includes(e.type) || e.data?.source === 'clone_press')) {
    add('NO_MACHINE_CONTACT', 'No reactive machine contact occurred.');
  }
  const distinctEventTypes = Object.keys(meaningfulCounts).length;
  const maxMeaningfulCount = distinctEventTypes > 0 ? Math.max(...Object.values(meaningfulCounts)) : 0;
  const dominantEventRatio = moments.length > 0 ? maxMeaningfulCount / moments.length : 0;
  if (concept?.rules?.winCondition === 'last_standing' &&
      (eventCounts.elimination || 0) === 0 && (eventCounts.shield_block || 0) === 0) {
    add('NO_ELIMINATIONS', 'Survival mode ended with zero eliminations or shield blocks.');
  }
  let leadChanges = 0;
  let lastLeader = null;
  for (const event of validEvents) {
    if (event.type !== 'lead') continue;
    const nextLeader = event.data?.leader ?? event.teamId ?? null;
    if (nextLeader != null && lastLeader !== null && nextLeader !== lastLeader) leadChanges++;
    if (nextLeader != null) lastLeader = nextLeader;
  }
  if (v3 && moments.length >= 6 && distinctEventTypes < 2) {
    add('REPETITIVE_EVENTS', 'All meaningful gameplay events are of a single type; visually repetitive.');
  } else if (v3 && moments.length >= 12 && dominantEventRatio > 0.92 && distinctEventTypes <= 2) {
    add('REPETITIVE_EVENTS', 'Gameplay is dominated by repetitive single-type events with minimal variety.');
  }
  if (v3 && (concept?.rules?.winCondition === 'most_laps' || concept?.rules?.winCondition === 'first_to_finish') &&
      leadChanges === 0 && marginRatio !== null && marginRatio > 0.45 &&
      (eventCounts.tension || 0) === 0 && (eventCounts.near_miss || 0) === 0) {
    add('NO_COMPETITIVE_TENSION', 'Single-leader race with wide margin and zero tension or near-miss moments.');
  }
  if (concept.rules?.courseLayout === 'factory_run') {
    const stageEvents = validEvents.filter(e => e.type === 'course_stage');
    const reachedPower = new Set(stageEvents.filter(e => e.data?.stageId === 'power').map(e => e.teamId));
    const reachedFinal = new Set(stageEvents.filter(e => e.data?.stageId === 'final').map(e => e.teamId));
    if (reachedPower.size < 2 || reachedFinal.size < 2) {
      add('INCOMPLETE_COURSE', 'Both competitors must progress through all stages to the final chamber.');
    }
    if (!validEvents.some(e => e.type === 'gate' && e.data?.gateId === 'finish_gate')) add('NO_COURSE_FINISH', 'No actual course completion.');
  }
  const competition = v4 ? analyzeCompetition(competitionTrace, result) : null;
  if (v4 && !competition.valid) add('INVALID_COMPETITION_TRACE', competition.errors.join(', '), 'error');
  if (v4 && competition.valid && concept.mode !== 'giant_vs_swarm' && competition.distinctMachinesTouched < 2) {
    add('LOW_MACHINE_USAGE', 'Fewer than two actual mechanical tiles were contacted.');
  }
  if (v4 && competition.valid && concept.mode !== 'giant_vs_swarm' && concept.mode !== 'gravity_vs_chaos') {
    const initialTypes = new Set((competitionTrace?.[0]?.machines || []).map(m => m.type));
    const touchedTypes = new Set((competitionTrace?.at(-1)?.machines || []).filter(m => m.hits > 0).map(m => m.type));
    if (initialTypes.size >= 2 && touchedTypes.size < 2) {
      add('LOW_MACHINE_DIVERSITY', 'Fewer than two distinct mechanical tile types were contacted.');
    }
  }
  if (v4 && competition.valid && ['most_laps', 'barrier_damage', 'first_to_finish'].includes(concept.rules?.winCondition) &&
      Number.isFinite(competition.lateCloseFraction) && competition.lateCloseFraction < 0.15 &&
      marginRatio !== null && marginRatio > 0.20) {
    add('NO_LATE_CONTEST', 'The competition was not close during the late portion of the match.');
  }
  if (v4 && concept.rules?.winCondition === 'last_standing') {
    const lateDrama = validEvents.some(e => {
      if (!['elimination', 'shield_block', 'near_miss', 'tension', 'tile_break', 'multiplication'].includes(e.type)) return false;
      const vt = eventVideoTime(e, timeline);
      return vt >= activeEnd * 0.60 && vt < activeEnd;
    });
    if (!lateDrama) add('FLAT_ENDGAME', 'Survival match lacked late-game eliminations, shield blocks, or tension.');
  }
  if (v4 && finishSeconds !== null) {
    const loopStart = timeline.loopTransition?.enabled ? timeline.loopTransition.startVideoTime : outputDuration;
    const hold = Math.min(outputDuration, Number.isFinite(loopStart) ? loopStart : outputDuration) - finishSeconds;
    if (hold < 0.65) add('SHORT_CLEAR_RESULT', 'The result needs at least 0.65s before a loop fade.', 'error');
    if ((timeline.captionOverlays || []).some(o => o.kind === 'payoff_loop' && o.startTime < finishSeconds - 1e-6)) {
      add('EARLY_RESULT', 'Winner caption starts before the authoritative finish.', 'error');
    }
  }
  const story=competition?.valid?analyzeStory({concept,events,trace:competitionTrace,timeline,result}):null;
  return {
    schemaVersion: 1,
    conceptId: concept.id || null,
    seed: concept.seed ?? null,
    profile,
    passed: issues.length === 0,
    metrics: {
      outputDuration,
      firstPayoffSeconds,
      finishSeconds,
      longestGapSeconds: Number(longestGap.toFixed(3)),
      marginRatio,
      marginLimit: limit,
      minimumDurationSeconds: minimum,
      leadChanges,
      meaningfulEventCount: moments.length,
      distinctEventTypes,
      dominantEventRatio: Number(dominantEventRatio.toFixed(3)),
      eventCounts,
      competition,
      story
    },
    issues,
    disclaimer: 'Heuristic preflight only. Inspect the final render and evaluate actual audience analytics.'
  };
}

// Strict terminal contract for production V4. Historical heuristic-only
// callers can still inspect their legacy reports without inventing evidence.
function validateFinish(concept, events, result, trace) {
  const errors = [];
  const finishes = Array.isArray(events) ? events.filter(e => e?.type === 'finish') : [];
  const finish = finishes[0];
  if (finishes.length !== 1 || finish !== events.at(-1) ||
      !events.every((e, i) => Number.isFinite(e?.time) && (i === 0 || e.time >= events[i-1].time))) {
    errors.push('INVALID_TERMINAL_EVENT');
  }
  const fields = ['gameType', 'mode', 'winner', 'winnerId', 'winnerSide', 'winnerColor',
    'winningScore', 'losingScore', 'isDraw', 'leadChanges', 'finishTime', 'isFinished'];
  if (!finish || !result?.isFinished || !fields.every(k => Object.hasOwn(result, k) &&
      Object.hasOwn(finish.data || {}, k) && finish.data[k] === result[k]) ||
      finish.teamId !== result.winnerId || result.gameType !== 'marble_lab' || result.mode !== concept.mode || !Number.isFinite(result.finishTime) ||
      Math.abs(finish.time - result.finishTime) > 0.0006) errors.push('FINISH_RESULT_MISMATCH');
  const final = Array.isArray(trace) ? trace.at(-1) : null;
  const teams = final?.teams;
  if (!Array.isArray(teams) || teams.length !== 2 || !result ||
      Math.abs(final.time - result.finishTime) > .0006 ||
      !Number.isFinite(final.time) || !final.finished || trace.slice(0,-1).some(row => row?.finished)) {
    errors.push('FINISH_TRACE_MISMATCH');
  } else {
    const ordered = [...teams].sort((a,b) => b.score - a.score);
    const tied = ordered[0].score === ordered[1].score;
    const winner = concept.competitors?.find(c => c.id === ordered[0].id);
    const lane = concept.competitors?.[0]?.id === ordered[0].id ? 'left' : 'right';
    if (result.winningScore !== ordered[0].score || result.losingScore !== ordered[1].score ||
        result.isDraw !== tied || result.winnerId !== (tied ? null : ordered[0].id) ||
        result.winner !== (tied ? null : winner?.label) ||
        result.winnerSide !== (tied ? null : lane) ||
        result.winnerColor !== (tied ? '#ffffff' : winner?.color)) errors.push('FINISH_TRACE_MISMATCH');
  }
  return errors;
}

module.exports = { evaluateQuality, validateFinish };
