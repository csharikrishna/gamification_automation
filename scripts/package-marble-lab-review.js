'use strict';
// Assemble a portable, verified review directory from actual render evidence.
// Usage: node scripts/package-marble-lab-review.js output/review/v3 evidence1.json ... evidence5.json
// Archive the resulting directory using your operating system's ZIP tool.
const fs = require('fs');
const path = require('path');
const { createHash } = require('crypto');
const { hashJSON } = require('../games/marble-lab/production/render-evidence');

const MODES = ['multiplication_vs_speed', 'giant_vs_swarm', 'gravity_vs_chaos', 'last_marble_standing', 'comeback_machine'];

function requireCondition(value, message) {
  if (!value) throw new Error(message);
}

function validateEvidence(e) {
  requireCondition(e?.schemaVersion === 3, 'Unsupported evidence schema');
  requireCondition(MODES.includes(e.mode), 'Unexpected review mode');
  requireCondition(Number.isInteger(e.seed) && e.conceptSpec?.seed === e.seed &&
    e.conceptSpec?.mode === e.mode && e.adapterConfig?.seed === e.seed &&
    e.normalizedConfig?.seed === e.seed, 'Missing or inconsistent exact configuration');
  requireCondition(e.source?.dirty === false && /^[a-f0-9]{40}$/i.test(e.source.commit) &&
    /^[a-f0-9]{40}$/i.test(e.source.tree), 'Review requires a clean source revision');
  requireCondition(Array.isArray(e.events) && e.events.length > 1 &&
    hashJSON(e.events) === e.eventHash && e.eventHash === e.browserEventHash, 'Event replay proof mismatch');
  requireCondition(e.result?.isFinished && e.result.winnerId && Number.isFinite(e.result.winningScore) &&
    Number.isFinite(e.result.losingScore), 'Missing authoritative result');
  const finish = e.events.findLast(event => event.type === 'finish');
  requireCondition(finish && finish.data?.winnerId === e.result.winnerId &&
    finish.data?.winningScore === e.result.winningScore &&
    finish.data?.losingScore === e.result.losingScore, 'Finish event disagrees with result');
  requireCondition(e.qualityReport?.passed && Array.isArray(e.qualityReport.issues) && !e.qualityReport.issues.length, 'Creative qualification failed');
  const v = e.validation;
  requireCondition(v?.valid && v.bitstreamVerified && v.width === 1080 && v.height === 1920 &&
    v.fps === 60 && e.fps === 60 && e.dt === 1 / 60 &&
    Number.isInteger(e.frameCount) && e.frameCount > 0 && v.exactFrameCount === e.frameCount &&
    v.hasAudio && Number.isFinite(v.loudnessLufs) && Number.isFinite(v.truePeakDbtp) &&
    v.truePeakDbtp <= -1 && /^[a-f0-9]{64}$/i.test(v.sha256), 'Missing or failed media validation');
  requireCondition(typeof v.filePath === 'string' && path.basename(v.filePath) === v.filePath &&
    v.filePath.endsWith('.mp4'), 'Invalid relative video path');
  const p = e.renderer?.production;
  requireCondition(p?.frames === e.frameCount && p.materialDraws > 0 && p.fallbackDraws === 0 &&
    e.renderer.cachedSprites > 0 && p.cameraFrames > 0, 'Missing premium rendering or camera proof');
  requireCondition(Array.isArray(e.timeline?.segments) && e.timeline.segments.length, 'Missing editorial timeline');
  return e;
}

function readSample(evidencePath) {
  const e = validateEvidence(JSON.parse(fs.readFileSync(evidencePath, 'utf8')));
  const videoPath = path.join(path.dirname(evidencePath), e.validation.filePath);
  const hash = createHash('sha256').update(fs.readFileSync(videoPath)).digest('hex');
  requireCondition(hash === e.validation.sha256.toLowerCase(), 'Video checksum mismatch: ' + e.mode);
  return { evidence: e, videoPath, hash };
}

function packageReview(destination, evidencePaths) {
  requireCondition(evidencePaths.length === MODES.length, 'Exactly five evidence files required');
  const samples = evidencePaths.map(readSample);
  const ordered = MODES.map(mode => {
    const matches = samples.filter(s => s.evidence.mode === mode);
    requireCondition(matches.length === 1, 'Expected one sample for ' + mode);
    return matches[0];
  });
  const source = ordered[0].evidence.source;
  requireCondition(ordered.every(s => s.evidence.source.commit === source.commit &&
    s.evidence.source.tree === source.tree), 'All videos must use the same source revision');
  requireCondition(!fs.existsSync(destination), 'Refusing to overwrite existing review directory');
  const parent = path.dirname(path.resolve(destination));
  fs.mkdirSync(parent, { recursive: true });
  const staged = fs.mkdtempSync(path.join(parent, '.marble-review-'));
  const entries = [];
  try {
    for (const folder of ['videos', 'evidence', 'configs', 'timelines', 'quality_reports', 'media_validation', 'simulation_results']) {
      fs.mkdirSync(path.join(staged, folder));
    }
    const json = (file, value) => fs.writeFileSync(path.join(staged, file), JSON.stringify(value, null, 2) + '\n');
    ordered.forEach(({ evidence: e, videoPath, hash }, i) => {
      const name = String(i + 1).padStart(2, '0') + '_' + e.mode;
      const video = 'videos/' + name + '.mp4';
      fs.copyFileSync(videoPath, path.join(staged, video));
      json('evidence/' + name + '.json', e);
      json('configs/' + name + '.json', e.normalizedConfig);
      json('timelines/' + name + '.json', e.timeline);
      json('quality_reports/' + name + '.json', e.qualityReport);
      json('media_validation/' + name + '.json', { ...e.validation, filePath: video });
      json('simulation_results/' + name + '.json', { result: e.result, eventHash: e.eventHash });
      entries.push({ mode: e.mode, seed: e.seed, video, sha256: hash, fps: e.fps,
        resolution: '1080x1920', durationSeconds: e.validation.durationSeconds,
        frameCount: e.frameCount, winner: e.result.winner, winnerId: e.result.winnerId,
        winningScore: e.result.winningScore, losingScore: e.result.losingScore,
        qualityPassed: true, mediaPassed: true, evidence: 'evidence/' + name + '.json' });
    });
    json('REVIEW_MANIFEST.json', { schemaVersion: 3, source, entries,
      visualReview: 'NOT_CERTIFIED', notes: 'Technical evidence only. Add contact sheets, test logs, benchmarks and human visual/audio review before ZIP delivery.' });
    fs.writeFileSync(path.join(staged, 'README.md'), '# Marble Lab V3 review\n\nVerified render evidence. Human playback and audio review are still required.\n');
    fs.renameSync(staged, destination);
  } catch (error) {
    fs.rmSync(staged, { recursive: true, force: true });
    throw error;
  }
  return entries;
}

if (require.main === module) {
  try {
    const [destination, ...inputs] = process.argv.slice(2);
    if (!destination) throw new Error('Usage: package-marble-lab-review.js DEST EVIDENCE1 ... EVIDENCE5');
    console.log('Packaged ' + packageReview(destination, inputs).length + ' verified samples');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
module.exports = { validateEvidence, readSample, packageReview };
