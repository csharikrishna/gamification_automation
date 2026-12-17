'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { CHECKS, FLAGSHIPS, V5_REVISION, V61_REVISION, CREATIVE_RUBRIC, sha256, portableName, validateReleaseEvidence } = require('../scripts/lib/marble-release-evidence');
const hud = require('../core/visual/marble-hud')((x, lo, hi) => Math.max(lo, Math.min(hi, x)));
const { CameraDirector } = require('../core/visual/camera-director');
const { MediaValidator } = require('../core/production/media-validator');
const { contactSheetFrames } = require('../scripts/package-marble-lab-review');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'marble-release-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const source = { commit: 'a'.repeat(40), tree: 'b'.repeat(40) };
  function write(dir, name, data) {
    fs.mkdirSync(path.join(root, dir), { recursive: true });
    const file = path.join(root, dir, name);
    fs.writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data));
    return sha256(file);
  }
  const checks = CHECKS.map(([id, args]) => ({
    id, args: id === 'component-audit' ? [...args, 'component-audit.json'] : args,
    exitCode: 0, signal: null, error: null, durationMs: 12, log: id + '.log',
    sha256: write('test_results', id + '.log', id==='dependency-audit' ? JSON.stringify({metadata:{vulnerabilities:{info:0,low:0,moderate:0,high:0,critical:0,total:0}}}) : 'synthetic regression fixture')
  }));
  const run = { schemaVersion: 1, sourceCommit: source.commit, sourceTree: source.tree,
    cleanStart: true, cleanEnd: true, checks };
  const entries = FLAGSHIPS.map((mode, i) => ({
    mode, experience: 'arena', seed: i + 1, sha256: 'c'.repeat(64), musicPolicy: 'subtle'
  }));
  const comparisons = entries.map(e => ({
    mode: e.mode, seed: e.seed, beforeRevision: V5_REVISION, afterRevision: source.commit,
    beforeVideo: e.mode + '-v5.mp4', beforeSha256: write('before_after', e.mode + '-v5.mp4', 'synthetic baseline'),
    afterSha256: e.sha256, comparisonFile: e.mode + '-comparison.mp4',
    comparisonSha256: write('before_after', e.mode + '-comparison.mp4', 'synthetic comparison')
  }));
  write('before_after', 'flagship-comparisons.json', comparisons);
  write('benchmarks', 'baseline-comparison.json', { beforeRevision: V5_REVISION, afterRevision: source.commit,
    environment: 'synthetic test fixture', workloads: entries.map(e => ({
      mode: e.mode, seed: e.seed, resolution: '1080x1920', fps: 60, presentation: 'cinematic',
      musicPolicy: e.musicPolicy, beforeMs: [10, 11, 12], afterMs: [9, 10, 11]
    })) });
  const recent=comparisons.map(c=>({...c,beforeRevision:V61_REVISION,beforeVideo:c.mode+'-v61.mp4',
    beforeSha256:write('before_after',c.mode+'-v61.mp4','synthetic recent baseline'),
    comparisonFile:c.mode+'-v61-comparison.mp4',
    comparisonSha256:write('before_after',c.mode+'-v61-comparison.mp4','synthetic recent comparison')}));
  write('before_after','recent-comparisons.json',recent);
  write('benchmarks','recent-baseline-comparison.json',{beforeRevision:V61_REVISION,afterRevision:source.commit,
    environment:'synthetic fixture',workloads:entries.map(e=>({mode:e.mode,seed:e.seed,resolution:'1080x1920',
    fps:60,presentation:'cinematic',musicPolicy:e.musicPolicy,beforeMs:[10,11,12],afterMs:[9,10,11]}))});
  for (const file of ['component-audit.json', 'component-classification.md', 'runtime-coverage.md',
    'studio-chromium.md', 'creative-review.md', 'engineering-report.md', 'pr.diff'])
    write('code_review', file, 'synthetic report');
  run.componentAuditSha256 = write('code_review', 'component-audit.json', { modules: [{file:'core/fixture.js'}], oversized: [], unreachableFromKnownRoots: [] });
  write('test_results', 'native-verification.json', run);
  const rubric={sourceCommit:source.commit,flagships:entries.map(e=>({mode:e.mode,seed:e.seed,scores:{...CREATIVE_RUBRIC},audioReview:'LISTENED',total:100,notes:'synthetic fixture'}))};
  write('code_review','creative-rubric.json',rubric);
  return { root, entries, source, write, run, comparisons, recent, rubric };
}

