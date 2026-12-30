'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {GeminiClient}=require('../core/ai-director/gemini-client');
const {parseArgs,directions,applyDirection,planDirections,runBatch}=require('../scripts/batch-marble-lab');
const {BatchIndex,validateBatchName,slotTimes}=require('../core/publishing/batch-index');
const {sha256}=require('../scripts/lib/marble-release-evidence');
const {hashJSON}=require('../games/marble-lab/production/render-evidence');
const models={status:200,json:{models:[{name:'models/gemini-2.5-flash',supportedGenerationMethods:['generateContent']}]}};
test('Gemini uses key header, caps output, ignores thought parts and reports usage',async()=>{
  const g=new GeminiClient({apiKey:'test-secret',request:async(o,b)=>{
    assert.equal(o.headers['x-goog-api-key'],'test-secret');assert.ok(!o.path.includes('test-secret'));
    if(o.method==='GET')return models;
    assert.equal(JSON.parse(b).generationConfig.maxOutputTokens,4096);
    return {status:200,json:{usageMetadata:{promptTokenCount:10,candidatesTokenCount:5,thoughtsTokenCount:3},
      candidates:[{content:{parts:[{thought:true,text:'not JSON'},{text:'{"ok":true}'}]}}]}};
  }});
  assert.deepEqual(await g.generateJsonWithRetry('p',{maxOutputTokens:4096}),{ok:true});
  assert.deepEqual(g.usage,{requests:1,promptTokens:10,outputTokens:5,thoughtTokens:3});
});
test('Gemini quota failure does not burn retries or switch to arbitrary models',async()=>{
  let calls=0;const g=new GeminiClient({apiKey:'test-secret',request:async(o)=>{
    if(o.method==='GET')return models;calls++;return {status:429,headers:{'retry-after':'120'},json:{}};
  }});
  await assert.rejects(g.generateJsonWithRetry('p'),/quota/);
  assert.equal(calls,1);assert.equal(g.available,false);
  await assert.rejects(g.generateJsonWithRetry('p'),/quota/);assert.equal(calls,1);
});
test('batch planning only permits valid permutation and known hooks',async()=>{
  const rows=directions(3);
  assert.equal(applyDirection(rows,{order:[{index:0,hook:'bad'}]}),null);
  assert.equal(applyDirection(rows,{order:rows.map(()=>({index:0,hook:'direct_prediction'}))}),null);
  const result=await planDirections({ai:true,count:3},{available:true,model:'fake',usage:{requests:1},generateJsonWithRetry:async()=>({
    order:[2,0,1].map(index=>({index,hook:'direct_prediction'}))})});
  assert.equal(result.source,'gemini');assert.equal(result.rows[0].experience,rows[2].experience);
  assert.throws(()=>parseArgs(['--count','91']));
  assert.throws(()=>parseArgs(['--seed','4294967295','--count','2']));
});
test('batch index rejects unsafe names, invalid schedules and corruption',t=>{
  for(const name of ['..','../x','2026-99','CON','x.'])assert.throws(()=>validateBatchName(name));
  assert.throws(()=>slotTimes({BATCH_POST_TIMES:'99:99'}));
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'batch-index-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  fs.mkdirSync(path.join(root,'batches'));fs.writeFileSync(path.join(root,'batches/2026-12.json'),'{bad');
  assert.throws(()=>new BatchIndex('2026-12',{dataDir:root}));
});
test('local batch qualifies once, reuses browser, resumes by checksum and never re-renders completed jobs',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'marble-batch-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const source={commit:'a'.repeat(40),tree:'b'.repeat(40),dirty:false};
  let qualified=0,renders=0,launches=0,closes=0,holdNext=false;
  const spec=o=>({mode:o.mode,seed:o.seed,openingHook:{style:o.hook,headline:'TEST RACE'},rules:{courseLayout:o.experience,arenaRevision:4,
    winCondition:'most_laps',targetDurationSeconds:14},competitors:[{id:'left',initialCount:1,radius:14,mass:1,speedMultiplier:1,abilities:['multiply_on_hit']},
    {id:'right',initialCount:30,radius:8,mass:.8,speedMultiplier:1.6,abilities:['speed_boost']}]});
  // Fixture files are not real MP4s: the stamp is a trailer line, read back the same way.
  const fakeStamp={stampVideo:(input,output,id)=>{fs.writeFileSync(output,Buffer.concat([fs.readFileSync(input),Buffer.from('\nstamp:'+id)]));return output;},
    readStamp:f=>{const m=/stamp:(BP-[A-Z0-9-]+)$/.exec(fs.readFileSync(f,'utf8'));return m?m[1]:null;},
    validateVideo:async()=>({valid:true,exactFrameCount:600,truePeakDbtp:-2,loudnessLufs:-13.5})};
  const deps={...fakeStamp,dataDir:path.join(root,'memory'),loadTrendSnapshot:async()=>null,sourceIdentity:()=>source,qualify:async(o)=>{qualified++;return{recommendedSeed:o.seed,
    candidates:[{seed:o.seed,passed:true,heuristicScore:80,winnerId:'left',conceptSpec:spec(o),metrics:{marginRatio:.1}}]};},
    browserApi:{createRenderBrowser:async()=>{launches++;return{connected:true};},closeRenderBrowser:async b=>{if(b)closes++;}},
    renderer:{parseArgs:args=>({mode:args[1],experience:args[3],hook:args[7]}),runMarbleLabRender:async o=>{
      renders++;fs.mkdirSync(o.out,{recursive:true});
      const mp4Path=path.join(o.out,'video.mp4'),evidencePath=path.join(o.out,'video_evidence.json');
      fs.writeFileSync(mp4Path,'synthetic fixture only');const hash=sha256(mp4Path);
      const coverPath=path.join(o.out,'video_cover.jpg');fs.writeFileSync(coverPath,'synthetic cover fixture only');
      const cover={file:'video_cover.jpg',frameIndex:27,videoTime:.45,sha256:sha256(coverPath),selectionPolicy:'bounded_opening_composition_v1',
        candidates:[0,12,27,42,57,69].map(frameIndex=>({frameIndex,score:.5,visibility:.5,balance:.5,focus:.5,detail:.5,color:.5}))};
      const validation={valid:true,bitstreamVerified:true,width:1080,height:1920,fps:60,videoCodec:'h264',audioCodec:'aac',loudnessLufs:-13.5,exactFrameCount:600,blackFrameScan:{verified:true,intervals:[]},lowMotionScan:{verified:true,intervals:holdNext?[{start:3,end:6}]:[]},
        hasAudio:true,truePeakDbtp:-2,sha256:hash,filePath:'video.mp4'};
      fs.writeFileSync(evidencePath,JSON.stringify({source,seed:o.seed,mode:o.mode,experience:o.experience,fps:60,frameCount:600,timeline:{finishVideoTime:9,coverPolicy:'live_opening_no_spoiler',coverFrameVideoSeconds:.45},cover,
        conceptSpec:spec(o),events:[],eventHash:hashJSON([]),browserEventHash:hashJSON([]),competitionTrace:[],traceHash:hashJSON([]),browserTraceHash:hashJSON([]),result:{isFinished:true,winnerId:'left',isDraw:false},qualityReport:{profile:'QUICK',passed:true,issues:[]},frameTransport:{finished:true,failed:false,acceptedCount:600},validation}));
      return{mp4Path,evidencePath,validation};
    }}};
  const o=parseArgs(['--count','2','--out',root,'--plan-only']);
  await runBatch(o,deps);assert.equal(qualified,2);assert.equal(renders,0);
  o.planOnly=false;const done=await runBatch(o,deps);assert.ok(done.jobs.every(j=>j.status==='completed'));
  assert.equal(launches,1);assert.equal(closes,1);assert.equal(renders,2);
  const index=JSON.parse(fs.readFileSync(path.join(root,'marble_batch_index.json'),'utf8'));
  assert.equal(index.videos,2);assert.ok(index.entries.every(e=>e.youtube.title&&e.instagram.caption&&e.attention.actualRetention===null));
  // Each video carries its permanent ID in its files, its kit, its stamp and the register.
  assert.ok(index.entries.every(e=>/^BP-\d{8}-\d{6}-ML-MVS-[0-9A-Z]{6}$/.test(e.id)||/^BP-\d{8}-\d{6}-ML-[A-Z]{3}-[0-9A-Z]{6}$/.test(e.id)));
  assert.ok(index.entries.every(e=>e.files.cover.endsWith('/'+e.id+'.jpg')&&e.files.video.endsWith('/'+e.id+'.mp4')));
  assert.ok(index.entries.every(e=>fakeStamp.readStamp(path.join(root,e.files.video))===e.id));
  {const {VideoRegister}=require('../core/production/video-register');const reg=new VideoRegister({dir:path.join(root,'memory')});
    for(const e of index.entries){const row=reg.get(e.id);assert.equal(row.status,'awaiting_review');assert.equal(row.genre.finishType,'target_laps');assert.equal(row.genre.path,'marble_batch');}
    reg.close();}
  const coverPath=path.join(root,done.jobs[0].directory,done.jobs[0].cover);
  fs.writeFileSync(coverPath,'tampered');await assert.rejects(runBatch(o,deps),/cover mismatch/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(root,'marble_batch_index.json'),'utf8')).videos,0);
  fs.writeFileSync(coverPath,'synthetic cover fixture only');
  assert.ok(fs.readFileSync(path.join(root,'marble_batch_index.csv'),'utf8').includes('youtube_hashtags'));
  await runBatch(o,deps);assert.equal(renders,2);assert.equal(qualified,2);
  const saved=JSON.parse(fs.readFileSync(path.join(root,'batch.json'),'utf8'));
  saved.jobs[1].status='qualified';fs.writeFileSync(path.join(root,'batch.json'),JSON.stringify(saved));
  const recovered=await runBatch(o,deps);assert.equal(recovered.jobs[1].status,'completed');assert.equal(renders,2);
  // New batch on isolated memory: a real low-motion hold remains rejected on resume.
  const heldRoot=path.join(root,'held');holdNext=true;
  const heldOpts=parseArgs(['--count','1','--out',heldRoot]);
  const heldDeps={...deps,dataDir:path.join(heldRoot,'memory')};
  const held=await runBatch(heldOpts,heldDeps);
  assert.equal(held.jobs[0].status,'rejected');assert.equal(held.jobs[0].motionReview.status,'HOLD_FOR_CREATIVE_REVIEW');
  assert.equal(JSON.parse(fs.readFileSync(path.join(heldRoot,'marble_batch_index.json'),'utf8')).videos,0);
  const afterHold=renders;await runBatch(heldOpts,heldDeps);assert.equal(renders,afterHold);
  // Simulate a crash after durable DB hold but before manifest publication.
  const heldManifest=path.join(heldRoot,'batch.json');
  const interrupted=JSON.parse(fs.readFileSync(heldManifest,'utf8'));
  interrupted.jobs[0].status='qualified';
  for(const key of ['directory','video','evidence','sha256','motionReview','error'])delete interrupted.jobs[0][key];
  fs.writeFileSync(heldManifest,JSON.stringify(interrupted));
  const resumedHold=await runBatch(heldOpts,heldDeps);
  assert.equal(resumedHold.jobs[0].status,'rejected');
  assert.equal(resumedHold.jobs[0].video,held.jobs[0].video);
  assert.equal(resumedHold.jobs[0].directory,held.jobs[0].directory);
  assert.equal(renders,afterHold);
  fs.writeFileSync(path.join(root,done.jobs[0].directory,done.jobs[0].video),'tampered');
  await assert.rejects(runBatch(o,deps),/evidence mismatch/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(root,'marble_batch_index.json'),'utf8')).videos,0);
});

test('history append survives a torn final JSON line',t=>{
  const {IdeaHistory}=require('../core/ai-director/idea-history');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'torn-history-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const h=new IdeaHistory(root);h.append({id:'first'});
  fs.appendFileSync(h.historyFile,'{"id":');
  h.append({id:'next'});
  assert.deepEqual(new IdeaHistory(root).all().map(r=>r.id),['first','next']);
});
