const assert = require('assert');
const vm = require('vm');
const fs = require('fs');
const path = require('path');

const { SeriesCatalog } = require('../core/content/series-catalog.js');
const { ConceptSchema } = require('../core/content/concept-schema.js');
const { ConceptGenerator } = require('../core/content/concept-generator.js');

console.log('🧪 RUNNING CONCEPT INTELLIGENCE TEST SUITE...\n');

// =========================================================================
// TEST 1: SeriesCatalog defines 3 recurring series & all 8 modes
// =========================================================================
console.log('▶ TEST 1: SeriesCatalog structure (3 series, 8 modes, The Marble Lab)');
{
  assert.strictEqual(SeriesCatalog.CHANNEL_IDENTITY, 'The Marble Lab');

  const seriesList = SeriesCatalog.listSeries();
  assert.strictEqual(seriesList.length, 3, 'Must define exactly 3 recurring series');
  const expectedSeries = ['impossible_races', 'physics_experiments', 'last_one_standing'];
  for (const s of expectedSeries) {
    assert.ok(SeriesCatalog.isValidSeries(s), `Missing series: ${s}`);
    const entry = SeriesCatalog.getSeries(s);
    assert.strictEqual(entry.channelIdentity, 'The Marble Lab');
    assert.ok(Array.isArray(entry.modes) && entry.modes.length >= 2);
  }

  const expectedModes = [
    'multiplication_vs_speed',
    'giant_vs_swarm',
    'split_vs_shield',
    'gravity_vs_chaos',
    'last_marble_standing',
    'comeback_machine',
    'impossible_gate',
    'one_life_challenge'
  ];

  const allModes = SeriesCatalog.listModes();
  assert.strictEqual(allModes.length, 8, 'Must define all 8 game modes');

  for (const m of expectedModes) {
    assert.ok(SeriesCatalog.isValidMode(m), `Missing mode: ${m}`);
    const mode = SeriesCatalog.getMode(m);
    assert.ok(SeriesCatalog.isValidSeries(mode.series), `Mode ${m} has invalid series ${mode.series}`);
    assert.strictEqual(mode.competitorArchetypes.length, 2, `Mode ${m} must have 2 competitor archetypes`);
    assert.ok(mode.premiseTemplates.length >= 2, `Mode ${m} needs varied premiseTemplates`);
    assert.ok(mode.curiosityQuestions.length >= 2, `Mode ${m} needs varied curiosityQuestions`);
    assert.ok(mode.replayPrompts.length >= 2, `Mode ${m} needs varied replayPrompts`);
  }

  console.log('  ✓ PASSED: 3 series and 8 modes verified.\n');
}

// =========================================================================
// TEST 2: ConceptSchema validation & normalization
// =========================================================================
console.log('▶ TEST 2: ConceptSchema validation & normalization');
{
  const validSpec = {
    id: 'multiplication_vs_speed_01',
    series: 'impossible_races',
    mode: 'multiplication_vs_speed',
    premise: '1 cloner vs 36 speed balls',
    curiosityQuestion: 'Can speed beat exponential growth?',
    openingHook: {
      style: 'simple_competition',
      headline: '1 BALL vs 36 BALLS',
      subline: 'One ball multiplies. The others never stop.',
      firstFrameAction: 'Drop cloner on left, speed swarm on right.'
    },
    competitors: [
      {
        id: 'left',
        label: '1x CLONER',
        color: '#f87171',
        initialCount: 1,
        radius: 15,
        mass: 1.2,
        speedMultiplier: 1.0,
        abilities: ['multiply_on_hit']
      },
      {
        id: 'right',
        label: 'SPEED SWARM',
        color: '#38bdf8',
        initialCount: 36,
        radius: 9,
        mass: 0.8,
        speedMultiplier: 1.8,
        abilities: ['speed_boost']
      }
    ],
    rules: {
      durationProfile: 'quick',
      winCondition: 'highest_count'
    },
    payoff: {
      revealStyle: 'photo_finish_counter',
      replayPrompt: 'Watch the crossover moment!',
      loopTransition: 'snap_reset_flash'
    },
    seed: 42
  };

  const res = ConceptSchema.validate(validSpec);
  assert.strictEqual(res.valid, true, `Expected valid spec, got errors: ${res.errors.join('; ')}`);
  assert.strictEqual(res.concept.version, '1.0.0');
  assert.strictEqual(res.concept.channelIdentity, 'The Marble Lab');
  assert.strictEqual(res.concept.rules.durationProfile, 'QUICK');
  assert.strictEqual(res.concept.rules.targetDurationSeconds, 14);
  assert.strictEqual(res.concept.rules.maxEntities, 240);
  assert.strictEqual(res.concept.rules.comebackThreshold, null);

  // Invalid cases
  const badSeries = ConceptSchema.validate({ ...validSpec, series: 'unknown_series' });
  assert.strictEqual(badSeries.valid, false);
  assert.ok(badSeries.errors.some((e) => e.includes('series')));

  const badColor = ConceptSchema.validate({
    ...validSpec,
    competitors: [
      { ...validSpec.competitors[0], color: 'red' },
      validSpec.competitors[1]
    ]
  });
  assert.strictEqual(badColor.valid, false);
  assert.ok(badColor.errors.some((e) => e.includes('color')));

  const dupIds = ConceptSchema.validate({
    ...validSpec,
    competitors: [
      validSpec.competitors[0],
      { ...validSpec.competitors[1], id: 'left' }
    ]
  });
  assert.strictEqual(dupIds.valid, false);
  assert.ok(dupIds.errors.some((e) => e.includes('duplicated')));

  const badDuration = ConceptSchema.validate({
    ...validSpec,
    rules: { ...validSpec.rules, durationProfile: 'QUICK', targetDurationSeconds: 99 }
  });
  assert.strictEqual(badDuration.valid, false);
  assert.ok(badDuration.errors.some((e) => e.includes('out of range')));

  assert.throws(() => ConceptSchema.validateOrThrow({ id: '' }), /ConceptSpec validation failed/);

  console.log('  ✓ PASSED: ConceptSchema normalizes defaults and catches invalid specs.\n');
}