test('complete evidence contract remains pending independent review', t => {
  const f = fixture(t);
  const result = validateReleaseEvidence(f.root, f.entries, f.source);
  assert.equal(result.status, 'EVIDENCE_PRESENT_PENDING_INDEPENDENT_REVIEW');
  assert.equal(result.manualReviewRequired, true);
});
test('missing comparisons and tampered native logs fail closed', t => {
  const f = fixture(t);
  fs.unlinkSync(path.join(f.root, 'before_after', f.comparisons[0].comparisonFile));
  assert.throws(() => validateReleaseEvidence(f.root, f.entries, f.source), /missing\/empty/);
  f.write('before_after', f.comparisons[0].comparisonFile, 'synthetic comparison');
  f.write('test_results', 'core.log', 'tampered');
  assert.throws(() => validateReleaseEvidence(f.root, f.entries, f.source), /hash mismatch/);
});
test('failed test, wrong source and wrong flagship seed are rejected', t => {
  const f = fixture(t);
  f.run.checks[0].exitCode = 1;
  f.write('test_results', 'native-verification.json', f.run);
  assert.throws(() => validateReleaseEvidence(f.root, f.entries, f.source), /failed or incomplete/);
  f.run.checks[0].exitCode = 0;
  f.run.sourceCommit = 'd'.repeat(40);
  f.write('test_results', 'native-verification.json', f.run);
  assert.throws(() => validateReleaseEvidence(f.root, f.entries, f.source), /clean render revision/);
  f.run.sourceCommit = f.source.commit;
  f.write('test_results', 'native-verification.json', f.run);
  f.comparisons[0].seed++;
  f.write('before_after', 'flagship-comparisons.json', f.comparisons);
  assert.throws(() => validateReleaseEvidence(f.root, f.entries, f.source), /source\/seed mismatch/);
});
test('Factory Run uses completed runs without changing ordinary lap mode', () => {
  assert.equal(hud.scoreUnit({ winCondition: 'most_laps', arena: { course: {} } }), 'COMPLETED RUNS');
  assert.equal(hud.scoreUnit({ winCondition: 'most_laps' }), 'LAPS');
});
test('mechanical emphasis can push in only while all active balls fit', () => {
  const state = { arena: { leftX: 0, rightX: 900, topY: 0, bottomY: 1400 },
    winCondition: 'most_laps', simTime: 5, balls: [{ x: 440, y: 680, radius: 20 }, { x: 480, y: 740, radius: 20 }] };
  const plain = CameraDirector.marbleLayout(state, 1080, 1920, { zoom: 1 });
  const focus = CameraDirector.marbleLayout(state, 1080, 1920, { zoom: 1.15, reason: 'multiplication_emphasis' });
  assert.ok(focus.scale > plain.scale);
  assert.equal(focus.focus, true);
  const editorial = CameraDirector.marbleLayout(state, 1080, 1920, { zoom: 1.15, reason: 'multiplication_impact' });
  assert.deepEqual(editorial, focus);
  const v = focus.viewport;
  for (const b of state.balls) {
    assert.ok(focus.x + (b.x - b.radius - focus.left) * focus.scale >= v.x);
    assert.ok(focus.x + (b.x + b.radius - focus.left) * focus.scale <= v.x + v.width);
    assert.ok(focus.y + (b.y - b.radius - focus.top) * focus.scale >= v.y);
    assert.ok(focus.y + (b.y + b.radius - focus.top) * focus.scale <= v.y + v.height);
  }
  state.balls = [{ x: 20, y: 20, radius: 10 }, { x: 880, y: 1380, radius: 10 }];
  const spread = CameraDirector.marbleLayout(state, 1080, 1920, { zoom: 1.15, reason: 'comeback_emphasis' });
  assert.equal(spread.focus, false);
});

