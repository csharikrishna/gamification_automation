'use strict';
// Target races: modes that used to stop only on a hidden clock can carry a
// stated finish line ("First to 30 laps wins") without changing their physics.
const test = require('node:test'), assert = require('node:assert/strict');
const { ConceptGenerator } = require('../core/content/concept-generator');
const { MarbleLabAdapter } = require('../games/marble-lab/game-adapter');
const { validateFinish } = require('../games/marble-lab/production/quality');
const { candidateRecord } = require('../games/marble-lab/production/candidate-selector');
const { premise, resultLine } = require('../core/narrative/episode-premise');

const base = { mode: 'gravity_vs_chaos', seed: 12, durationProfile: 'QUICK', arenaRevision: 4, hookStyle: 'simple_competition' };
function run(concept) {
  const g = new MarbleLabAdapter({ gameType: 'marble_lab', concept, conceptSpec: concept, mode: concept.mode,
    seed: concept.seed, fps: 60, durationSeconds: concept.rules.targetDurationSeconds });
  for (let f = 0; !g.isFinished() && f < (concept.rules.targetDurationSeconds + 5) * 60; f++) g.step(1 / 60);
  return { result: g.getResult(), events: g.getEvents(), trace: g.engine.getCompetitionTrace() };
}

test('opt-in target adds only a readable finish line to the concept', () => {
  const timer = ConceptGenerator.generate(base), target = ConceptGenerator.generate({ ...base, finishRule: 'target' });
  assert.equal(timer.rules.targetScore, undefined);
  assert.deepEqual(ConceptGenerator.generate({ ...base, finishRule: 'timer' }), timer);
  const { targetScore, ...rules } = target.rules;
  assert(Number.isInteger(targetScore) && targetScore > 0);
  assert.deepEqual({ ...target, rules }, timer);
  assert.throws(() => ConceptGenerator.generate({ ...base, finishRule: 'sometimes' }), /finish rule/);
  // Modes with a real ending, and Giant vs Swarm's longer formats, stay on their own rules.
  assert.equal(ConceptGenerator.generate({ ...base, mode: 'last_marble_standing', finishRule: 'target' }).rules.targetScore, undefined);
  assert.equal(ConceptGenerator.generate({ ...base, mode: 'giant_vs_swarm', durationProfile: 'STANDARD', finishRule: 'target' }).rules.targetScore, undefined);
  const factory = ConceptGenerator.generate({ ...base, mode: 'multiplication_vs_speed', experience: 'factory_run', finishRule: 'target' });
  assert(!/time/i.test(factory.premise), factory.premise);
});

test('a target race ends when a side reaches the target, with unchanged physics before it', () => {
  const concept = ConceptGenerator.generate({ ...base, finishRule: 'target' });
  const a = run(ConceptGenerator.generate(base)), b = run(concept);
  assert.equal(a.result.finishReason, undefined, 'timer-only results keep their historical shape');
  assert.equal(b.result.finishReason, 'target');
  assert.equal(b.result.targetScore, concept.rules.targetScore);
  assert(b.result.winningScore >= concept.rules.targetScore);
  assert(b.result.finishTime < concept.rules.targetDurationSeconds);
  const strip = rows => rows.map(({ finished, ...row }) => row);
  assert.deepEqual(strip(b.trace.slice(0, -1)), strip(a.trace.slice(0, b.trace.length - 1)));
  assert.deepEqual(validateFinish(concept, b.events, b.result, b.trace), []);
});

test('a target race that falls back to the clock is rejected, and says time up', () => {
  const concept = ConceptGenerator.generate({ ...base, finishRule: 'target' });
  const unreachable = { ...concept, rules: { ...concept.rules, targetScore: 100000 } };
  const r = run(unreachable);
  assert.equal(r.result.finishReason, 'time_limit');
  const plan = { conceptSpec: unreachable, result: r.result, events: r.events, competitionTrace: r.trace,
    qualityReport: { passed: true, issues: [], metrics: {} } };
  assert(candidateRecord(concept.seed, plan).issues.some(i => i.code === 'TARGET_NOT_REACHED'));
  const angle = premise('marble_lab', 'gravity_vs_chaos', unreachable, r.result, []);
  assert.match(resultLine('marble_lab', r.result, angle), /^Time up! /);
  assert.throws(() => run({ ...concept, mode: 'last_marble_standing',
    rules: { ...concept.rules, winCondition: 'last_standing' } }), /targetScore/);
});

test('the spoken and written rule names the finish line', () => {
  const concept = ConceptGenerator.generate({ ...base, finishRule: 'target' });
  const angle = premise('marble_lab', 'gravity_vs_chaos', concept, {}, []);
  assert.equal(angle.rule, 'First to ' + concept.rules.targetScore + ' laps wins');
  // The opening line already names the finish line, so no late rule cue follows it.
  assert(angle.hooks.length && angle.hooks.every(h => h.includes('First to ' + concept.rules.targetScore)), angle.hooks.join(' | '));
  const { storyOptions } = require('../core/narrative/shorts-script');
  const story = storyOptions({ game: 'marble_lab', experience: 'gravity_vs_chaos', config: concept, events: [],
    result: { isFinished: true, winnerSide: 'left' }, duration: 14, finishTime: 12, seed: 3 });
  assert(!story.slots.some(s => s.kind === 'rule'));
  const giant = ConceptGenerator.generate({ ...base, mode: 'giant_vs_swarm', finishRule: 'target' });
  assert.equal(premise('marble_lab', 'giant_vs_swarm', giant, {}, []).rule, 'First to ' + giant.rules.targetScore + ' damage wins');
});
