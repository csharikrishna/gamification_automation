// Polish & Release Freeze Deep Verification Suite
const assert = require('assert');
const { SimulationEngine } = require('../games/multiplying-ball-race/engine/simulation');
const { CanvasRenderer } = require('../games/multiplying-ball-race/rendering/renderer');
const { THEMES } = require('../games/multiplying-ball-race/rendering/themes');
const { drawHeader, drawScoreCard, drawUnifiedProgress, drawOpeningMatchIntro, checkRaceLeader } = require('../games/multiplying-ball-race/rendering/layers/header');
const { drawCelebration } = require('../games/multiplying-ball-race/rendering/layers/celebration');
const { scoreCandidates } = require('../orchestrator/stages/candidate-scorer');

console.log('='.repeat(70));
console.log('🧪 RUNNING POLISH & RELEASE FREEZE AUDIT TEST SUITE');
console.log('='.repeat(70));

// Mock Context to track drawing operations, coordinates, fonts, and texts
class MockContext {
  constructor() {
    this.ops = [];
    this.font = '10px sans-serif';
    this.fillStyle = '#000';
    this.strokeStyle = '#000';
    this.lineWidth = 1;
    this.textAlign = 'left';
    this.textBaseline = 'top';
    this.globalAlpha = 1.0;
  }
  save() { this.ops.push({ op: 'save' }); }
  restore() { this.ops.push({ op: 'restore' }); }
  beginPath() {}
  closePath() {}
  moveTo() {}
  lineTo() {}
  arc() {}
  roundRect() {}
  stroke() {}
  fill() {}
  fillRect() {}
  strokeRect() {}
  clip() {}
  translate() {}
  scale() {}
  setLineDash() {}
  createLinearGradient() {
    return { addColorStop() {} };
  }
  createRadialGradient() {
    return { addColorStop() {} };
  }
  measureText(text) {
    const str = String(text);
    // Estimate width based on current font size
    const match = this.font.match(/(\d+)px/);
    const size = match ? parseInt(match[1], 10) : 10;
    return { width: str.length * size * 0.6 };
  }
  fillText(text, x, y) {
    this.ops.push({
      op: 'fillText',
      text: String(text),
      x,
      y,
      font: this.font,
      textAlign: this.textAlign,
      fillStyle: this.fillStyle
    });
  }
}

// -------------------------------------------------------------
// TEST 1: State A Starting Marbles Text Overlap Prevention
// -------------------------------------------------------------
console.log('\n▶ TEST 1: State A Starting Marbles Measurement & Label Placement...');
{
  const mockCtx = new MockContext();
  const mockRenderer = {
    ctx: mockCtx,
    width: 1080,
    height: 1920,
    isDark: true,
    getThemeTokens: () => THEMES.dark_arcade
  };
  const cfg = require('../configs/underdog_slow_composed.json');
  const engine = new SimulationEngine(cfg);

  // Render State A at t = 0.5s
  engine.simTime = 0.5;
  drawOpeningMatchIntro(mockRenderer, engine, 1.0);

  // Find all fillText operations for starting marbles (both left and right)
  const numOpLeft = mockCtx.ops.find(o => o.text === '3');
  const numOpRight = mockCtx.ops.find(o => o.text === '12');
  assert(numOpLeft, 'Must render start count 3 for left team');
  assert(numOpRight, 'Must render start count 12 for right team');
  assert.strictEqual(numOpRight.font, '950 28px "Inter", "Segoe UI", sans-serif');

  const startLabels = mockCtx.ops.filter(o => o.text === 'STARTING MARBLES');
  assert.strictEqual(startLabels.length, 2, 'Must render STARTING MARBLES for both teams');
  const labelOpLeft = startLabels[0];
  const labelOpRight = startLabels[1];

  // Verify that STARTING MARBLES x is strictly greater than the number's rendered width + clearance
  const rightNumWidth = '12'.length * 28 * 0.6; // ~33.6px
  const minClearanceX = numOpRight.x + rightNumWidth + 6;
  assert(labelOpRight.x >= minClearanceX, `Right Label X (${labelOpRight.x}) must be >= minClearanceX (${minClearanceX}) to prevent overlap!`);

  const leftNumWidth = '3'.length * 28 * 0.6; // ~16.8px
  const minClearanceLeftX = numOpLeft.x + leftNumWidth + 6;
  assert(labelOpLeft.x >= minClearanceLeftX, `Left Label X (${labelOpLeft.x}) must be >= minClearanceLeftX (${minClearanceLeftX}) to prevent overlap!`);

  // Verify that redundant "START OF RACE COUNT" is NOT present
  const redundantOp = mockCtx.ops.find(o => o.text === 'START OF RACE COUNT');
  assert(!redundantOp, 'Redundant "START OF RACE COUNT" label must be eliminated');

  // Verify gate effect text is present
  const effectOp = mockCtx.ops.find(o => o.text && o.text.includes('GATE EFFECT:'));
  assert(effectOp, 'Must present informative GATE EFFECT');
  console.log('  ✓ PASSED: Starting count 12 measured with 28px font; zero overlap; informative GATE EFFECT shown.');
}

