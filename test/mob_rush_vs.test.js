// Verification for Mob Multiplier Rush V2: Dual Track VS Showdown ("Can 1 Ball Beat 10,000?")
const assert = require('assert');
const { MobMultiplierRushGame } = require('../games/mob-control/game-adapter');

console.log('='.repeat(70));
console.log('⚡ MOB MULTIPLIER RUSH V2: VS SHOWDOWN CONTRACT VERIFICATION');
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

const vsConfig = {
  scenarioVersion: '1.0.0',
  gameType: 'mob_multiplier_rush',
  mode: 'vs_race',
  theme: 'dark_arcade',
  durationSeconds: 16.0,
  gameSpecific: {
    mode: 'vs_race',
    floors: 10,
    leftMultiplier: 4,
    rightInitial: 10000,
    rightPerFloor: 1000
  }
};

// Test 1: Initialization
console.log('\n▶ Test 1: Constructor initializes Dual-Track VS Mode structures');
const game = new MobMultiplierRushGame(vsConfig, 1337);
assert.strictEqual(game.isVs, true, 'isVs should be true');
assert.strictEqual(game.floorCount, 10, 'Should have 10 floors');
assert.strictEqual(game.leftMilestones.length, 10, 'Should have 10 left milestones');
assert.strictEqual(game.rightMilestones.length, 10, 'Should have 10 right milestones');
assert.strictEqual(game.leftMilestones[9], 1048576, 'Floor 10 milestone should be 1,048,576');
console.log('  ✔ VS mode initialized: 10 floors, exponential x4 scaling verified');

// Test 2: Simulation progression & Floor breaches
console.log('\n▶ Test 2: Simulating full match progression (16.0s)');
const dt = 1 / 60;
const totalSteps = Math.ceil(16.0 / dt);
for (let s = 0; s < totalSteps; s++) {
  game.update(dt);
}
assert.ok(game.simTime >= 15.0, 'Sim time should reach finish');
assert.ok(game.finished, 'Match should complete');
assert.ok(game.leftFloorBreached[9], 'Floor 10 should be breached');
assert.strictEqual(game.leftTrack.ballCount, 1048576, 'Left side should hit 1,048,576 balls');
assert.ok(game.leftTrack.ballCount > game.rightTrack.ballCount, 'Exponential should overtake Linear');
console.log(`  ✔ Outcome verified: Left=${game.leftTrack.ballCount.toLocaleString()} vs Right=${game.rightTrack.ballCount.toLocaleString()}`);
console.log(`  ✔ Winner: ${game.winner.name}, Finish Reason: ${game.finishReason}`);

// Test 3: Audio events emitted
console.log('\n▶ Test 3: Audio event pipeline during VS match');
const audioEvents = game.getAudioEvents();
assert.ok(audioEvents.length >= 20, 'Should emit multiple floor chimes and finish fanfare');
const gateChimes = audioEvents.filter(e => e.type === 'gate');
assert.ok(gateChimes.length >= 10, 'Should emit gate chimes for all 10 floors');
console.log(`  ✔ Emitted ${audioEvents.length} audio events (${gateChimes.length} floor chimes)`);

// Test 4: Mock Canvas Rendering
console.log('\n▶ Test 4: Canvas rendering across all phases (State A, State B, State C)');
const { ctx, ops } = createMockCtx();
game.render(ctx);
assert.ok(ops.length > 50, 'Render should execute canvas drawing operations');
console.log(`  ✔ Canvas renderer executed cleanly with ${ops.length} drawing calls`);

console.log('\n' + '='.repeat(70));
console.log('🎉 ALL MOB MULTIPLIER RUSH V2 VS TESTS PASSED (100%)');
console.log('='.repeat(70));