// =========================================================================
// TEST 3: ConceptGenerator determinism & variation
// =========================================================================
console.log('▶ TEST 3: ConceptGenerator determinism & seed variation');
{
  const a1 = ConceptGenerator.generate({ seed: 2026, mode: 'multiplication_vs_speed', hookStyle: 'simple_competition' });
  const a2 = ConceptGenerator.generate({ seed: 2026, mode: 'multiplication_vs_speed', hookStyle: 'simple_competition' });
  assert.deepStrictEqual(a1, a2, 'Same seed + options must produce bit-identical ConceptSpec');

  const b = ConceptGenerator.generate({ seed: 99999, mode: 'multiplication_vs_speed', hookStyle: 'simple_competition' });
  assert.notStrictEqual(a1.id, b.id);
  const differs = (
    a1.premise !== b.premise ||
    a1.competitors[1].initialCount !== b.competitors[1].initialCount ||
    a1.competitors[0].color !== b.competitors[0].color ||
    a1.rules.targetDurationSeconds !== b.rules.targetDurationSeconds
  );
  assert.ok(differs, 'Different seeds must produce varied parameters');

  console.log('  ✓ PASSED: Determinism and seed variation verified.\n');
}

// =========================================================================
// TEST 4: Batch generation covers all 8 modes, 3 series, and asymmetric specs
// =========================================================================
console.log('▶ TEST 4: Batch coverage across all 8 modes & asymmetric mechanics');
{
  const batch = ConceptGenerator.generateBatch(8, { seed: 500 });
  assert.strictEqual(batch.length, 8);

  const seenModes = new Set();
  const seenSeries = new Set();
  for (const spec of batch) {
    const check = ConceptSchema.validate(spec);
    assert.strictEqual(check.valid, true, `Generated invalid spec for ${spec.mode}: ${check.errors.join('; ')}`);
    seenModes.add(spec.mode);
    seenSeries.add(spec.series);
  }

  assert.strictEqual(seenModes.size, 8, 'Batch of 8 should cover all 8 modes');
  assert.strictEqual(seenSeries.size, 3, 'Batch of 8 should cover all 3 series');

  // Verify asymmetry on giant_vs_swarm and multiplication_vs_speed
  const giant = batch.find((c) => c.mode === 'giant_vs_swarm');
  assert.ok(giant.competitors[0].mass > giant.competitors[1].mass * 5, 'Giant must have much higher mass');
  assert.ok(giant.competitors[1].initialCount > giant.competitors[0].initialCount * 10, 'Swarm must have much higher count');

  const mult = batch.find((c) => c.mode === 'multiplication_vs_speed');
  assert.ok(mult.competitors[1].speedMultiplier > mult.competitors[0].speedMultiplier, 'Speed side must be faster');
  assert.ok(mult.competitors[0].abilities.includes('multiply_on_hit'));

  console.log('  ✓ PASSED: All 8 modes and 3 series generated cleanly with asymmetric parameters.\n');
}

// =========================================================================
// TEST 5: Opening Hook Styles A / B / C (generateABVariants)
// =========================================================================
console.log('▶ TEST 5: Opening Hook Styles A/B/C generation');
{
  const variants = ConceptGenerator.generateABVariants({ seed: 777, mode: 'comeback_machine' });
  assert.strictEqual(variants.length, 3);
  assert.deepStrictEqual(
    variants.map((v) => v.openingHook.style),
    ['simple_competition', 'unexpected_mechanics', 'direct_prediction']
  );

  const headlines = new Set(variants.map((v) => v.openingHook.headline));
  assert.strictEqual(headlines.size, 3, 'A/B/C hook styles must produce distinct headlines');

  for (const v of variants) {
    assert.strictEqual(ConceptSchema.validate(v).valid, true);
    assert.strictEqual(v.rules.comebackThreshold, 0.35);
  }

  console.log('  ✓ PASSED: A/B/C opening hook variants verified.\n');
}

// =========================================================================
// TEST 6: UMD Browser (window) compatibility
// =========================================================================
console.log('▶ TEST 6: UMD Browser global (window) export verification');
{
  const sandbox = { window: {}, globalThis: null };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);

  const files = [
    path.join(__dirname, '../core/simulation/prng.js'),
    path.join(__dirname, '../core/content/series-catalog.js'),
    path.join(__dirname, '../core/content/concept-schema.js'),
    path.join(__dirname, '../core/content/concept-generator.js')
  ];

  for (const file of files) {
    const code = fs.readFileSync(file, 'utf8');
    vm.runInContext(code, sandbox, { filename: file });
  }

  assert.ok(sandbox.window.PRNG, 'window.PRNG must be exported');
  assert.ok(sandbox.window.SeriesCatalog, 'window.SeriesCatalog must be exported');
  assert.ok(sandbox.window.ConceptSchema, 'window.ConceptSchema must be exported');
  assert.ok(sandbox.window.ConceptGenerator, 'window.ConceptGenerator must be exported');

  const browserConcept = sandbox.window.ConceptGenerator.generate({ seed: 123, mode: 'split_vs_shield' });
  assert.strictEqual(sandbox.window.ConceptSchema.validate(browserConcept).valid, true);

  console.log('  ✓ PASSED: UMD window globals work identically in browser sandbox.\n');
}

console.log('🎉 ALL 6 CONCEPT INTELLIGENCE TEST SUITES PASSED (100%).');
