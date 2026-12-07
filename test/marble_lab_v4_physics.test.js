'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../games/marble-lab/engine/reactive-tiles');
const { MarbleLabAdapter } = require('../games/marble-lab/game-adapter');
const { ConceptGenerator } = require('../core/content/concept-generator');
const { NarrativeDirector } = require('../core/narrative/narrative-director');
const { EditorialEngine } = require('../core/production/editorial-engine');
const { TimelineExporter } = require('../core/production/timeline-exporter');
const { analyzeCompetition } = require('../games/marble-lab/production/machine-analysis');
const { evaluateQuality } = require('../games/marble-lab/production/quality');

const near = (actual, expected, tolerance = 1e-7) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, actual + ' differs from ' + expected);
function machine(type, options = {}) {
  return R.createTile({ type, id: 'test', x: 300, y: 600, ...options });
}
function marble(tile, overrides = {}) {
  return { id: 1, teamId: 'left', lane: 'left', x: tile.x, y: tile.y - tile.radius - 12 + 0.5,
    radius: 12, vx: 0, vy: 300, spin: 0, inertia: 72, mass: 1,
    restitution: 0.85, friction: 0, speedMultiplier: 1, material: 'glass', ...overrides };
}
function context(time = 1, clone = () => null) {
  const events = [];
  return { time, events, emit(type, opts) { events.push({ type, ...opts }); },
    clone, count: () => 2 };
}
function create(mode, seed, extra = {}) {
  const concept = ConceptGenerator.generate({ mode, seed, durationProfile: 'QUICK', arenaRevision: 4, ...extra });
  const config = { mode, seed, fps: 60, conceptSpec: concept };
  return { concept, config, game: new MarbleLabAdapter(config) };
}
function play(mode, seed) {
  const { concept, config, game } = create(mode, seed);
  let ticks = 0;
  while (!game.isFinished() && ticks < 3600) { game.step(1/60); ticks++; }
  assert.ok(game.isFinished());
  const events = game.getEvents();
  const result = game.getResult();
  const trace = game.engine.getCompetitionTrace();
  const narrative = new NarrativeDirector().buildPlan(events, concept);
  const timeline = new EditorialEngine().buildTimeline(concept, events, narrative,
    { totalSimSeconds: ticks/60 + 0.75, durationProfile: 'QUICK' });
  const outputDuration = TimelineExporter.getOutputDuration(timeline);
  return { concept, config, game, events, result, trace, narrative, timeline, outputDuration };
}

test('spring mount exchanges equal and opposite normal momentum with a finite mass', () => {
  const tile = machine('spring'), ball = marble(tile);
  const py = ball.mass * ball.vy + tile.mass * tile.vy;
  const ke = R.kineticEnergy(ball);
  const hit = R.contact(ball, tile);
  assert.ok(hit.impact > 0 && tile.vy > 0 && ball.vy < 0);
  near(ball.mass * ball.vy + tile.mass * tile.vy, py);
  assert.ok(R.kineticEnergy(ball) + 0.5 * tile.mass * tile.vy ** 2 <= ke + 1e-6);
  near(Math.hypot(ball.x - tile.x, ball.y - tile.y), ball.radius + tile.radius);
});

test('outgoing contact does not inject a second impulse', () => {
  const tile = machine('spring'), ball = marble(tile, { vy: -200 });
  const hit = R.contact(ball, tile);
  assert.equal(hit.impact, 0);
  near(ball.vy, -200);
  near(tile.vy, 0);
  assert.equal(tile.hitCount, 0);
});

test('mount travel stays bounded and damped spring returns to rest', () => {
  const tile = machine('spring');
  tile.vx = 1400; tile.vy = 200;
  for (let i = 0; i < 1500; i++) {
    R.stepTile(tile, 1/180);
    assert.ok(Math.hypot(tile.x - tile.anchorX, tile.y - tile.anchorY) <= tile.travel + 1e-6);
  }
  near(tile.x, tile.anchorX, 1e-4);
  near(tile.y, tile.anchorY, 1e-4);
  near(tile.vx, 0, 1e-3);
});

test('heavier contact transfers a larger impulse to the same mount', () => {
  const a = machine('spring'), b = machine('spring');
  R.contact(marble(a, { mass: 0.5 }), a);
  R.contact(marble(b, { mass: 8 }), b);
  assert.ok(b.vy > a.vy * 3);
});

test('motor adds only purchased energy and cannot double-fire during cooldown', () => {
  const tile = machine('motor'), ball = marble(tile);
  const hit = R.contact(ball, tile);
  const before = R.kineticEnergy(ball), initial = tile.charge;
  const action = R.driveMotor(ball, tile, hit);
  assert.ok(action && action.energy > 0);
  near(R.kineticEnergy(ball) - before, initial - tile.charge);
  near(tile.energyDelivered, initial - tile.charge);
  assert.equal(R.driveMotor(ball, tile, hit), null);
  const charge = tile.charge;
  R.stepTile(tile, 1/180);
  assert.ok(tile.charge >= charge && tile.charge <= tile.capacity);
  near(tile.capacity + tile.energyRecharged, tile.energyDelivered + tile.charge);
});

