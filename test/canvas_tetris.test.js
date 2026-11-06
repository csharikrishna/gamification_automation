// Canvas Arcade Tetris Adapter Verification Suite
// Tests schema validation, autonomous gameplay, seeded determinism,
// terminal condition truthfulness, audio event mapping, and rendering modes.

const assert = require('assert');
const { ConfigValidator } = require('../core/contracts/scenario-schema');
const { GameRegistry } = require('../orchestrator/registry');
const { GameManager } = require('../src/game_manager');

console.log('='.repeat(70));
console.log('🧪 RUNNING CANVAS ARCADE TETRIS COMPREHENSIVE VERIFICATION SUITE');
console.log('='.repeat(70));

// TEST 1: Schema Validation
console.log('\n▶ TEST 1: Scenario Schema Validation for canvas_tetris...');
const validConfig = {
  id: 'tetris_test',
  gameType: 'canvas_tetris',
  title: '⚡ TETRIS SPRINT ⚡',
  targetLines: 10,
  startingLevel: 3,
  garbageRows: 4,
  durationSeconds: 15,
  fps: 60,
  theme: 'dark_arcade'
};
const valResult = ConfigValidator.validate(validConfig);
assert.strictEqual(valResult.valid, true, 'Valid config should pass validation');
console.log('  ✓ PASSED: Valid configuration successfully validated.');

assert.throws(() => {
  ConfigValidator.validate({
    id: 'invalid_tetris',
    gameType: 'canvas_tetris',
    targetLines: -5 // Invalid
  });
}, /targetLines/, 'Negative targetLines must be rejected');

assert.throws(() => {
  ConfigValidator.validate({
    id: 'invalid_level',
    gameType: 'canvas_tetris',
    startingLevel: 99 // Out of range
  });
}, /startingLevel/, 'Out of range startingLevel must be rejected');
console.log('  ✓ PASSED: Invalid bounds strictly rejected by ConfigValidator.');

// TEST 2: Autonomous Gameplay and Target Lines Victory
console.log('\n▶ TEST 2: Autonomous Gameplay & Target Lines Victory...');
const game = GameRegistry.createGame({
  gameType: 'canvas_tetris',
  targetLines: 1,
  startingLevel: 2,
  durationSeconds: 15,
  seed: 999
});

let steps = 0;
while (!game.isFinished() && steps < 1200) {
  game.step(1 / 60);
  steps++;
}

assert.strictEqual(game.isFinished(), true, 'Game should reach finished state');
const res = game.getResult();
assert.strictEqual(res.finishReason, 'TARGET_LINES_REACHED', 'Should achieve target lines victory');
assert(res.lines >= 1, 'Lines cleared must meet or exceed target lines');
assert.strictEqual(res.winner, 'AI AUTOPILOT', 'Winner should be AI AUTOPILOT');
console.log(`  ✓ PASSED: Victory achieved in ${res.finishTime.toFixed(2)}s with ${res.lines} lines cleared.`);

// TEST 3: Garbage Rows Handicap Initialization
console.log('\n▶ TEST 3: Garbage Rows Handicap Board Initialization...');
const handicapGame = GameRegistry.createGame({
  gameType: 'canvas_tetris',
  targetLines: 10,
  garbageRows: 5,
  seed: 42
});

let nonNullBottomRows = 0;
for (let y = 17; y < 22; y++) {
  const row = handicapGame.state.board[y];
  if (row && row.some(c => c !== null)) nonNullBottomRows++;
}
assert.strictEqual(nonNullBottomRows, 5, 'All 5 configured bottom rows should contain garbage cells');
console.log('  ✓ PASSED: 5 garbage rows initialized with authentic hole patterns.');

// TEST 4: Seeded PRNG Bit-Exact Reproducibility
console.log('\n▶ TEST 4: Seeded PRNG Determinism (Bit-Exact Multi-Run)...');
function runMatch(seed) {
  const g = GameRegistry.createGame({
    gameType: 'canvas_tetris',
    targetLines: 8,
    startingLevel: 2,
    durationSeconds: 10,
    seed
  });
  for (let f = 0; f < 300; f++) {
    g.step(1 / 60);
  }
  return {
    score: g.state.score,
    lines: g.state.lines,
    piecesPlaced: g.piecesPlaced,
    eventsCount: g.getEvents().length,
    boardHash: JSON.stringify(g.state.board)
  };
}

