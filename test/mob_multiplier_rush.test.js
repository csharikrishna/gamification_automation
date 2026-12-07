// Test suite for Mob Multiplier Rush GameAdapter Contract and Simulation
const assert = require('assert');
const { MobMultiplierRushGame } = require('../games/mob-multiplier-rush/game-adapter');
const { ConfigValidator } = require('../core/contracts/scenario-schema');

console.log('='.repeat(70));
console.log('🚀 MOB MULTIPLIER RUSH CONTRACT & SIMULATION VERIFICATION');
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
console.log('\n▶ Test 1: ConfigValidator recognizes and validates mob_multiplier_rush');
const validConfig = {
  scenarioVersion: '1.0.0',
  gameType: 'mob_multiplier_rush',
  theme: 'dark_arcade',
  durationSeconds: 15.0,
  vaultHp: 500,
  gameSpecific: {
    vaultHp: 500,
    fireInterval: 0.12,
    ballSpeed: 880
  }
};
const res1 = ConfigValidator.validate(validConfig);
assert.strictEqual(res1.valid, true, 'Config should be valid');
console.log('  ✔ ConfigValidator successfully validated mob_multiplier_rush schema');

// ----------------------------------------------------------------------------
// Test 2: Universal GameAdapter Contract Methods
// ----------------------------------------------------------------------------
console.log('\n▶ Test 2: Constructor initializes all required GameAdapter properties');
const game = new MobMultiplierRushGame(validConfig, 4242);
assert.strictEqual(typeof game.step, 'function');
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
assert.strictEqual(st.vaultHp, 500);
assert.strictEqual(st.swarmSize, 0);
console.log('  ✔ GameAdapter contract verified and state initialized');

// ----------------------------------------------------------------------------
// Test 3: Simulation Update & Cannon Firing
// ----------------------------------------------------------------------------
console.log('\n▶ Test 3: Simulation advances clock and spawns balls after State A');
const dt = 1 / 60;
for (let i = 0; i < 120; i++) {
  game.update(dt);
}
assert.ok(game.simTime >= 1.95, 'simTime should reach ~2.0s');
assert.ok(game.playerBalls.length > 0, 'Cannon should fire balls into track');
console.log(`  ✔ Balls spawned: ${game.playerBalls.length}, SimTime: ${game.simTime.toFixed(2)}s`);

// ----------------------------------------------------------------------------
// Test 4: Gate Multiplication
// ----------------------------------------------------------------------------
console.log('\n▶ Test 4: Balls passing through gate rows trigger multiplication');
const countBefore = game.playerBalls.length;
for (let i = 0; i < 180; i++) {
  game.update(dt);
}
assert.ok(game.gatesCrossed > 0, 'Swarm should cross multiplier gates');
assert.ok(game.score > 0, 'Score should increase after gate multiplication');
assert.ok(game.audioEvents.length > 0, 'Procedural audio events emitted');
console.log(`  ✔ Gates crossed: ${game.gatesCrossed}, Score: ${game.score}, Active Swarm: ${game.playerBalls.length}`);

// ----------------------------------------------------------------------------
// Test 5: Seeded PRNG Determinism
// ----------------------------------------------------------------------------
console.log('\n▶ Test 5: Seeded determinism produces bit-exact match outcomes');
const gameA = new MobMultiplierRushGame(validConfig, 8888);
const gameB = new MobMultiplierRushGame(validConfig, 8888);

for (let i = 0; i < 240; i++) {
  gameA.update(dt);
  gameB.update(dt);
}

const stateA = gameA.getState();
const stateB = gameB.getState();

assert.strictEqual(stateA.simTime, stateB.simTime);
assert.strictEqual(stateA.score, stateB.score);
assert.strictEqual(stateA.swarmSize, stateB.swarmSize);
assert.strictEqual(stateA.vaultHp, stateB.vaultHp);
console.log('  ✔ Bit-exact determinism verified across independent runs');

// ----------------------------------------------------------------------------
// Test 6: Canvas Rendering Execution (Dark & Light) & Vault Demolition
// ----------------------------------------------------------------------------
console.log('\n▶ Test 6: Canvas renderer executes State A, B, and C without error');
const { ctx: mockCtx } = createMockCtx();

// Render Dark Arcade
game.render(mockCtx, { theme: 'dark_arcade' });
// Render Light Clean
game.render(mockCtx, { theme: 'light_clean' });

// Force Vault demolition
game.vaultHp = 0;
game._triggerVaultDemolitionVictory();
assert.strictEqual(game.finished, true);
assert.strictEqual(game.vaultDestroyed, true);
assert.ok(game.vaultChunks.length >= 10, 'Vault should fracture into debris chunks');

// Render State C
game.render(mockCtx, { theme: 'dark_arcade' });
console.log('  ✔ All render states (A, B, C) executed smoothly without error');

console.log('\n======================================================================');
console.log('🎉 ALL 6 MOB MULTIPLIER RUSH TESTS PASSED (100%)');
console.log('======================================================================\n');
