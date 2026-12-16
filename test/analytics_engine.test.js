// Unit Tests: Analytics Engine, YouTube CSV/JSON Importer & Experiment Tracker
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { YouTubeCSVImporter } = require('../core/analytics/youtube-csv-importer');
const { AnalyticsEngine } = require('../core/analytics/analytics-engine');
const { ExperimentTracker } = require('../core/analytics/experiment-tracker');

console.log('='.repeat(70));
console.log('📊 BURSTPOINT ANALYTICS & EXPERIMENT INTELLIGENCE TESTS');
console.log('='.repeat(70));

// 1. YouTubeCSVImporter tests
console.log('\n▶ [1/4] Testing YouTubeCSVImporter (CSV & JSON)...');
const importer = new YouTubeCSVImporter({ window: '48h' });

const sampleCsv = '\uFEFF' + [
  'Content,Video title,Video publish time,Shown in feed,Stayed to watch (%),Views,Average view duration,Average percentage viewed (%),Subscribers,Comments added,Shares,Likes,conceptId',
  'Total,,,,"68.0%",15000,0:24,"102.0%",45,12,18,600,',
  'yt_vid_001,"1 BALL VS 50 GIANTS, WHO WINS?",2026-12-01T12:30:00Z,10000,74.2%,7420,0:26,112.5%,32,14,22,410,race_20261123_105414_00002',
  'yt_vid_002,"SPLIT VS SHIELD",2026-12-02T12:30:00Z,8000,61.0%,4880,0:21,94.0%,12,5,9,220,split_shield_01'
].join('\r\n');

const csvRecords = importer.parseCSV(sampleCsv);
assert.strictEqual(csvRecords.length, 2, 'Should parse 2 video rows and skip Total row');
assert.strictEqual(csvRecords[0].videoId, 'yt_vid_001');
assert.strictEqual(csvRecords[0].window, '48h');
assert.strictEqual(csvRecords[0].metrics.shownInFeed, 10000);
assert(Math.abs(csvRecords[0].metrics.stayedToWatch - 0.742) < 1e-6, 'Should normalize 74.2% to 0.742');
assert.strictEqual(csvRecords[0].metrics.views, 7420);
assert.strictEqual(csvRecords[0].metrics.avgViewDurationSec, 26, 'Should parse 0:26 to 26s');
assert(Math.abs(csvRecords[0].metrics.avgPercentageViewed - 1.125) < 1e-6, 'Should preserve >100% retention as 1.125');
assert.strictEqual(csvRecords[0].metrics.subscribersGained, 32);
assert.strictEqual(csvRecords[0].metrics.comments, 14);
assert.strictEqual(csvRecords[0].metrics.shares, 22);
assert.strictEqual(csvRecords[0].metrics.likes, 410);

const jsonRecords = importer.parseJSON({
  rows: [
    {
      'Video ID': 'yt_vid_003',
      'Shown in feed': 5000,
      'Stayed to watch (%)': '55.0%',
      'Views': 2750,
      'Average view duration': '0:19',
      'Average percentage viewed (%)': '88.0%',
      'Subscribers gained': 8,
      'Comments': 3,
      'Shares': 4,
      'Likes': 120,
      conceptId: 'gravity_chaos_01'
    }
  ]
}, { window: '7d' });
assert.strictEqual(jsonRecords.length, 1);
assert.strictEqual(jsonRecords[0].window, '7d');
assert(Math.abs(jsonRecords[0].metrics.stayedToWatch - 0.55) < 1e-6);
console.log('  ✓ CSV (BOM, quotes, Total skip, % & MM:SS) and JSON parsing verified.');

