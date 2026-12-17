'use strict';
// Release evidence contract. Does not certify visual quality or trust a PASS label.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const CHECKS = [
  ['install', ['ci']],
  ['dependency-audit', ['audit', '--audit-level=high', '--json']],
  ['registry', ['run', 'games:sync', '--', '--check']],
  ['locked-game', ['run', 'lock:verify']],
  ['core', ['run', 'test:core']],
  ['games', ['run', 'test:games']],
  ['qualification', ['run', 'qualify']],
  ['marble-lab', ['run', 'test:marble-lab']],
  ['subsystems', ['run', 'test:subsystems']],
  ['component-audit', ['run', 'audit:components', '--']]
];
const FLAGSHIPS = ['multiplication_vs_speed', 'last_marble_standing', 'comeback_machine'];
const CREATIVE_RUBRIC = Object.freeze({premise:15, gameplay:15, materials:15,
  typography:12, animation:10, camera:10, mechanics:8, sound:8, payoff:7});
function validateCreativeReview(review, entries, source) {
  need(review?.sourceCommit === source.commit && Array.isArray(review.flagships) &&
    review.flagships.length === FLAGSHIPS.length, 'creative rubric source or flagship count mismatch');
  for (const mode of FLAGSHIPS) {
    const matches = review.flagships.filter(x => x.mode === mode);
    const entry = entries.find(e => e.mode === mode && e.experience === 'arena');
    need(matches.length === 1 && entry && matches[0].seed === entry.seed, 'creative rubric seed mismatch ' + mode);
    const c = matches[0];
    need(c.scores && Object.keys(c.scores).length === Object.keys(CREATIVE_RUBRIC).length, 'incomplete creative rubric');
    need(['LISTENED','NOT_LISTENED'].includes(c.audioReview), 'missing subjective audio review status');
    let total = 0;
    for (const [key,max] of Object.entries(CREATIVE_RUBRIC)) {
      const score = c.scores[key];
      if (key==='sound' && c.audioReview==='NOT_LISTENED') {
        need(score===null,'unlistened audio must not receive a subjective score');
        continue;
      }
      need(Number.isFinite(score) && score >= 0 && score <= max, 'invalid rubric dimension ' + key);
      total += score;
    }
    if(c.audioReview==='LISTENED')
      need(Number.isFinite(c.total) && Math.abs(c.total-total)<1e-8, 'creative total does not match weighted scores');
    else need(c.total===null && Number.isFinite(c.visualSubtotal) && Math.abs(c.visualSubtotal-total)<1e-8,
      'unlistened audio requires a visual subtotal out of 92, not a full score');
    need(typeof c.notes === 'string' && c.notes.trim().length > 0, 'missing creative observations');
  }
}
const V5_REVISION = '28ed20160eb922357102ddb4c48f811cf90693cc';
const V61_REVISION = 'e048624c3e2835c1e7de3ec0955696fba71e45c4';
const need = (value, message) => { if (!value) throw new Error('Release evidence: ' + message); };
function sha256(file) {
  const hash=crypto.createHash('sha256'), buffer=Buffer.allocUnsafe(1024*1024);
  const fd=fs.openSync(file,'r');
  try { let n; while((n=fs.readSync(fd,buffer,0,buffer.length,null))>0) hash.update(buffer.subarray(0,n)); }
  finally {fs.closeSync(fd);}
  return hash.digest('hex');
}
function portableName(name) {
  return typeof name==='string' && /^[A-Za-z0-9_.-]+$/.test(name) &&
    name!=='.' && name!=='..' && !name.endsWith('.') &&
    !/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(name);
}
function artifact(root, dir, name) {
  need(portableName(name), 'unsafe artifact name');
  const file = path.join(root, dir, name);
  need(fs.existsSync(file) && fs.lstatSync(file).isFile() && fs.statSync(file).size > 0, 'missing/empty ' + dir + '/' + name);
  return file;
}
function json(root, dir, name) { return JSON.parse(fs.readFileSync(artifact(root, dir, name), 'utf8')); }
function checkHash(root, dir, name, digest) {
  need(typeof digest === 'string' && /^[a-f0-9]{64}$/.test(digest) && sha256(artifact(root, dir, name)) === digest, 'hash mismatch for ' + name);
}
function validateBaseline(root,entries,source,baseline,suffix,comparisonManifest,benchmarkManifest) {
  const comparisons = json(root, 'before_after', comparisonManifest);
  need(Array.isArray(comparisons) && comparisons.length === FLAGSHIPS.length, 'three flagship comparisons required');
  for (const mode of FLAGSHIPS) {
    const matches = comparisons.filter(c => c.mode === mode);
    need(matches.length === 1, 'missing/duplicate flagship ' + mode);
    const c = matches[0];
    const entry = entries.find(e => e.mode === mode && e.experience === 'arena');
    need(entry && c.seed === entry.seed && c.beforeRevision === baseline && c.afterRevision === source.commit && c.afterSha256 === entry.sha256, 'flagship source/seed mismatch ' + mode);
    need(c.beforeVideo === mode + '-' + suffix + '.mp4' && c.comparisonFile === mode + (suffix==='v5' ? '' : '-'+suffix) + '-comparison.mp4', 'incorrect flagship media names ' + mode);
    checkHash(root, 'before_after', c.beforeVideo, c.beforeSha256);
    checkHash(root, 'before_after', c.comparisonFile, c.comparisonSha256);
  }
  const bench = json(root, 'benchmarks', benchmarkManifest);
  need(bench.beforeRevision === baseline && bench.afterRevision === source.commit && typeof bench.environment === 'string' && bench.environment.trim().length > 0 && Array.isArray(bench.workloads), 'missing comparable benchmark metadata for ' + suffix);
  for (const mode of FLAGSHIPS) {
    const e = entries.find(e => e.mode === mode && e.experience === 'arena');
    const matches = bench.workloads.filter(w => w.mode === mode && w.seed === e.seed);
    need(matches.length === 1, 'missing comparable benchmark ' + mode);
    const w = matches[0];
    need(w.resolution === '1080x1920' && w.fps === 60 && w.presentation === 'cinematic' && w.musicPolicy === e.musicPolicy && w.beforeMs?.length >= 3 && w.afterMs?.length >= 3 &&
      [w.beforeMs, w.afterMs].every(a => Array.isArray(a) && a.every(n => Number.isFinite(n) && n > 0)), 'invalid benchmark runs ' + mode);
  }
}
function validateReleaseEvidence(root, entries, source) {
  const run = json(root, 'test_results', 'native-verification.json');
  need(run.schemaVersion === 1 && run.sourceCommit === source.commit && run.sourceTree === source.tree && run.cleanStart === true && run.cleanEnd === true, 'native tests must use the clean render revision');
  need(Array.isArray(run.checks) && run.checks.length === CHECKS.length, 'incomplete native checks');
  for (const [id, args] of CHECKS) {
    const matches = run.checks.filter(c => c.id === id);
    need(matches.length === 1, 'missing/duplicate check ' + id);
    const c = matches[0];
    need(c.exitCode === 0 && c.signal == null && c.error == null && Number.isFinite(c.durationMs) && c.durationMs >= 0, 'failed or incomplete check ' + id);
    need(Array.isArray(c.args) && (id === 'component-audit'
      ? c.args.length === args.length + 1 && args.every((a, i) => c.args[i] === a) && typeof c.args.at(-1) === 'string'
      : JSON.stringify(c.args) === JSON.stringify(args)), 'wrong native command ' + id);
    need(c.log === id + '.log', 'wrong log name ' + id);
    checkHash(root, 'test_results', c.log, c.sha256);
  }
  checkHash(root, 'code_review', 'component-audit.json', run.componentAuditSha256);
  const audit = json(root, 'code_review', 'component-audit.json');
  need(Array.isArray(audit.modules) && audit.modules.length > 0 &&
    Array.isArray(audit.oversized) && Array.isArray(audit.unreachableFromKnownRoots),
    'invalid component inventory');
  const auditLog=fs.readFileSync(artifact(root,'test_results','dependency-audit.log'),'utf8');
  const first=auditLog.indexOf('{'),last=auditLog.lastIndexOf('}');
  need(first>=0 && last>=first,'missing dependency audit JSON');
  const vulnerabilities=JSON.parse(auditLog.slice(first,last+1)).metadata?.vulnerabilities;
  const severities=['info','low','moderate','high','critical'];
  need(vulnerabilities && severities.every(key=>Number.isInteger(vulnerabilities[key]) && vulnerabilities[key]>=0) &&
    vulnerabilities.total===severities.reduce((sum,key)=>sum+vulnerabilities[key],0) &&
    vulnerabilities.high===0 && vulnerabilities.critical===0,'dependency audit reports high/critical or invalid metadata');
  const matched=fs.existsSync(path.join(root,'benchmarks','matched-release.json'));
  let flagshipComparisons;
  if(matched)flagshipComparisons=require('./matched-release').validateMatchedRelease(root,entries,source);
  else{
    validateBaseline(root,entries,source,V5_REVISION,'v5','flagship-comparisons.json','baseline-comparison.json');
    validateBaseline(root,entries,source,V61_REVISION,'v61','recent-comparisons.json','recent-baseline-comparison.json');
    flagshipComparisons=FLAGSHIPS.length*2;
  }
  const required = ['component-audit.json', 'component-classification.md', 'runtime-coverage.md', 'studio-chromium.md', 'creative-review.md', 'engineering-report.md', 'pr.diff'];
  for (const name of required) artifact(root, 'code_review', name);
  validateCreativeReview(json(root, 'code_review', 'creative-rubric.json'), entries, source);
  // These reports still need independent semantic review. Presence is not proof.
  return { status: 'EVIDENCE_PRESENT_PENDING_INDEPENDENT_REVIEW', nativeChecks: CHECKS.length, flagshipComparisons, comparisonContract:matched?(({SEMANTIC_MAINTAINED:'DIRECT_PR18_SEMANTIC_MATCHED',SEMANTIC_EDITORIAL:'DIRECT_PR11_SEMANTIC_MATCHED',STORY_EDITORIAL:'DIRECT_PR10_STORY_MATCHED',SOURCE_AND_CAPTURE:'DIRECT_PR9_MATCHED'}[json(root,'benchmarks','matched-release.json').comparisonScope])):'LEGACY_V5_V61', manualReviewRequired: true };
}
module.exports = { CHECKS, FLAGSHIPS, V5_REVISION, V61_REVISION, CREATIVE_RUBRIC, validateCreativeReview, validateReleaseEvidence, sha256, portableName };