test('native audit cannot be replaced after verification', t => {
  const f = fixture(t);
  f.write('code_review', 'component-audit.json', { modules: [{file:'different.js'}], oversized: [], unreachableFromKnownRoots: [] });
  assert.throws(() => validateReleaseEvidence(f.root, f.entries, f.source), /hash mismatch/);
});
test('near miss captions only describe actual narrow gate clearance', () => {
  const state = {mode:'impossible_gate',simTime:5,events:[{type:'near_miss',time:4.8,data:{gateId:'narrow_gate_0',clearance:4}}]};
  assert.equal(hud.currentMoment(state).text,'BARELY THROUGH!');
  state.events[0].data = {reason:'safe_zone_edge'};
  assert.equal(hud.currentMoment(state),null);
});
test('low-motion parser retains trailing intervals and contact sheets include the end', () => {
  const log = 'lavfi.freezedetect.freeze_start: 7.9\nlavfi.freezedetect.freeze_end: 8.6\nlavfi.freezedetect.freeze_start: 9.2';
  const intervals = MediaValidator.parseLowMotionIntervals(log,10);
  assert.equal(intervals.length,2);
  assert.equal(intervals[1].end,10);
  const frames=contactSheetFrames(976);
  assert.equal(frames[0],0);
  assert.equal(frames.at(-1),975);
  assert.equal(new Set(frames).size,9);
  assert.throws(()=>contactSheetFrames(8));
});

test('creative rubric rejects inflated totals and out-of-range dimensions',t=>{
  const f=fixture(t);
  f.rubric.flagships[0].total=85;
  f.write('code_review','creative-rubric.json',f.rubric);
  assert.throws(()=>validateReleaseEvidence(f.root,f.entries,f.source),/creative total/);
  f.rubric.flagships[0].total=101;f.rubric.flagships[0].scores.sound=9;
  f.write('code_review','creative-rubric.json',f.rubric);
  assert.throws(()=>validateReleaseEvidence(f.root,f.entries,f.source),/invalid rubric dimension/);
});
test('gate caption communicates actual passage, not an invented event',()=>{
  const state={mode:'impossible_gate',simTime:5,events:[{type:'gate',time:4.9,data:{gateId:'narrow_gate_1',newWidth:80}}]};
  assert.equal(hud.currentMoment(state).text,'GATE CLEARED!');
  state.events[0].data={gateId:'finish_gate'};
  assert.equal(hud.currentMoment(state).text,'MADE IT THROUGH!');
  state.events[0].data={gateId:'other'};
  assert.equal(hud.currentMoment(state),null);
});

test('safe camera interpolation eases both entry and exit',()=>{
  const state={arena:{leftX:0,rightX:900,topY:0,bottomY:1400},winCondition:'most_laps',simTime:5,
    balls:[{x:440,y:680,radius:20},{x:480,y:740,radius:20}]};
  const plain=CameraDirector.marbleLayout(state,1080,1920,{zoom:1});
  const focus=CameraDirector.marbleLayout(state,1080,1920,{zoom:1.15,reason:'multiplication_impact'});
  const enter=CameraDirector.smoothMarbleFocus(plain,focus,state,1/60);
  assert.ok(enter.scale>plain.scale && enter.scale<focus.scale);
  const exit=CameraDirector.smoothMarbleFocus(focus,plain,state,1/60);
  assert.ok(exit.scale>plain.scale && exit.scale<focus.scale && exit.focus);
  const spread={...state,balls:[{x:20,y:20,radius:10},{x:880,y:1380,radius:10}]};
  const target=CameraDirector.marbleLayout(spread,1080,1920,{zoom:1});
  const fallback=CameraDirector.smoothMarbleFocus(focus,target,spread,1/60);
  assert.deepEqual(fallback,target);
});
test('opening team colours match the respective side and final hooks fit',()=>{
  const draws=[];
  const ctx=new Proxy({fillText(word,x,y,maxWidth){draws.push({word,colour:this.fillStyle,maxWidth});},
    measureText(word){return{width:String(word).length*18};}},
    {get(o,k){return k in o?o[k]:(()=>{});}});
  hud.kineticWords(ctx,'2 vs 37',100,20,150,90,'#fff',0.5,['#00f','#f00'],1);
  assert.deepEqual(draws.map(x=>x.colour),['#00f','#fff','#f00']);
  draws.length=0;
  hud.kineticWords(ctx,'A VERY LONG HEADLINE',50,20,100,90,'#fff',0.5,null,1);
  assert.ok(draws.reduce((n,x)=>n+x.maxWidth-2,0)<=100);
});
test('viewer cues use actual reinforcement count and shield events',()=>{
  const state={mode:'comeback_machine',simTime:5,events:[{type:'comeback_trigger',time:4.9,data:{reinforcements:7}}]};
  assert.equal(hud.currentMoment(state).text,'+7 BALLS!');
  state.events[0].data={reinforcements:0};
  assert.equal(hud.currentMoment(state).text,'FACTORY UNLOCKED!');
  state.mode='split_vs_shield';state.events[0].type='shield_block';
  assert.equal(hud.currentMoment(state).text,'SHIELD BLOCK!');
});