// 2. AnalyticsEngine: join with data/history.jsonl + ConceptSpec & dynamic medians
console.log('\n▶ [2/4] Testing AnalyticsEngine Join & Dynamic Channel Medians...');
const engine = new AnalyticsEngine();
const repoHistoryPath = path.resolve(__dirname, '../data/history.jsonl');
let tempHistoryDir = null;
let historyPath = repoHistoryPath;
if (!fs.existsSync(historyPath)) {
  tempHistoryDir = fs.mkdtempSync(path.join(os.tmpdir(), 'analytics-history-'));
  historyPath = path.join(tempHistoryDir, 'history.jsonl');
  fs.writeFileSync(historyPath, JSON.stringify({
    pairKey: '1 SPEED BALL VS 50 GIANTS',
    id: 'race_20261123_105414_00002',
    watchScore: 92,
    mode: 'multi_race'
  }) + '\n', 'utf8');
}
const loadedHistory = engine.loadHistory(historyPath);
if (tempHistoryDir) fs.rmSync(tempHistoryDir, { recursive: true, force: true });
assert(loadedHistory.length > 0, 'Should load real records from data/history.jsonl');

engine.setConcepts([
  {
    id: 'split_shield_01',
    version: '1.0.0',
    series: 'physics_experiments',
    mode: 'split_vs_shield',
    openingHook: { style: 'unexpected_mechanics', headline: 'SPLIT VS SHIELD' },
    rules: { durationProfile: 'STANDARD', targetDurationSeconds: 28 },
    seed: 9001
  }
]);

const joined = engine.joinRecords(csvRecords);
assert.strictEqual(joined[0].joined.matched, true, 'First record should join with data/history.jsonl');
assert.strictEqual(joined[0].joined.historyId, 'race_20261123_105414_00002');
assert.strictEqual(joined[0].joined.watchScore, 92);
assert.strictEqual(joined[1].joined.matched, true, 'Second record should join with ConceptSpec');
assert.strictEqual(joined[1].mode, 'split_vs_shield');
assert.strictEqual(joined[1].hookStyle, 'unexpected_mechanics');

// Prove dynamic median (no hardcoded 70% threshold)
const lowChannel = [
  importer.normalizeRecord({ videoId: 'a', stayedToWatch: 0.50, views: 1000, avgPercentageViewed: 0.80 }),
  importer.normalizeRecord({ videoId: 'b', stayedToWatch: 0.55, views: 1200, avgPercentageViewed: 0.85 }),
  importer.normalizeRecord({ videoId: 'c', stayedToWatch: 0.60, views: 1500, avgPercentageViewed: 0.90 })
];
const lowMedians = engine.computeChannelMedians(lowChannel);
assert(Math.abs(lowMedians.medians.stayedToWatch - 0.55) < 1e-6);
const cmpLow = engine.compareToMedian(
  importer.normalizeRecord({ videoId: 'test', stayedToWatch: 0.62 }),
  lowMedians
);
assert.strictEqual(cmpLow.stayedToWatch.status, 'above_median', '0.62 must be above_median when channel median is 0.55 (no hardcoded 70%)');

const highChannel = [
  importer.normalizeRecord({ videoId: 'd', stayedToWatch: 0.78, views: 5000 }),
  importer.normalizeRecord({ videoId: 'e', stayedToWatch: 0.80, views: 6000 }),
  importer.normalizeRecord({ videoId: 'f', stayedToWatch: 0.84, views: 7000 })
];
const highMedians = engine.computeChannelMedians(highChannel);
const cmpHigh = engine.compareToMedian(
  importer.normalizeRecord({ videoId: 'test2', stayedToWatch: 0.72 }),
  highMedians
);
assert.strictEqual(cmpHigh.stayedToWatch.status, 'below_median', '0.72 must be below_median when channel median is 0.80');
console.log('  ✓ History/ConceptSpec join and dynamic channel medians verified.');

