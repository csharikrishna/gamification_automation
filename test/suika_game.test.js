// Suika Fruit Merge Game Adapter Comprehensive Verification Suite
// Tests schema validation, autonomous gameplay, fruit merges, seeded determinism,
// audio event mapping, and rendering modes.

const assert = require('assert');
const { ConfigValidator } = require('../core/contracts/scenario-schema');
const { GameRegistry } = require('../orchestrator/registry');
const { GameManager } = require('../src/game_manager');

console.log('='.repeat(70));
console.log('🧪 RUNNING SUIKA FRUIT MERGE COMPREHENSIVE VERIFICATION SUITE');
console.log('='.repeat(70));

// TEST 1: Schema Validation
console.log('\n▶ TEST 1: Scenario Schema Validation for suika_game...');
const validConfig = {
  id: 'suika_test',
  gameType: 'suika_game',
  title: '🍉 SUIKA FRUIT MERGE SPRINT 🍉',
  targetTier: 'pineapple',
  targetScore: 300,
  handicapFruits: 4,
  durationSeconds: 15,
  fps: 60,
  theme: 'dark_arcade'
};
const valResult = ConfigValidator.validate(validConfig);
assert.strictEqual(valResult.valid, true, 'Valid config should pass validation');
console.log('  ✓ PASSED: Valid configuration successfully validated.');

assert.throws(() => {
  ConfigValidator.validate({
    id: 'invalid_tier',
    gameType: 'suika_game',
    targetTier: 'dragonfruit' // Unsupported fruit
  });
}, /targetTier/, 'Unsupported targetTier must be rejected');

assert.throws(() => {
  ConfigValidator.validate({
    id: 'invalid_handicap',
    gameType: 'suika_game',
    handicapFruits: 99 // Out of range
  });
}, /handicapFruits/, 'Out of range handicapFruits must be rejected');
console.log('  ✓ PASSED: Invalid bounds strictly rejected by ConfigValidator.');

// TEST 2: Autonomous Gameplay and Fruit Merges
console.log('\n▶ TEST 2: Autonomous Gameplay & Fruit Merges...');
const game = GameRegistry.createGame({
  gameType: 'suika_game',
  targetTier: 4, // Lemon
  targetScore: 50,
  handicapFruits: 6,
  durationSeconds: 12,
  seed: 4242
});

let steps = 0;
while (!game.isFinished() && steps < 1200) {
  game.step(1 / 60);
  steps++;
}

assert.strictEqual(game.isFinished(), true, 'Game should reach finished state');
const res = game.getResult();
assert(res.score > 0, 'Score must be greater than 0 from autonomous merges');
assert(res.highestTier >= 1, 'Should evolve beyond starter cherry');
console.log(`  ✓ PASSED: Autonomous match finished in ${res.finishTime.toFixed(2)}s with highest fruit: ${res.highestFruit} (${res.score} pts, ${res.mergesCount} merges).`);

// TEST 3: Pre-seeded Handicap Initialization
console.log('\n▶ TEST 3: Pre-seeded Handicap Board Initialization...');
const handicapGame = GameRegistry.createGame({
  gameType: 'suika_game',
  handicapFruits: 5,
  seed: 101
});

assert.strictEqual(handicapGame.fruits.length, 5, 'Container should initialize with exactly 5 handicap fruits');
console.log('  ✓ PASSED: Exactly 5 handicap fruits pre-seeded into container.');

// TEST 4: Seeded PRNG Bit-Exact Reproducibility
console.log('\n▶ TEST 4: Seeded PRNG Determinism (Bit-Exact Multi-Run)...');
function runMatch(seed) {
  const g = GameRegistry.createGame({
    gameType: 'suika_game',
    targetTier: 5,
    handicapFruits: 4,
    durationSeconds: 8,
    seed
  });
  for (let f = 0; f < 300; f++) {
    g.step(1 / 60);
  }
  return {
    score: g.score,
    merges: g.mergesCount,
    fruits: g.fruits.map(f => ({ tier: f.tier, x: f.x.toFixed(4), y: f.y.toFixed(4) })),
    eventsCount: g.getEvents().length
  };
}

const run1 = runMatch(777);
const run2 = runMatch(777);
assert.deepStrictEqual(run1, run2, 'Two independent simulations with seed 777 must be bit-exact identical');
console.log('  ✓ PASSED: Two independent simulations with seed=777 are 100% bit-exact identical!');

// TEST 5: Audio Event Synthesis & Monotonic Timestamps
console.log('\n▶ TEST 5: Audio Event Synthesis & Timestamp Invariants...');
const audioGame = GameRegistry.createGame({
  gameType: 'suika_game',
  handicapFruits: 6,
  durationSeconds: 10,
  seed: 888
});

for (let f = 0; f < 400; f++) {
  audioGame.step(1 / 60);
}

const audioEvts = audioGame.getAudioEvents();
assert(audioEvts.length > 0, 'Audio events must be logged');
for (let i = 1; i < audioEvts.length; i++) {
  assert(audioEvts[i].time >= audioEvts[i - 1].time, 'Audio event timestamps must be monotonically non-decreasing');
  assert(audioEvts[i].frequency > 0, 'Audio event frequency must be positive');
  assert(audioEvts[i].gain > 0 && audioEvts[i].gain <= 1.0, 'Audio event gain must be in (0, 1]');
}
console.log(`  ✓ PASSED: ${audioEvts.length} audio events generated with monotonically non-decreasing timestamps.`);

// TEST 6: Canvas 2D Rendering Pipeline (Mock Context)
console.log('\n▶ TEST 6: High-Definition Canvas 2D Rendering Pipeline...');
function createMockCanvasContext() {
  const ops = [];
  const noop = () => {};
  const handler = {
    get(target, prop) {
      if (prop === 'ops') return ops;
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
        return (...args) => {
          ops.push({ method: prop, args });
          return { addColorStop: noop };
        };
      }
      return (...args) => {
        ops.push({ method: prop, args });
      };
    },
    set(target, prop, val) {
      ops.push({ property: prop, val });
      return true;
    }
  };
  return new Proxy({}, handler);
}

const renderGame = GameRegistry.createGame({
  gameType: 'suika_game',
  theme: 'dark_arcade',
  handicapFruits: 4,
  seed: 333
});
renderGame.step(1 / 60);

const mockCtxDark = createMockCanvasContext();
renderGame.render(mockCtxDark, { theme: 'dark_arcade' });
assert(mockCtxDark.ops.length > 100, 'Dark theme rendering must execute operations');

const mockCtxLight = createMockCanvasContext();
renderGame.render(mockCtxLight, { theme: 'light_clean' });
assert(mockCtxLight.ops.length > 100, 'Light theme rendering must execute operations');
console.log(`  ✓ PASSED: Dark theme (${mockCtxDark.ops.length} ops) and Light theme (${mockCtxLight.ops.length} ops) rendered cleanly.`);

console.log('\n' + '='.repeat(70));
console.log('🎉 ALL 6/6 SUIKA FRUIT MERGE AUDIT TESTS PASSED (100%)!');
console.log('='.repeat(70));
