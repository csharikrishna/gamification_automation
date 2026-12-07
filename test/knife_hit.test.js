// Test suite for Knife Hit GameAdapter Contract and Autonomous Simulation
const assert = require('assert');
const { KnifeHitBurstGame } = require('../games/knife-hit/game-adapter');
const { ConfigValidator } = require('../core/contracts/scenario-schema');

console.log('='.repeat(70));
console.log('🎯 KNIFE HIT ADAPTER CONTRACT & SIMULATION VERIFICATION');
console.log('='.repeat(70));

function createMockCtx() {
  const ops = [];
  const noop = () => {};
  const grad = { addColorStop: noop };

  const ctxProxy = new Proxy({}, {
    get(target, prop) {
      if (prop === 'canvas') return { width: 1080, height: 1920 };
      if (prop === 'createRadialGradient' || prop === 'createLinearGradient') {
        return (...args) => { ops.push({ method: prop, args }); return grad; };
      }
      return (...args) => {
        ops.push({ method: prop, args });
      };
    },
    set(target, prop, value) {
      ops.push({ set: prop, value });
      return true;
    }
  });

  return { ctx: ctxProxy, ops };
}

// ----------------------------------------------------------------------------
// Test 1: Schema Validation
// ----------------------------------------------------------------------------
console.log('\n▶ Test 1: ConfigValidator recognizes and validates knife_hit');
const validConfig = {
  scenarioVersion: '1.0.0',
  gameType: 'knife_hit',
  theme: 'dark_arcade',
  durationSeconds: 16.0,
  targetKnives: 12,
  hazardKnives: 3,
  spinProfile: 'wave',
  baseSpinSpeed: 2.0
};
const res1 = ConfigValidator.validate(validConfig);
assert.strictEqual(res1.valid, true, 'Config should be valid');
console.log('  ✔ ConfigValidator successfully validated knife_hit schema');

// ----------------------------------------------------------------------------
// Test 2: Universal GameAdapter Contract Methods
// ----------------------------------------------------------------------------
console.log('\n▶ Test 2: Constructor initializes all required GameAdapter properties');
const game = new KnifeHitBurstGame(validConfig, 9999);
assert.strictEqual(typeof game.update, 'function');
assert.strictEqual(typeof game.render, 'function');
assert.strictEqual(typeof game.reset, 'function');
assert.strictEqual(typeof game.getState, 'function');
assert.strictEqual(typeof game.isGameOver, 'function');
assert.strictEqual(typeof game.getScore, 'function');
assert.strictEqual(typeof game.getStats, 'function');
assert.strictEqual(typeof game.getAudioEvents, 'function');
assert.strictEqual(typeof game.destroy, 'function');

const st = game.getState();
assert.strictEqual(st.simTime, 0);
assert.strictEqual(st.knivesRemaining, 12);
assert.strictEqual(st.knivesLanded, 0);
assert.strictEqual(game.embeddedKnives.length, 3, 'Pre-seeded hazard knives should be 3');
console.log('  ✔ GameAdapter contract verified and pre-seeded hazard knives initialized');

// ----------------------------------------------------------------------------
// Test 3: Simulation Update & Kinematics
// ----------------------------------------------------------------------------
console.log('\n▶ Test 3: Simulation advances target angle and updates timers');
const dt = 1 / 60;
const angleBefore = game.targetAngle;
for (let i = 0; i < 60; i++) {
  game.update(dt);
}
assert.ok(game.simTime >= 0.99, 'simTime should reach ~1.0s');
assert.notStrictEqual(game.targetAngle, angleBefore, 'Target angle should rotate');
console.log(`  ✔ Target angle smoothly rotated from ${angleBefore.toFixed(2)} to ${game.targetAngle.toFixed(2)}`);

// ----------------------------------------------------------------------------
// Test 4: Autonomous Knife Throw & Embed Mechanics
// ----------------------------------------------------------------------------
console.log('\n▶ Test 4: Autonomous AI triggers knife throw and embeds blade into wood');
// Advance until first throw occurs and embeds
let threwKnife = false;
let landedKnife = false;
for (let i = 0; i < 300; i++) {
  game.update(dt);
  if (game.activeKnife) threwKnife = true;
  if (game.knivesLanded > 0) {
    landedKnife = true;
    break;
  }
}
assert.ok(threwKnife, 'Autonomous AI should launch a knife after State A');
assert.ok(landedKnife, 'Knife should travel upward and embed into target log');
assert.ok(game.score >= 10, 'Score should increase after embed');
assert.ok(game.audioEvents.length > 0, 'Audio events should be generated for whoosh and thud');
console.log(`  ✔ Knife landed! Landed: ${game.knivesLanded}, Score: ${game.score}, Audio events: ${game.audioEvents.length}`);

// ----------------------------------------------------------------------------
// Test 5: Determinism Across Seeded Runs
// ----------------------------------------------------------------------------
console.log('\n▶ Test 5: Seeded determinism produces bit-exact match results');
const gameA = new KnifeHitBurstGame(validConfig, 4242);
const gameB = new KnifeHitBurstGame(validConfig, 4242);

for (let i = 0; i < 240; i++) {
  gameA.update(dt);
  gameB.update(dt);
}

const stateA = gameA.getState();
const stateB = gameB.getState();

assert.strictEqual(stateA.simTime, stateB.simTime);
assert.strictEqual(stateA.score, stateB.score);
assert.strictEqual(stateA.knivesLanded, stateB.knivesLanded);
assert.strictEqual(stateA.targetAngle, stateB.targetAngle);
console.log('  ✔ Bit-exact determinism verified across two independent runs');

// ----------------------------------------------------------------------------
// Test 6: Canvas Rendering Execution (Dark & Light)
// ----------------------------------------------------------------------------
console.log('\n▶ Test 6: Canvas renderer executes State A, B, and C without error');
const { ctx: mockCtx } = createMockCtx();

// Render Dark Arcade
game.render(mockCtx, { theme: 'dark_arcade' });
// Render Light Clean
game.render(mockCtx, { theme: 'light_clean' });

// Force shatter victory
game.knivesLanded = game.totalKnives;
game._triggerShatterVictory();
assert.strictEqual(game.isFinished(), true);
assert.strictEqual(game.logShattered, true);
assert.ok(game.logChunks.length >= 8, 'Log should shatter into chunks');

// Render State C
game.render(mockCtx, { theme: 'dark_arcade' });
console.log('  ✔ All render states (A, B, C) executed smoothly without exception');

console.log('\n======================================================================');
console.log('🎉 ALL 6 KNIFE HIT ADAPTER TESTS PASSED (100%)');
console.log('======================================================================\n');