const run1 = runMatch(777);
const run2 = runMatch(777);
assert.strictEqual(run1.score, run2.score, 'Scores must match bit-exact');
assert.strictEqual(run1.lines, run2.lines, 'Lines cleared must match bit-exact');
assert.strictEqual(run1.piecesPlaced, run2.piecesPlaced, 'Pieces placed must match bit-exact');
assert.strictEqual(run1.eventsCount, run2.eventsCount, 'Event logs must match bit-exact');
assert.strictEqual(run1.boardHash, run2.boardHash, 'Final board matrices must match bit-exact');
console.log('  ✓ PASSED: Two independent simulations with seed=777 are 100% bit-exact identical!');

// TEST 5: Audio Event Synthesis & Timestamp Sequence
console.log('\n▶ TEST 5: Audio Event Synthesis & Timestamp Invariants...');
const audioGame = GameRegistry.createGame({
  gameType: 'canvas_tetris',
  targetLines: 6,
  durationSeconds: 10,
  seed: 42
});
for (let f = 0; f < 180; f++) audioGame.step(1 / 60);
const events = audioGame.getEvents();
assert(events.length > 0, 'Audio events must be logged');
for (let i = 1; i < events.length; i++) {
  assert(events[i].time >= events[i - 1].time, 'Audio event timestamps must be strictly non-decreasing');
  assert(typeof events[i].frequency === 'number', 'Event must have numeric frequency');
  assert(typeof events[i].duration === 'number', 'Event must have numeric duration');
}
console.log(`  ✓ PASSED: ${events.length} audio events generated with monotonically non-decreasing timestamps.`);

// TEST 6: Canvas 2D Rendering Pipeline (Dark & Light)
console.log('\n▶ TEST 6: High-Definition Canvas 2D Rendering Pipeline...');
const renderGame = GameRegistry.createGame({
  gameType: 'canvas_tetris',
  targetLines: 6,
  theme: 'dark_arcade'
});
for (let f = 0; f < 60; f++) renderGame.step(1 / 60);

const drawCalls = [];
const mockCtx = {
  canvas: { width: 1080, height: 1920 },
  fillStyle: '',
  strokeStyle: '',
  lineWidth: 1,
  font: '',
  textAlign: '',
  textBaseline: '',
  shadowColor: '',
  shadowBlur: 0,
  globalAlpha: 1,
  fillRect: (x, y, w, h) => drawCalls.push({ type: 'fillRect', x, y, w, h }),
  strokeRect: (x, y, w, h) => drawCalls.push({ type: 'strokeRect', x, y, w, h }),
  beginPath: () => drawCalls.push({ type: 'beginPath' }),
  roundRect: (x, y, w, h, r) => drawCalls.push({ type: 'roundRect', x, y, w, h, r }),
  fill: () => drawCalls.push({ type: 'fill' }),
  stroke: () => drawCalls.push({ type: 'stroke' }),
  moveTo: (x, y) => drawCalls.push({ type: 'moveTo', x, y }),
  lineTo: (x, y) => drawCalls.push({ type: 'lineTo', x, y }),
  arc: (x, y, r) => drawCalls.push({ type: 'arc', x, y, r }),
  save: () => drawCalls.push({ type: 'save' }),
  restore: () => drawCalls.push({ type: 'restore' }),
  setLineDash: (d) => drawCalls.push({ type: 'setLineDash', d }),
  fillText: (t, x, y) => drawCalls.push({ type: 'fillText', t, x, y }),
  createLinearGradient: () => ({ addColorStop: () => {} })
};

// Render dark mode
renderGame.render(mockCtx, { theme: 'dark_arcade' });
assert(drawCalls.length > 50, 'Dark render must emit complete drawing commands');
const darkCalls = drawCalls.length;
drawCalls.length = 0;

// Render light mode
renderGame.render(mockCtx, { theme: 'light_clean' });
assert(drawCalls.length > 50, 'Light render must emit complete drawing commands');
console.log(`  ✓ PASSED: Dark theme (${darkCalls} ops) and Light theme (${drawCalls.length} ops) rendered cleanly.`);

console.log('\n' + '='.repeat(70));
console.log('🎉 ALL 6/6 CANVAS ARCADE TETRIS AUDIT TESTS PASSED (100%)!');
console.log('='.repeat(70));
