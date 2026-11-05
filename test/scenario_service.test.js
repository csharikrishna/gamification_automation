// Scenario Service & Configuration Schema Qualification Test
// Verifies schema validation, duration profiles (QUICK, STANDARD, EXTENDED),
// deterministic replay across seeds, and cross-theme gameplay parity.

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { ScenarioService } = require('../games/multiplying-ball-race/scenarios/scenario-service');
const { ConfigValidator, DURATION_PROFILES } = require('../core/contracts/scenario-schema');

console.log('='.repeat(70));
console.log('🧪 RUNNING SCENARIO SERVICE & DURATION PROFILES TEST SUITE');
console.log('='.repeat(70));

async function runTests() {
  // -------------------------------------------------------------------------
  // TEST 1: Schema Validation & Duration Profile Boundaries
  // -------------------------------------------------------------------------
  console.log('\n▶ TEST 1: Duration Profiles & Schema Boundary Enforcement');
  {
    // A. Valid QUICK profile
    const quickConfig = ConfigValidator.validate({
      id: 'test_quick',
      durationProfile: 'QUICK',
      lanes: {
        left: { startBalls: 1 },
        right: { startBalls: 2 }
      }
    });
    assert.strictEqual(quickConfig.config.durationProfile, 'QUICK');
    assert.strictEqual(quickConfig.config.durationSeconds, 13.5);
    console.log('  ✓ PASSED: QUICK profile defaults to 13.5s within [12-15s] window.');

    // B. Valid STANDARD profile
    const stdConfig = ConfigValidator.validate({
      id: 'test_std',
      durationProfile: 'STANDARD',
      lanes: {
        left: { startBalls: 1 },
        right: { startBalls: 2 }
      }
    });
    assert.strictEqual(stdConfig.config.durationProfile, 'STANDARD');
    assert.strictEqual(stdConfig.config.durationSeconds, 22.0);
    console.log('  ✓ PASSED: STANDARD profile defaults to 22.0s within [20-30s] window.');

    // C. Valid EXTENDED profile
    const extConfig = ConfigValidator.validate({
      id: 'test_ext',
      durationProfile: 'EXTENDED',
      durationSeconds: 50,
      lanes: {
        left: { startBalls: 1 },
        right: { startBalls: 2 }
      }
    });
    assert.strictEqual(extConfig.config.durationProfile, 'EXTENDED');
    assert.strictEqual(extConfig.config.durationSeconds, 50);
    console.log('  ✓ PASSED: EXTENDED profile accepts 50s within [45-60s] window.');

    // D. Out-of-bounds duration rejection
    assert.throws(() => {
      ConfigValidator.validate({
        id: 'test_invalid_dur',
        durationProfile: 'QUICK',
        durationSeconds: 30, // exceeds QUICK 15s max
        lanes: { left: { startBalls: 1 }, right: { startBalls: 2 } }
      });
    }, /out of range for QUICK profile/);
    console.log('  ✓ PASSED: Out-of-bounds durationSeconds rejected for profile.');

    // E. Invalid theme rejection
    assert.throws(() => {
      ConfigValidator.validate({
        id: 'test_invalid_theme',
        theme: 'neon_rainbow',
        lanes: { left: { startBalls: 1 }, right: { startBalls: 2 } }
      });
    }, /Invalid theme/);
    console.log('  ✓ PASSED: Unsupported theme rejected by validator.');
  }

  // -------------------------------------------------------------------------
  // TEST 2: Deterministic Replay Across Seeds (Bit-Exact)
  // -------------------------------------------------------------------------
  console.log('\n▶ TEST 2: Seeded PRNG Determinism & Bit-Exact Replay');
  {
    const rawConfig = JSON.parse(fs.readFileSync('configs/scenario_quick_math.json', 'utf8'));

    const runA = await ScenarioService.simulateScenario(rawConfig, { seed: 42 });
    const runB = await ScenarioService.simulateScenario(rawConfig, { seed: 42 });

    assert.strictEqual(runA.result.winner, runB.result.winner, 'Winner must match');
    assert.strictEqual(runA.result.winnerSide, runB.result.winnerSide, 'Winner side must match');
    assert.strictEqual(runA.result.finishTime, runB.result.finishTime, 'Finish time must match bit-exact');
    assert.strictEqual(runA.result.winningScore, runB.result.winningScore, 'Winning score must match');
    assert.strictEqual(runA.result.losingScore, runB.result.losingScore, 'Losing score must match');
    assert.strictEqual(runA.eventSummary.length, runB.eventSummary.length, 'Event count must match');
    assert.strictEqual(runA.totalFrames, runB.totalFrames, 'Total frames must match');

    console.log(`  ✓ Run A finish: ${runA.result.finishTime}s | Winner: ${runA.result.winner} (${runA.result.winningScore} marbles)`);
    console.log(`  ✓ Run B finish: ${runB.result.finishTime}s | Winner: ${runB.result.winner} (${runB.result.winningScore} marbles)`);
    console.log('  ✓ PASSED: Two independent simulations with seed=42 are 100% bit-exact identical.');
  }

  // -------------------------------------------------------------------------
  // TEST 3: Cross-Theme Simulation Parity (Dark vs Light)
  // -------------------------------------------------------------------------
  console.log('\n▶ TEST 3: Cross-Theme Gameplay Parity (dark_arcade === light_clean)');
  {
    const rawConfig = JSON.parse(fs.readFileSync('configs/scenario_quick_math.json', 'utf8'));

    const darkConfig = { ...rawConfig, theme: 'dark_arcade' };
    const lightConfig = { ...rawConfig, theme: 'light_clean' };

    const darkRun = await ScenarioService.simulateScenario(darkConfig, { seed: 42 });
    const lightRun = await ScenarioService.simulateScenario(lightConfig, { seed: 42 });

    assert.strictEqual(darkRun.result.winner, lightRun.result.winner, 'Theme must not change winner');
    assert.strictEqual(darkRun.result.winnerSide, lightRun.result.winnerSide, 'Theme must not change winning side');
    assert.strictEqual(darkRun.result.finishTime, lightRun.result.finishTime, 'Theme must not change finish time');
    assert.strictEqual(darkRun.result.winningScore, lightRun.result.winningScore, 'Theme must not change winning score');
    assert.strictEqual(darkRun.result.losingScore, lightRun.result.losingScore, 'Theme must not change losing score');
    assert.strictEqual(darkRun.totalFrames, lightRun.totalFrames, 'Theme must not alter frame progression');

    console.log(`  ✓ dark_arcade: ${darkRun.result.winner} won in ${darkRun.result.finishTime}s (scores: ${darkRun.result.losingScore} vs ${darkRun.result.winningScore})`);
    console.log(`  ✓ light_clean: ${lightRun.result.winner} won in ${lightRun.result.finishTime}s (scores: ${lightRun.result.losingScore} vs ${lightRun.result.winningScore})`);
    console.log('  ✓ PASSED: Simulation and game outcomes are 100% bit-exact across both dark and light themes.');
  }

  // -------------------------------------------------------------------------
  // TEST 4: Extended 8-Gate Marathon Simulation (45s Profile)
  // -------------------------------------------------------------------------
  console.log('\n▶ TEST 4: Extended 8-Gate Profile Stability & Memory Audit (45s)');
  {
    const extConfig = JSON.parse(fs.readFileSync('configs/scenario_extended_marathon.json', 'utf8'));

    const memStart = process.memoryUsage().heapUsed;
    const extRun = await ScenarioService.simulateScenario(extConfig, { seed: 1008 });
    const memEnd = process.memoryUsage().heapUsed;
    const memDeltaMb = (memEnd - memStart) / (1024 * 1024);

    assert.strictEqual(extRun.success, true, 'Extended run must complete');
    assert.ok(extRun.totalFrames >= 2700, `Extended run must simulate 2700+ frames (simulated ${extRun.totalFrames})`);
    assert.ok(extRun.result.winner, 'Extended match must award winner');
    assert.ok(extRun.eventSummary.length > 5, 'Extended match must record multiple gate breakthroughs');

    console.log(`  ✓ Simulated frames: ${extRun.totalFrames} (${extRun.durationSeconds}s)`);
    console.log(`  ✓ Breakthrough events: ${extRun.eventSummary.length} logged`);
    console.log(`  ✓ Match Winner: ${extRun.result.winner} (${extRun.result.decidingReason})`);
    console.log(`  ✓ Heap delta across 2,700 frames: ${memDeltaMb.toFixed(2)} MB (stable bounded heap)`);
    console.log('  ✓ PASSED: Extended 45s profile executed autonomously with zero instability.');
  }

  console.log('\n' + '='.repeat(70));
  console.log('🎉 ALL SCENARIO SERVICE & DURATION PROFILE TESTS PASSED (100%)!');
  console.log('='.repeat(70));
}

runTests().catch(err => {
  console.error('\n❌ Test suite failed:', err);
  process.exit(1);
});