test('motor cannot accelerate beyond the configured ball speed cap', () => {
  const tile = machine('motor');
  const ball = marble(tile, { vx: 1349, vy: 0 });
  R.driveMotor(ball, tile, { impact: 500, nx: 0, ny: 1 });
  assert.ok(Math.hypot(ball.vx, ball.vy) <= 1350 + 1e-7);
  assert.ok(tile.charge >= 0);
});

test('empty motor cannot produce free energy', () => {
  const tile = machine('motor'), ball = marble(tile);
  tile.charge = 0;
  const hit = R.contact(ball, tile), before = R.kineticEnergy(ball);
  assert.equal(R.driveMotor(ball, tile, hit), null);
  near(R.kineticEnergy(ball), before);
});

test('failed, locked or wrong-team clone press cannot consume its magazine', () => {
  const tile = machine('press', { allowedTeam: 'left' });
  const ball = marble(tile);
  const hit = R.contact(ball, tile);
  let called = 0;
  const ctx = context(1, () => { called++; return null; });
  R.react(ball, tile, hit, ctx);
  assert.equal(called, 1);
  assert.equal(tile.charge, 1);
  assert.ok(!ctx.events.some(e => e.type === 'multiplication'));
  tile.locked = true;
  R.react(ball, tile, hit, ctx);
  assert.equal(called, 1);
  tile.locked = false;
  ball.teamId = 'right';
  R.react(ball, tile, hit, ctx);
  assert.equal(called, 1);
  assert.equal(tile.charge, 1);
});

test('successful clone consumes one charge and emits one actual child identity', () => {
  const tile = machine('press', { allowedTeam: 'left' }), ball = marble(tile);
  const hit = R.contact(ball, tile);
  const ctx = context(1, () => ({ id: 101 }));
  assert.equal(R.react(ball, tile, hit, ctx), 'clone');
  assert.equal(tile.charge, 0);
  assert.equal(tile.activationCount, 1);
  assert.equal(ctx.events.filter(e => e.type === 'multiplication').length, 1);
  assert.equal(ctx.events.find(e => e.type === 'multiplication').data.childId, 101);
  R.react(ball, tile, hit, ctx);
  assert.equal(tile.activationCount, 1);
});

test('brittle tile takes physical damage and becomes non-colliding only at zero HP', () => {
  const tile = machine('brittle');
  const ball = marble(tile, { vy: 800, mass: 4 });
  const hit = R.contact(ball, tile), ctx = context();
  R.react(ball, tile, hit, ctx);
  assert.equal(tile.hp, 0);
  assert.equal(tile.broken, true);
  assert.equal(ctx.events.filter(e => e.type === 'tile_break').length, 1);
  assert.equal(R.contact(marble(tile), tile), null);
});

test('sensor activation data is stateful and records a real effect once', () => {
  const gate = { kind: 'multiply' };
  R.initializeGate(gate);
  assert.equal(gate.machine.count, 0);
  R.recordGate(gate, 2, { teamId: 'left' }, 'clone', 1);
  assert.deepEqual(gate.machine, { count: 1, lastTime: 2, lastTeamId: 'left', lastAction: 'clone', amount: 1 });
});

test('V4 gravity uses translated equivalent machinery, not asymmetric power-ups', () => {
  const { game } = create('gravity_vs_chaos', 4029);
  const state = game.observe();
  const left = state.obstacles.filter(t => t.tileType && t.lane === 'left');
  const right = state.obstacles.filter(t => t.tileType && t.lane === 'right');
  assert.ok(left.length >= 6);
  assert.equal(left.length, right.length);
  left.forEach((t, i) => {
    near(right[i].x - t.x, 480);
    for (const k of ['y','tileType','radius','mass','stiffness','damping']) assert.equal(t[k], right[i][k]);
    assert.equal(t.tileType, 'spring');
  });
  assert.ok(state.gates.every(g => g.kind === 'finish'));
});

test('V4 initial swarm does not overlap and all declared competitors exist', () => {
  const { game, concept } = create('giant_vs_swarm', 2003);
  const state = game.observe();
  assert.equal(state.balls.length, concept.competitors.reduce((n,t) => n+t.initialCount, 0));
  for (let i = 0; i < state.balls.length; i++) for (let j = i+1; j < state.balls.length; j++) {
    const a = state.balls[i], b = state.balls[j];
    assert.ok(Math.hypot(a.x-b.x,a.y-b.y) >= a.radius+b.radius-1e-6);
  }
});

test('simulation snapshots cannot mutate V4 mechanical bodies or gate state', () => {
  const { game } = create('multiplication_vs_speed', 1027);
  const state = game.observe();
  const first = state.obstacles.find(o => o.tileType);
  const x = first.x;
  first.x = -1; state.arena.safeZone.radius = -1;
  state.gates.find(g => g.machine).machine.count = 999;
  const next = game.observe();
  assert.equal(next.obstacles.find(o => o.id === first.id).x, x);
  assert.ok(next.arena.safeZone.radius > 0);
  assert.equal(next.gates.find(g => g.machine).machine.count, 0);
});

