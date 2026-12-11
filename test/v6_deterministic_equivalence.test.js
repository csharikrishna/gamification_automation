'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const MODES = [
  'multiplication_vs_speed',
  'giant_vs_swarm',
  'split_vs_shield',
  'gravity_vs_chaos',
  'last_marble_standing',
  'comeback_machine',
  'impossible_gate',
  'one_life_challenge'
];

const SAMPLE_FRAMES = new Set([0, 60, 180, 360]);

function loadModules(rootDir) {
  const { ConceptGenerator } = require(path.join(rootDir, 'core/content/concept-generator'));
  const { MarbleLabAdapter } = require(path.join(rootDir, 'games/marble-lab/game-adapter'));
  const { KnifeHitBurstGame } = require(path.join(rootDir, 'games/knife-hit/game-adapter'));
  const { SuikaBurstGame } = require(path.join(rootDir, 'games/suika-game/game-adapter'));
  return { ConceptGenerator, MarbleLabAdapter, KnifeHitBurstGame, SuikaBurstGame };
}

function summarizeMarbleState(state) {
  return {
    simTime: state.simTime,
    frameIndex: state.frameIndex,
    leader: state.leader,
    isFinished: state.isFinished,
    teams: state.teams.map(t => ({ id: t.id, metric: t.metric, activeCount: t.activeCount, score: t.score })),
    ballCount: state.balls.length,
    ballsHead: state.balls.slice(0, 4).map(b => ({
      id: b.id,
      x: Number(b.x.toFixed(4)),
      y: Number(b.y.toFixed(4)),
      vx: Number(b.vx.toFixed(4)),
      vy: Number(b.vy.toFixed(4))
    }))
  };
}

function runMarbleLabCase(mods, mode, seed, experience = 'arena') {
  const concept = mods.ConceptGenerator.generate({
    mode,
    seed,
    arenaRevision: 4,
    durationProfile: 'QUICK',
    experience
  });
  const adapter = new mods.MarbleLabAdapter({ mode, seed, fps: 60, conceptSpec: concept });
  const sampledStates = [summarizeMarbleState(adapter.observe())];
  let frames = 0;
  const maxFrames = 60 * 35;
  while (!adapter.isFinished() && frames < maxFrames) {
    adapter.step(1 / 60);
    frames++;
    if (SAMPLE_FRAMES.has(frames)) {
      sampledStates.push(summarizeMarbleState(adapter.observe()));
    }
  }
  const finalObs = adapter.observe();
  sampledStates.push(summarizeMarbleState(finalObs));
  const result = adapter.getResult();
  return {
    key: `marble_lab:${mode}:${experience}:${seed}`,
    durationFrames: frames,
    simTime: finalObs.simTime,
    result,
    events: adapter.getEvents(),
    sampledStates
  };
}

function runKnifeHitCase(mods, seed) {
  const game = new mods.KnifeHitBurstGame({ durationSeconds: 20, fps: 60 }, seed);
  const sampledStates = [game.observe()];
  let frames = 0;
  const maxFrames = 60 * 25;
  while (!game.isFinished() && frames < maxFrames) {
    game.step(1 / 60);
    frames++;
    if (SAMPLE_FRAMES.has(frames)) {
      sampledStates.push(game.observe());
    }
  }
  const finalObs = game.observe();
  sampledStates.push(finalObs);
  return {
    key: `knife_hit:${seed}`,
    durationFrames: frames,
    simTime: finalObs.simTime,
    result: game.getResult(),
    events: game.getEvents(),
    sampledStates
  };
}

function runSuikaCase(mods, seed) {
  const game = new mods.SuikaBurstGame({ durationSeconds: 16, fps: 60 }, seed);
  const sampledStates = [game.observe()];
  let frames = 0;
  const maxFrames = 60 * 20;
  while (!game.isFinished() && frames < maxFrames) {
    game.step(1 / 60);
    frames++;
    if (SAMPLE_FRAMES.has(frames)) {
      sampledStates.push(game.observe());
    }
  }
  const finalObs = game.observe();
  sampledStates.push(finalObs);
  return {
    key: `suika_game:${seed}`,
    durationFrames: frames,
    simTime: finalObs.simTime,
    result: game.getResult(),
    events: game.getEvents(),
    sampledStates
  };
}

function collectSuite(rootDir) {
  const mods = loadModules(rootDir);
  const cases = [];
  for (const mode of MODES) {
    for (const seed of [101, 1026]) {
      cases.push(runMarbleLabCase(mods, mode, seed, 'arena'));
    }
  }
  for (const seed of [1026, 2026]) {
    cases.push(runMarbleLabCase(mods, 'multiplication_vs_speed', seed, 'factory_run'));
  }
  for (const seed of [1337, 2025]) {
    cases.push(runKnifeHitCase(mods, seed));
  }
  for (const seed of [777, 1337]) {
    cases.push(runSuikaCase(mods, seed));
  }
  return cases;
}

function main() {
  const args = process.argv.slice(2);
  let rootDir = path.resolve(__dirname, '..');
  let snapshotOut = null;
  let comparePath = null;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--root' && args[i + 1]) rootDir = path.resolve(args[++i]);
    else if (args[i] === '--snapshot' && args[i + 1]) snapshotOut = path.resolve(args[++i]);
    else if (args[i] === '--compare' && args[i + 1]) comparePath = path.resolve(args[++i]);
  }

  const current = collectSuite(rootDir);

  if (snapshotOut) {
    fs.mkdirSync(path.dirname(snapshotOut), { recursive: true });
    fs.writeFileSync(snapshotOut, JSON.stringify(current, null, 2));
    console.log(`Snapshot written (${current.length} cases) -> ${snapshotOut}`);
    return;
  }

  if (comparePath) {
    const baseline = JSON.parse(fs.readFileSync(comparePath, 'utf8'));
    assert.strictEqual(current.length, baseline.length, 'Case count mismatch');
    for (let i = 0; i < current.length; i++) {
      assert.strictEqual(current[i].key, baseline[i].key);
      assert.deepStrictEqual(current[i], baseline[i], `Equivalence mismatch for ${current[i].key}`);
    }
    console.log(`EQUIVALENCE PASS: ${current.length}/${current.length} cases bit-exact against baseline.`);
    return;
  }

  // Default self-test: verify replay determinism across all 22 cases
  const second = collectSuite(rootDir);
  assert.strictEqual(current.length, 22, 'Expected 22 deterministic equivalence cases');
  for (let i = 0; i < current.length; i++) {
    assert.ok(current[i].result && current[i].result.isFinished, `${current[i].key} did not finish`);
    assert.deepStrictEqual(current[i], second[i], `Replay determinism mismatch for ${current[i].key}`);
  }
  console.log(`PASS: ${current.length}/22 deterministic equivalence replay checks passed.`);
}

if (require.main === module) {
  main();
}

module.exports = { collectSuite };
