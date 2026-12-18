'use strict';

// Deterministic competition telemetry analysis; not a retention forecast.
// Uses actual sampled state, not the number of animated particles or captions.
const EPS = 0.002;
const round = n => Number(n.toFixed(4));
const finite = Number.isFinite;

function analyzeCompetition(trace, result) {
  const errors = [];
  if (!Array.isArray(trace) || trace.length < 2) return { valid: false, errors: ['MISSING_TRACE'] };
  const first = trace[0], last = trace[trace.length - 1];
  if (!first || !last || first.time !== 0 || !last.finished || !finite(last.time) || last.time <= 0 ||
      !Array.isArray(first.teams) || first.teams.length !== 2) {
    return { valid: false, errors: ['INVALID_TRACE_BOUNDARY'] };
  }
  const ids = first.teams.map(t => t?.id);
  if (ids.some(id => typeof id !== 'string' || !id) || new Set(ids).size !== 2) return { valid: false, errors: ['INVALID_TRACE_TEAMS'] };
  let lastTime = -1, lateSamples = 0, lateClose = 0, stagnant = 0, total = 0;
  let maximumStall = 0, firstScoreAt = null;
  const winners = new Set(), touched = new Set();
  const previousMachines = new Map();
  const intervals = [];
  for (let i = 0; i < trace.length; i++) {
    const row = trace[i];
    if (!row || (i < trace.length - 1 && row.finished) || !finite(row.time) || row.time <= lastTime || !Array.isArray(row.teams) ||
        row.teams.length !== 2 || row.teams.some((t, j) => !t || t.id !== ids[j] || !finite(t.score) || t.score < 0)) {
      errors.push('INVALID_TRACE_SAMPLE'); break;
    }
    if (!Array.isArray(row.machines) || !Array.isArray(row.gates) || !Array.isArray(row.barriers) ||
        !Number.isInteger(row.active) || !Number.isInteger(row.stalled) || row.stalled < 0 || row.stalled > row.active) {
      errors.push('INVALID_MACHINE_SAMPLE'); break;
    }
    const prev = i ? trace[i-1] : null;
    lastTime = row.time;
    const [a,b] = row.teams;
    const gap = Math.abs(a.score - b.score) / Math.max(1, a.score, b.score);
    const leader = a.score === b.score ? null : a.score > b.score ? a.id : b.id;
    if (leader) winners.add(leader);
    if (firstScoreAt === null && (a.score !== first.teams[0].score || b.score !== first.teams[1].score)) firstScoreAt = row.time;
    const stall = row.active ? row.stalled / row.active : 0;
    maximumStall = Math.max(maximumStall, stall);
    if (prev) {
      const dt = row.time - prev.time;
      total += dt;
      if (prev.teams.every((t,j) => t.score === row.teams[j].score)) stagnant += dt;
      // Don't let the final static result masquerade as late uncertainty.
      if (!row.finished && row.time >= last.time * 0.65) {
        lateSamples++; if (gap <= 0.25) lateClose++;
      }
      intervals.push({ time: row.time, gap: round(gap), leader, stall: round(stall) });
    }
    for (const t of row.machines) {
      const nums = ['hits','activations','charge','capacity','recharged','delivered','hp','maxHp','travel','maxTravel'];
      if (!nums.every(k => finite(t[k]) && t[k] >= -EPS) ||
          t.charge > t.capacity + EPS || t.hp > t.maxHp + EPS || t.travel > t.maxTravel + EPS) {
        errors.push('INVALID_TILE_STATE:' + t.id); continue;
      }
      if (t.hits > 0) touched.add(t.id);
      if (t.type === 'motor' && Math.abs(t.capacity + t.recharged - t.delivered - t.charge) > EPS) {
        errors.push('MOTOR_ENERGY_MISMATCH:' + t.id);
      }
      if (t.type === 'press' && Math.abs(t.capacity + t.recharged - t.activations - t.charge) > EPS) {
        errors.push('PRESS_CHARGE_MISMATCH:' + t.id);
      }
      if (t.broken && t.hp > EPS) errors.push('BROKEN_TILE_HAS_HP:' + t.id);
      const previous = previousMachines.get(t.id);
      if (previous && (t.hits < previous.hits || t.activations < previous.activations ||
          (previous.broken && !t.broken) || (!previous.locked && t.locked))) {
        errors.push('INVALID_TILE_TRANSITION:' + t.id);
      }
      previousMachines.set(t.id, t);
    }
  }
  const scores = Array.isArray(last.teams) ? last.teams.map(t => t?.score).sort((a,b) => b-a) : [];
  if (!result?.isFinished || scores[0] !== result.winningScore || scores[1] !== result.losingScore) {
    errors.push('FINAL_TRACE_SCORE_MISMATCH');
  }
  if (!result || Math.abs(last.time - result.finishTime) > .0006 || !finite(result.finishTime) ||
      (scores[0] === scores[1] ? result.isDraw !== true || result.winnerId !== null
        : result.isDraw !== false || last.teams?.find(t => t?.id === result.winnerId)?.score !== scores[0])) {
    errors.push('FINAL_TRACE_WINNER_MISMATCH');
  }
  const finalMachines = Array.isArray(last.machines) ? last.machines : [];
  return { valid: !errors.length, errors: [...new Set(errors)],
    sampleCount: trace.length, firstScoreAt, distinctMachinesTouched: touched.size,
    machineContacts: finalMachines.reduce((n,t) => n + t.hits, 0),
    machineActivations: finalMachines.reduce((n,t) => n + t.activations, 0),
    brokenTiles: finalMachines.filter(t => t.broken).length,
    brokenBarriers: (last.barriers || []).filter(t => t.broken).length,
    motorEnergyDelivered: round(finalMachines.reduce((n,t) => n + t.delivered, 0)),
    observedLeaderCount: winners.size,
    lateCloseFraction: lateSamples ? round(lateClose / lateSamples) : null,
    stagnantScoreFraction: total ? round(stagnant / total) : null,
    maxStallFraction: round(maximumStall), intervals };
}

module.exports = { analyzeCompetition };
