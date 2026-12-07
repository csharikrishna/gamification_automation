// Mob Multiplier Rush — VS race ("Can 1 ball beat 400?") verification.
// The race is a real simulation, so these tests check that what the viewer sees is real:
// every counted ball exists, every ball is explained by a gate it passed, nothing leaves the lane,
// and the outcome is reproducible from the seed.
const assert = require('assert');
const path = require('path');
const { MobMultiplierRushGame } = require('../games/mob-multiplier-rush/game-adapter');

console.log('='.repeat(70));
console.log('MOB MULTIPLIER RUSH · VS PHYSICS RACE VERIFICATION');
console.log('='.repeat(70));

function createMockCtx() {
  const ops = [];
  const grad = { addColorStop: () => {} };
  const ctx = new Proxy({}, {
    get(target, prop) {
      if (prop === 'canvas') return { width: 1080, height: 1920 };
      if (prop === 'createRadialGradient' || prop === 'createLinearGradient') return () => grad;
      if (prop === 'measureText') return (t) => ({ width: String(t).length * 12 });
      return (...args) => { ops.push({ method: prop, args }); };
    },
    set(target, prop, value) { ops.push({ set: prop, value }); return true; }
  });
  return { ctx, ops };
}

const config = require(path.join(__dirname, '../configs/mob_rush_vs_showdown.json'));
const fresh = () => JSON.parse(JSON.stringify(config));
const dt = 1 / 60;
const frames = Math.ceil(config.durationSeconds * 60);

// Test 1: starting state is physically settled and matches the question
console.log('\n▶ Test 1: Start state');
const game = new MobMultiplierRushGame(fresh(), config.seed);
const [left, right] = game.vsLanes;
assert.strictEqual(game.isVs, true);
assert.strictEqual(left.balls.length, config.gameSpecific.leftStart);
assert.strictEqual(right.balls.length, config.gameSpecific.rightStart);
for (const lane of game.vsLanes) {
  for (let i = 0; i < lane.balls.length; i++) {
    for (let j = i + 1; j < lane.balls.length; j++) {
      const a = lane.balls[i], b = lane.balls[j];
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= a.r + b.r - 0.01, 'hopper balls must not overlap at frame 0');
    }
  }
}
console.log(`  ✔ ${left.balls.length} vs ${right.balls.length} balls resting on the trapdoors, no overlaps`);

// Test 2: full race — counters are honest, nothing escapes, trapdoor holds until drop
console.log('\n▶ Test 2: Full race integrity');
let checks = 0;
for (let f = 0; f < frames; f++) {
  game.update(dt);
  assert.strictEqual(game.leftTrack.ballCount, left.balls.length, 'left counter must equal simulated balls');
  assert.strictEqual(game.rightTrack.ballCount, right.balls.length, 'right counter must equal simulated balls');
  if (f % 10 === 0) {
    for (const lane of game.vsLanes) {
      for (const b of lane.balls) {
        assert.ok(b.x >= lane.x0 + b.r - 0.01 && b.x <= lane.x1 - b.r + 0.01, `ball ${b.id} left its lane (x=${b.x.toFixed(2)})`);
        assert.ok(b.y <= 1800 - b.r + 0.01, `ball ${b.id} fell through the floor`);
        if (game.vsClock < game.vsDropTime) assert.ok(b.y <= 450 - b.r + 0.01, 'ball passed the closed trapdoor');
        checks++;
      }
    }
  }
}
assert.ok(game.finished, 'race must finish');
assert.strictEqual(game.finishReason, 'RACE_DECIDED');
assert.ok(left.balls.every(b => b.y > 1250) && right.balls.every(b => b.y > 1250), 'all balls past the last gate when decided');
assert.ok(!left.capped && !right.capped, 'ball cap must never silently stop multiplication');
console.log(`  ✔ ${checks.toLocaleString()} containment checks · counters equal simulated balls every frame`);