test('recent baseline evidence and vulnerability counts are checked',t=>{
  const f=fixture(t);
  fs.unlinkSync(path.join(f.root,'before_after',f.recent[0].comparisonFile));
  assert.throws(()=>validateReleaseEvidence(f.root,f.entries,f.source),/missing\/empty/);
  f.write('before_after',f.recent[0].comparisonFile,'synthetic recent comparison');
  const check=f.run.checks.find(c=>c.id==='dependency-audit');
  check.sha256=f.write('test_results',check.log,{metadata:{vulnerabilities:{info:0,low:0,moderate:0,high:1,critical:0,total:1}}});
  f.write('test_results','native-verification.json',f.run);
  assert.throws(()=>validateReleaseEvidence(f.root,f.entries,f.source),/dependency audit reports/);
});
test('unlistened audio is explicitly unscored',t=>{
  const f=fixture(t),r=f.rubric.flagships[0];
  r.audioReview='NOT_LISTENED';
  f.write('code_review','creative-rubric.json',f.rubric);
  assert.throws(()=>validateReleaseEvidence(f.root,f.entries,f.source),/unlistened audio/);
  r.scores.sound=null;r.total=null;r.visualSubtotal=92;
  f.write('code_review','creative-rubric.json',f.rubric);
  assert.equal(validateReleaseEvidence(f.root,f.entries,f.source).manualReviewRequired,true);
});
test('configured comeback threshold and survival final arena are truthful',()=>{
  const state={scoringVersion:2,concept:{rules:{comebackThreshold:.35}},winCondition:'most_laps'};
  assert.equal(hud.comebackRule(state),'35% BEHIND UNLOCKS CLONES · MOST LAPS');
  state.concept.rules.comebackThreshold=.5;
  assert.ok(hud.comebackRule(state).startsWith('50%'));
  const survival={arena:{leftX:0,rightX:900,topY:0,bottomY:1400},winCondition:'last_standing',
    simTime:5,balls:[{x:50,y:50,radius:10}]};
  const focus=CameraDirector.marbleLayout(survival,1080,1920,{zoom:1.15});
  assert.ok(focus.focus);
  survival.isFinished=true;
  const end=CameraDirector.marbleLayout(survival,1080,1920,{zoom:1.15});
  assert.equal(end.focus,false);
  assert.deepEqual(CameraDirector.smoothMarbleFocus(focus,end,survival,1/60),end);
});
test('portable evidence names exclude paths and Windows device names',()=>{
  for(const name of ['../escape','a/b','a\\b','CON','NUL.txt','LPT1.log','ending.','space name'])
    assert.equal(portableName(name),false);
  assert.equal(portableName('valid-file_01.json'),true);
});

test('gate congestion compression protects real events, score changes and ending',()=>{
  const {gatePacingZones}=require('../core/production/editorial-engine');
  const trace=Array.from({length:9},(_,i)=>({time:8+i*.5,active:22,stalled:14,
    teams:[{id:'left',score:i>=6?5:4},{id:'right',score:3}]}));
  const events=[{type:'near_miss',time:8.5},{type:'gate',time:10.5},{type:'finish',time:12}];
  const zones=gatePacingZones(trace,events);
  assert.ok(zones.length>0);
  for(const z of zones){
    assert.equal(z.recommendedSpeed,1.7); // Semantic pacing; event/ending protection below is unchanged.
    assert.ok(z.endTime<=10.75);
    for(const e of events)assert.ok(z.endTime<=e.time-.2+1e-6||z.startTime>=e.time+.3-1e-6);
  }
  assert.deepEqual(gatePacingZones(trace.map(s=>({...s,stalled:3})),events),[]);
  assert.deepEqual(gatePacingZones([],events),[]);
});

test('frame count requires completed FFmpeg progress and ignores partial output',()=>{
  assert.equal(MediaValidator.parseProgressFrames('frame=12\nprogress=continue\nframe=976\nprogress=end\n'),976);
  assert.equal(MediaValidator.parseProgressFrames('frame=12\nprogress=continue\n'),null);
  assert.equal(MediaValidator.parseProgressFrames('progress=end\n'),null);
});