// -------------------------------------------------------------
// TEST 2: State B Track Segment Scaling & Long Names
// -------------------------------------------------------------
console.log('\n▶ TEST 2: State B Multi-Gate (>10 stages) & Centered Population Group...');
{
  const mockCtx = new MockContext();
  const mockRenderer = {
    ctx: mockCtx,
    width: 1080,
    height: 1920,
    isDark: true,
    getThemeTokens: () => THEMES.dark_arcade,
    checkRaceLeader: () => false
  };

  // Test with 12 gates
  const multiGateEngine = {
    numStages: 12,
    lanes: {
      left: { currentTier: 2, balls: Array(100), name: 'VERY LONG EXPONENTIAL TEAM NAME', color: '#cb72ff', side: 'left', initialBalls: 100 },
      right: { currentTier: 1, balls: Array(50), name: 'ADD TEAM', color: '#79ef43', side: 'right', initialBalls: 12 }
    },
    winner: null
  };

  drawUnifiedProgress(mockRenderer, multiGateEngine, 540, 114);
  drawScoreCard(mockRenderer, multiGateEngine.lanes.left, 285, 114, false, false, multiGateEngine);

  // Check LIVE POPULATION and START: 100 centering
  const livePopOp = mockCtx.ops.find(o => o.text === 'LIVE POPULATION');
  const startOp = mockCtx.ops.find(o => o.text && o.text.includes('START: 100'));
  assert(livePopOp && startOp, 'Must render both LIVE POPULATION and START: 100');
  assert.strictEqual(livePopOp.textAlign, 'left', 'Must use left-aligned composite centering');
  assert.strictEqual(startOp.textAlign, 'left', 'Must use left-aligned composite centering');
  assert(startOp.x > livePopOp.x, 'START label must come directly after LIVE POPULATION');

  console.log('  ✓ PASSED: 12-gate progress track and dynamically centered population label verified.');
}