// Test 3: every ball is explained by the gates it passed
console.log('\n▶ Test 3: Gate accounting');
const leftExpected = left.start + left.gates.reduce((s, g) => s + (g.op === '×' ? g.hits * (g.val - 1) : 0), 0);
const rightExpected = right.start + right.gates.reduce((s, g) => s + (g.op === '+' && g.fired ? g.val : 0), 0);
assert.strictEqual(left.balls.length, leftExpected, 'left total = start + Σ hits × (k − 1)');
assert.strictEqual(right.balls.length, rightExpected, 'right total = start + Σ fired gates');
const missed = left.gates.map(g => g.hits);
assert.ok(missed.some((h, i) => i > 0 && h < missed[i - 1] * left.gates[i - 1].val), 'partial gates: some balls must miss');
console.log(`  ✔ left ${left.balls.length} = 1 + Σ hits×(k−1) [hits ${missed.join(', ')}] · right ${right.balls.length} = 400 + fired gates`);

// Test 4: published seed — the underdog wins narrowly with a late overtake
console.log('\n▶ Test 4: Published seed outcome');
assert.strictEqual(game.winner.side, 'left', 'configured seed is the 1-ball comeback');
const overtake = game.leadHistory.find(h => h.leader === 'left');
assert.ok(overtake && overtake.time > game.finishTime * 0.8, 'overtake should come late in the race');
assert.ok(game.winner.margin / right.balls.length < 0.05, 'margin should be tight');
console.log(`  ✔ ${game.winner.leftFinal} vs ${game.winner.rightFinal} · overtake at ${overtake.time.toFixed(2)}s · decided at ${game.finishTime.toFixed(2)}s`);

// Test 5: determinism — seeded replay and rendering never change the race
console.log('\n▶ Test 5: Determinism (seeded replay, headless == rendered)');
function run(render) {
  const g = new MobMultiplierRushGame(fresh(), config.seed);
  const { ctx } = createMockCtx();
  for (let f = 0; f < frames; f++) { g.update(dt); if (render && f % 3 === 0) g.render(ctx, { theme: 'dark_arcade' }); }
  return JSON.stringify([g.getResult(), g.vsLanes.map(l => l.balls.map(b => [b.x.toFixed(5), b.y.toFixed(5)]))]);
}
const headless = run(false);
assert.strictEqual(run(false), headless, 'same seed must reproduce bit-exactly');
assert.strictEqual(run(true), headless, 'rendering must not change the race');
console.log('  ✔ bit-exact replay; rendered run identical to headless run');

// Test 6: rendering — both themes, no emoji, labels match the simulation
console.log('\n▶ Test 6: Rendering');
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/u;
for (const theme of ['dark_arcade', 'light_clean']) {
  const { ctx, ops } = createMockCtx();
  game.render(ctx, { theme });
  const texts = ops.filter(o => o.method === 'fillText').map(o => String(o.args[0]));
  assert.ok(texts.length > 0);
  for (const t of texts) assert.ok(!EMOJI.test(t), `emoji drawn on screen: "${t}"`);
  assert.ok(texts.includes(left.balls.length.toLocaleString()), 'left counter drawn from simulation');
  assert.ok(texts.includes(right.balls.length.toLocaleString()), 'right counter drawn from simulation');
  for (const g of [...left.gates, ...right.gates]) assert.ok(texts.includes(`${g.op}${g.val.toLocaleString()}`), 'gate label drawn');
  console.log(`  ✔ ${theme}: ${ops.length} draw ops · ${texts.length} text items · no emoji`);
}

// Test 7: audio events exist for the mixer
console.log('\n▶ Test 7: Audio events');
const audio = game.getAudioEvents();
assert.ok(audio.some(e => e.type === 'gate') && audio.some(e => e.type === 'multiplication') && audio.some(e => e.type === 'finish'));
assert.ok(audio.length < 2000, 'audio events are throttled');
console.log(`  ✔ ${audio.length} audio events`);

console.log('\n' + '='.repeat(70));
console.log('ALL MOB MULTIPLIER RUSH VS TESTS PASSED');
console.log('='.repeat(70));