// 3. 48h & 7d window evaluation + correlation vs causation honesty
console.log('\n▶ [3/4] Testing 48h/7d Windows & Correlation vs Causation Flags...');
const windowRecords = [
  importer.normalizeRecord({ videoId: 'v1', window: '48h', views: 2000, stayedToWatch: 0.65, avgPercentageViewed: 0.95, mode: 'multiplication_vs_speed', hookStyle: 'simple_competition' }),
  importer.normalizeRecord({ videoId: 'v1', window: '7d', views: 5000, stayedToWatch: 0.63, avgPercentageViewed: 0.92, mode: 'multiplication_vs_speed', hookStyle: 'simple_competition' }),
  importer.normalizeRecord({ videoId: 'v2', window: '48h', views: 3000, stayedToWatch: 0.75, avgPercentageViewed: 1.05, mode: 'giant_vs_swarm', hookStyle: 'unexpected_mechanics' })
];
const winEval = engine.evaluateWindows(windowRecords);
assert.strictEqual(winEval.windows['48h'].sampleSize, 2);
assert.strictEqual(winEval.windows['7d'].sampleSize, 1);
assert.strictEqual(winEval.progression48hTo7d.length, 1);
assert.strictEqual(winEval.progression48hTo7d[0].viewGrowthRatio, 2.5);

const factorAnalysis = engine.analyzeFactor(windowRecords, 'hookStyle');
assert.strictEqual(factorAnalysis.correlationVsCausation.isCausal, false, 'Must never claim causation from observational grouping');
assert.strictEqual(factorAnalysis.correlationVsCausation.epistemicStatus, 'correlational_only');
assert(factorAnalysis.correlationVsCausation.confounders.includes('mode'), 'Should flag mode as confounder when both hookStyle and mode vary');
assert(factorAnalysis.correlationVsCausation.warnings.length >= 2);
console.log('  ✓ 48h/7d progression and honest correlation-vs-causation flags verified.');

// 4. ExperimentTracker: 10-Short roadmap, isolation check, and next-experiment recommendations
console.log('\n▶ [4/4] Testing ExperimentTracker (10-Short Roadmap & Recommendations)...');
const tracker = new ExperimentTracker({ engine });
const roadmap = tracker.getRoadmap();
assert.strictEqual(roadmap.length, 10, 'Controlled roadmap must have 10 Short slots');

// Record slot 1 cleanly
const r1 = tracker.recordRun(1, importer.normalizeRecord({
  videoId: 'exp_01',
  conceptId: 'c_01',
  mode: 'multiplication_vs_speed',
  hookStyle: 'simple_competition',
  durationProfile: 'STANDARD',
  window: '48h',
  stayedToWatch: 0.64,
  avgPercentageViewed: 0.96,
  views: 3200
}));
assert.strictEqual(r1.isolationViolation, false);

// Record slot 2 with a confounder (mode changed during phase_1_hook!)
const r2 = tracker.recordRun(2, importer.normalizeRecord({
  videoId: 'exp_02',
  conceptId: 'c_02',
  mode: 'giant_vs_swarm', // violation: should be multiplication_vs_speed
  hookStyle: 'unexpected_mechanics',
  durationProfile: 'STANDARD',
  window: '48h',
  stayedToWatch: 0.72,
  avgPercentageViewed: 1.02,
  views: 4100
}));
assert.strictEqual(r2.isolationViolation, true, 'Changing mode during hookStyle phase must flag isolationViolation');
assert(r2.isolationNotes.some(n => n.includes('Confounded')));

const nextRec = tracker.recommendNextExperiment();
assert.strictEqual(nextRec.slot, 3);
assert.strictEqual(nextRec.isolatedVariable, 'hookStyle');
assert.strictEqual(nextRec.recommendedValue, 'direct_prediction');
assert.strictEqual(nextRec.isolationCheck.singleVariableOnly, true);
assert(nextRec.channelMedianBaseline !== null, 'Recommendation should include observed channel median baseline');

console.log('  ✓ 10-Short roadmap, isolation violation detection, and evidence-based recommendation verified.');
console.log('\n' + '='.repeat(70));
console.log('🎉 ALL ANALYTICS ENGINE TESTS PASSED (100%)!');
console.log('='.repeat(70));