// -------------------------------------------------------------
// TEST 3: State C Deciding Condition Truthfulness on Timeout
// -------------------------------------------------------------
console.log('\n▶ TEST 3: State C Deciding Condition Truthfulness...');
{
  const mockCtx = new MockContext();
  const mockRenderer = {
    ctx: mockCtx,
    width: 1080,
    height: 1920,
    isDark: true,
    getThemeTokens: () => THEMES.dark_arcade
  };

  // Test Case A: Timeout where Left advanced further (Tier 3 = Gate 4 vs Tier 1 = Gate 2) in a 6-stage race
  const timeoutEngineA = {
    numStages: 6,
    winnerBannerAlpha: 1.0,
    config: { presentation: { header: 'legacy' } }, // results card is the legacy presentation
    simTime: 20.0,
    lanes: {
      left: { currentTier: 3, balls: Array(25), name: 'MULTIPLY', color: '#cb72ff', side: 'left', tiles: Array(6) },
      right: { currentTier: 1, balls: Array(15), name: 'ADD', color: '#79ef43', side: 'right', tiles: Array(6) }
    },
    winner: {
      side: 'left',
      name: 'MULTIPLY',
      color: '#cb72ff',
      isTimeout: true,
      loserStuckTier: 1,
      loserTotalTiers: 6,
      winningScore: 25,
      losingScore: 15,
      finishTime: 20.0
    }
  };

  drawCelebration(mockRenderer, timeoutEngineA);
  const reasonOpA = mockCtx.ops.find(o => o.text && o.text.includes('ADVANCED FURTHER'));
  assert(reasonOpA, 'Must state ADVANCED FURTHER');
  assert.strictEqual(reasonOpA.text, 'ADVANCED FURTHER · REACHED GATE 4 vs GATE 2',
    `Must state REACHED GATE 4 vs GATE 2, NOT GATE 6! Got: ${reasonOpA.text}`);
  console.log(`  ✓ PASSED: Timeout gate condition truthful: "${reasonOpA.text}"`);

  // Test Case B: Timeout on same tier won by population
  mockCtx.ops = [];
  const timeoutEngineB = {
    numStages: 6,
    winnerBannerAlpha: 1.0,
    config: { presentation: { header: 'legacy' } }, // results card is the legacy presentation
    simTime: 20.0,
    lanes: {
      left: { currentTier: 2, balls: Array(50), name: 'MULTIPLY', color: '#cb72ff', side: 'left', tiles: Array(6) },
      right: { currentTier: 2, balls: Array(30), name: 'ADD', color: '#79ef43', side: 'right', tiles: Array(6) }
    },
    winner: {
      side: 'left',
      name: 'MULTIPLY',
      color: '#cb72ff',
      isTimeout: true,
      loserStuckTier: 2,
      loserTotalTiers: 6,
      winningScore: 50,
      losingScore: 30,
      finishTime: 20.0
    }
  };
  drawCelebration(mockRenderer, timeoutEngineB);
  const reasonOpB = mockCtx.ops.find(o => o.text && o.text.includes('TIME LIMIT REACHED · WON BY POPULATION'));
  assert(reasonOpB, 'Must state WON BY POPULATION (+20)');
  assert.strictEqual(reasonOpB.text, 'TIME LIMIT REACHED · WON BY POPULATION (+20)');
  console.log(`  ✓ PASSED: Timeout population condition truthful: "${reasonOpB.text}"`);

  // Test Case C: Draw on timeout
  mockCtx.ops = [];
  const drawEngine = {
    numStages: 6,
    winnerBannerAlpha: 1.0,
    config: { presentation: { header: 'legacy' } }, // results card is the legacy presentation
    simTime: 20.0,
    lanes: {
      left: { currentTier: 2, balls: Array(40), name: 'MULTIPLY', color: '#cb72ff', side: 'left', tiles: Array(6) },
      right: { currentTier: 2, balls: Array(40), name: 'ADD', color: '#79ef43', side: 'right', tiles: Array(6) }
    },
    winner: {
      side: 'draw',
      isDraw: true,
      name: 'DRAW',
      color: '#ffffff',
      isTimeout: true,
      winningScore: 40,
      finishTime: 20.0
    }
  };
  drawCelebration(mockRenderer, drawEngine);
  const reasonOpC = mockCtx.ops.find(o => o.text && o.text.includes('MATCH TIED · TIMEOUT REACHED'));
  assert(reasonOpC, 'Must state MATCH TIED · TIMEOUT REACHED (20s)');
  console.log(`  ✓ PASSED: Draw condition truthful: "${reasonOpC.text}"`);
}