test('comeback bank really unlocks and reports the number of spawned reinforcements', () => {
  const run = play('comeback_machine', 5024);
  const locked = run.trace[0].machines.filter(t => t.type === 'press');
  assert.ok(locked.length && locked.every(t => t.locked));
  const trigger = run.events.find(e => e.type === 'comeback_trigger');
  assert.ok(trigger && trigger.data.unlockedPresses === locked.length);
  assert.ok(trigger.data.reinforcements > 0 && trigger.data.reinforcements <= 10);
  assert.ok(run.trace.at(-1).machines.filter(t => t.type === 'press').every(t => !t.locked));
  assert.ok(!run.events.some(e => e.data?.source === 'clone_press' && e.time < trigger.time));
});

test('V4 precision mode scores actual finished marbles, not weighted points', () => {
  const run = play('impossible_gate', 7008);
  const state = run.game.observe();
  assert.ok(state.teams.every(t => t.metric === t.finishedCount));
  assert.equal(run.result.winningScore, Math.max(...state.teams.map(t => t.finishedCount)));
  for (const ball of run.game.engine.pool.active) {
    if (ball.finished) assert.equal(ball.gatesPassed, 3);
  }
});

test('V4 telemetry detects energy tampering and final-score mismatch', () => {
  const run = play('multiplication_vs_speed', 1027);
  assert.equal(analyzeCompetition(run.trace, run.result).valid, true);
  const copy = JSON.parse(JSON.stringify(run.trace));
  copy.at(-1).machines.find(t => t.type === 'motor').delivered += 100;
  assert.ok(analyzeCompetition(copy, run.result).errors.some(e => e.startsWith('MOTOR_ENERGY_MISMATCH')));
  assert.ok(analyzeCompetition(run.trace, { ...run.result, winningScore: 0 }).errors.includes('FINAL_TRACE_SCORE_MISMATCH'));
});

test('V4 playback uses only reached ticks and reproduces events and competition trace', () => {
  for (const [mode, seed] of [['multiplication_vs_speed',1027],['giant_vs_swarm',2003],
    ['gravity_vs_chaos',4021],['last_marble_standing',3006],['comeback_machine',5024]]) {
    const run = play(mode, seed);
    const replay = new MarbleLabAdapter(run.config);
    let ticks = 0;
    for (let frame = 0; frame < Math.ceil(run.outputDuration * 60); frame++) {
      const target = Math.floor(TimelineExporter.videoTimeToSimTime(run.timeline, frame / 60) * 60 + 1e-8);
      while (ticks < target && !replay.isFinished()) { replay.step(1/60); ticks++; }
      if (frame/60 < run.timeline.finishVideoTime - 1/60) assert.equal(replay.isFinished(), false);
    }
    assert.deepEqual(replay.getEvents(), run.events);
    assert.deepEqual(replay.engine.getCompetitionTrace(), run.trace);
    assert.deepEqual(replay.getResult(), run.result);
    const report = evaluateQuality({ concept: run.concept, events: run.events, result: run.result,
      timeline: run.timeline, outputDuration: run.outputDuration, competitionTrace: run.trace });
    assert.equal(report.metrics.competition.valid, true);
    assert.equal(report.passed, true, JSON.stringify(report.issues));
  }
});

test('revision three remains the programmatic default and V4 hooks are truthful variants', () => {
  assert.equal(ConceptGenerator.generate({ mode:'giant_vs_swarm', seed:2003 }).rules.arenaRevision,3);
  const variants = ConceptGenerator.generateABVariants({ mode:'giant_vs_swarm', seed:2003, arenaRevision:4 });
  assert.equal(new Set(variants.map(v => v.openingHook.headline)).size,3);
  assert.ok(variants.every(v => v.rules.arenaRevision === 4 && v.id.includes('_v4')));
});

test('all 8 V4 modes produce valid competition traces and redesigned modes pass qualification', () => {
  for (const [mode, seed] of [['split_vs_shield', 6002], ['one_life_challenge', 8004], ['impossible_gate', 7011]]) {
    const run = play(mode, seed);
    const report = evaluateQuality({ concept: run.concept, events: run.events, result: run.result,
      timeline: run.timeline, outputDuration: run.outputDuration, competitionTrace: run.trace });
    assert.equal(report.metrics.competition.valid, true, mode + ' trace invalid');
    assert.equal(report.passed, true, mode + ' failed: ' + JSON.stringify(report.issues));
  }
});

test('motor rotorAngle and clone press latchProgress advance deterministically from simulation state', () => {
  const m = machine('motor');
  const a0 = m.rotorAngle;
  R.stepTile(m, 1 / 60);
  assert.ok(m.rotorAngle > a0);

  const p = machine('press');
  p.locked = true;
  p.latchProgress = 0;
  R.stepTile(p, 1 / 60);
  assert.equal(p.latchProgress, 0);
  p.locked = false;
  R.stepTile(p, 1 / 60);
  assert.ok(p.latchProgress > 0 && p.latchProgress <= 1);
});