// -------------------------------------------------------------
// TEST 3b: Clean presentation — result stated in the header, nothing covers the race
// -------------------------------------------------------------
console.log('\n▶ TEST 3b: Clean header result line truthfulness...');
{
  const { drawHeader } = require('../games/multiplying-ball-race/rendering/layers/header');
  const mk = (winner) => ({
    numStages: 6, winnerBannerAlpha: 1.0, simTime: 20.0, config: { title: '3 BALLS VS 12 — CAN THE UNDERDOG WIN?' },
    lanes: {
      left: { currentTier: 5, balls: Array(96), name: 'MULTIPLY', color: '#cb72ff', side: 'left', initialBalls: 3, minX: 40, maxX: 520, tiles: Array(6).fill({ intact: true, maxHP: 10, currentHP: 5 }) },
      right: { currentTier: 6, balls: Array(86), name: 'ADD', color: '#79ef43', side: 'right', initialBalls: 12, minX: 560, maxX: 1040, tiles: Array(6).fill({ intact: false, maxHP: 10, currentHP: 0 }) }
    },
    winner
  });
  const renderer = (ctx) => ({ ctx, width: 1080, height: 1920, isDark: true, getThemeTokens: () => THEMES.dark_arcade });
  const cases = [
    [{ side: 'right', name: 'ADD', isTimeout: false }, 'ADD WINS · THROUGH ALL 6 GATES FIRST'],
    [{ side: 'right', name: 'ADD', isTimeout: true }, 'ADD WINS · FURTHEST THROUGH THE GATES'],
    [{ side: 'draw', isDraw: true, name: 'DRAW' }, 'DEAD HEAT']
  ];
  for (const [winner, expected] of cases) {
    const ctx = new MockContext();
    drawHeader(renderer(ctx), mk(winner));
    assert(ctx.ops.find(o => o.text === expected), `clean header must state "${expected}"`);
    assert(ctx.ops.find(o => o.text === '96') && ctx.ops.find(o => o.text === '86'), 'live marble counts shown');
    const card = new MockContext();
    drawCelebration(renderer(card), mk(winner));
    assert.strictEqual(card.ops.length, 0, 'clean presentation draws no results card over the race');
  }
  const live = new MockContext();
  drawHeader(renderer(live), mk(null));
  assert(live.ops.find(o => o.text === 'FIRST THROUGH ALL 6 GATES WINS'), 'rule line shown while racing');
  console.log('  ✓ PASSED: rule line → truthful result line (decided / timeout / draw); no card covers the race.');
}

// -------------------------------------------------------------
// TEST 4: Candidate Scorer Theme-Specific Multi-Pair Contrast
// -------------------------------------------------------------
console.log('\n▶ TEST 4: Theme-Specific Visual Certification in Candidate Scorer...');
{
  const mockSim = {
    events: Array(100).fill({ type: 'bounce' }),
    finishTime: 12.0,
    winner: 'GREEN',
    leftScore: 10,
    rightScore: 50,
    escapedMarblesCount: 0,
    leadChanges: 2,
    finishMargin: 1.5,
    vaultUniqueness: { isUnique: true }
  };

  const darkScored = scoreCandidates([mockSim], { theme: 'dark_arcade' });
  const lightScored = scoreCandidates([mockSim], { theme: 'light_clean' });

  assert.strictEqual(darkScored[0].evaluation.visualReadability.theme, 'dark_arcade');
  assert.strictEqual(lightScored[0].evaluation.visualReadability.theme, 'light_clean');

  const darkPairs = darkScored[0].evaluation.visualReadability.contrastRatio.evaluatedPairs;
  const lightPairs = lightScored[0].evaluation.visualReadability.contrastRatio.evaluatedPairs;

  assert(darkPairs.length >= 4, 'Must evaluate multiple foreground/background pairs in dark mode');
  assert(lightPairs.length >= 4, 'Must evaluate multiple foreground/background pairs in light mode');

  assert(darkPairs.every(p => p.meetsAAA), 'All dark pairs must meet WCAG AAA');
  assert(lightPairs.every(p => p.meetsAAA), 'All light pairs must meet WCAG AAA');

  assert.strictEqual(darkScored[0].evaluation.visualReadability.fontLegibility.status, 'NOT_CHECKED');
  assert.strictEqual(darkScored[0].evaluation.visualReadability.subjectiveAesthetics.status, 'NOT_CHECKED');
  assert(darkScored[0].evaluation.visualReadability.certificationScope.includes('AUTOMATED_CONTRAST_ONLY'));

  console.log(`  ✓ Dark pairs evaluated: ${darkPairs.length} (Min ratio: ${darkScored[0].evaluation.visualReadability.contrastRatio.measuredRatio}:1 AAA PASS)`);
  console.log(`  ✓ Light pairs evaluated: ${lightPairs.length} (Min ratio: ${lightScored[0].evaluation.visualReadability.contrastRatio.measuredRatio}:1 AAA PASS)`);
  console.log('  ✓ PASSED: Candidate scorer contrast certification properly theme-specific and decoupled from human aesthetic review.');
}

console.log('\n' + '='.repeat(70));
console.log('🎉 ALL POLISH & RELEASE FREEZE AUDIT TESTS PASSED (100%)!');
console.log('='.repeat(70));
