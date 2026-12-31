'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {schedule,formats,MAX_WINDOWS,genericCandidate,gameConfig,hashJSON}=require('../scripts/lib/mixed-duration-plan');
const {planEpisode,assertMedia,atomic}=require('../scripts/lib/mixed-episode');
const {parseArgs,runBatch,validatePlan,kitFor}=require('../scripts/batch-mixed');
const {selectMusicStyle,renderMusicBed}=require('../core/audio/music-direction');
const {immersiveEvents}=require('../core/audio/immersive-events');
const {GameRegistry}=require('../core/engine/registry');
const {storyOptions}=require('../core/narrative/shorts-script');
const temp=t=>{const p=fs.mkdtempSync(path.join(os.tmpdir(),'mixed-batch-test-'));t.after(()=>fs.rmSync(p,{recursive:true,force:true}));return p;};
const source={commit:'a'.repeat(40),tree:'b'.repeat(40),dirty:false};
const {VideoRegister}=require('../core/production/video-register');
// Test files are not real MP4s: the stamp is a trailer line, read back the same way.
const fakeStamp={stampVideo:(input,output,id)=>{fs.writeFileSync(output,Buffer.concat([fs.readFileSync(input),Buffer.from('\nstamp:'+id)]));return output;},
  readStamp:f=>{const m=/stamp:(BP-[A-Z0-9-]+)$/.exec(fs.readFileSync(f,'utf8'));return m?m[1]:null;}};
function mockRound(j,seed,profile,seconds){
  const result={winner:'verified result',finishTime:seconds-1,isFinished:true};
  return {kind:j.game==='marble_lab'?'marble':'generic',seed,profile,frameCount:seconds*60,duration:seconds,finishTime:seconds-1,
    story:storyOptions({game:j.game,experience:j.experience,events:[],result,duration:seconds,finishTime:seconds-1,seed}),
    audioStyle:selectMusicStyle('immersive',j.experience||j.game,seed),fullResult:result,result,eventHash:'e'.repeat(64),resultHash:hashJSON(result),traceHash:'t'.repeat(64),conceptHash:'c'.repeat(64),
    config:j.game==='marble_lab'?null:gameConfig(j,seed,profile)};
}
test('60/90-video plans cover the curated rotation, with nonoverlapping bounded seed windows',()=>{
  for(const count of [60,90]){
    const config={count,seed:1337,candidates:12,profile:'MIXED'},one=schedule(config);
    assert.deepEqual(one,schedule(config));
    assert.equal(one.length,count);assert.deepEqual([...new Set(one.map(j=>j.game))].sort(),['brick_breaker','marble_lab','mega_plinko','multi_race','suika_game']);
    assert.equal(one.filter(j=>j.profile==='EXTENDED').length,count/5);
    assert.equal(one.filter(j=>j.profile==='STANDARD').length,count*2/5);
    assert.equal(one.filter(j=>j.profile==='QUICK').length,count*2/5);
    assert.equal(new Set(one.filter(j=>j.game==='marble_lab').map(j=>j.experience)).size,4);
    assert.equal(new Set(one.map(j=>j.profile)).size,3);
    for(let i=1;i<count;i++)assert.equal(one[i].firstSeed-one[i-1].firstSeed,config.candidates*MAX_WINDOWS);
    assert(one.every(x=>x.gameStatus&&x.status==='pending'));
    for(const f of formats()){const variants=one.filter(x=>x.game===f.game&&x.experience===f.experience);assert(new Set(variants.map(x=>x.profile)).size>=2);}
  }
  assert.throws(()=>parseArgs(['--count','91']));assert.throws(()=>parseArgs(['--seed','4294967295']));
  assert.throws(()=>parseArgs(['--profile','horizontal']));
});
test('native longer episode selected when it qualifies; fallback uses distinct complete rounds without padding',async t=>{
  const dir=temp(t),job=schedule({count:1,seed:100,candidates:2,profile:'EXTENDED',game:'mega_plinko'})[0];
  const long=await planEpisode(job,dir,async (j,s,p)=>mockRound(j,s,p,52));
  validatePlan(job,long);assert.equal(long.rounds.length,1);assert.equal(long.totalFrames,52*60);
  const fallback=await planEpisode(job,dir,async(j,s,p)=>p==='QUICK'?mockRound(j,s,p,16):null);
  validatePlan(job,fallback);assert.equal(fallback.rounds.length,3);assert.equal(fallback.totalFrames,48*60);
  assert.equal(new Set(fallback.rounds.map(r=>r.seed)).size,3);
  const rejected=await planEpisode(job,dir,async()=>null);assert.equal(rejected.rounds.length,0);assert.equal(rejected.tested,MAX_WINDOWS*job.candidates);
  const bad=structuredClone(fallback);bad.rounds[1].seed=bad.rounds[0].seed;assert.throws(()=>validatePlan(job,bad));
  const kit=kitFor({...job,plan:fallback},source,'test',{loudnessLufs:-14,truePeakDbtp:-3});
  assert.equal(kit.result.winner,null);assert.equal(kit.result.rounds.length,3);assert.equal(kit.attention.actualRetention,null);
});
test('plan-only 90 slots persist plan, resume without requalifying, reject source/settings changes',async t=>{
  const dir=temp(t),o=parseArgs(['--count','90','--seed','1337','--out',dir,'--plan-only']);
  let calls=0;
  const deps={sourceIdentity:()=>source,dataDir:temp(t),planEpisode:async j=>{calls++;const d={QUICK:16,STANDARD:29,EXTENDED:52}[j.profile];return {rounds:[mockRound(j,j.firstSeed,j.profile,d)],totalFrames:d*60,tested:1,errors:[]};}};
  let state=await runBatch(o,deps);assert.equal(calls,90);assert(state.jobs.every(j=>j.status==='qualified'));
  state=await runBatch({...o,seed:null},deps);assert.equal(calls,90);assert.equal(state.jobs.length,90);
  await assert.rejects(()=>runBatch({...o,count:60},deps),/settings/);
  await assert.rejects(()=>runBatch(o,{...deps,sourceIdentity:()=>({...source,dirty:true})}),/clean/);
  assert(!fs.existsSync(path.join(dir,'.mixed-batch.lock')));
});
test('real Suika cooldown loads subsequent fruit, continues action and replays deterministically',()=>{
  const job=formats().find(x=>x.game==='suika_game');
  const a=genericCandidate(job,1234,'QUICK',{min:10,max:22}),b=genericCandidate(job,1234,'QUICK',{min:10,max:22});
  assert(a);assert.deepEqual(a,b);assert(a.fullResult.mergesCount>4);assert(a.longestGap<6);
  const g=GameRegistry.createGame(a.config);for(let i=0;i<600;i++)g.step(1/60);
  assert(g.getEvents().filter(e=>e.type==='gate_chime').length>=3);
});
test('real generic clip is bounded by actual result and leaves original deadline intact',()=>{
  const job=formats(true).find(x=>x.game==='mob_multiplier_rush'),p=genericCandidate(job,1234,'STANDARD',{min:8,max:40});
  assert(p);assert(p.duration<p.config.durationSeconds);assert(p.duration-p.finishTime<=1.22);assert(p.resultHash===hashJSON(p.result));
});
test('immersive procedural score is deterministic, stereo, varied by game/seed, bounded and finite for long durations',()=>{
  const sr=8000,duration=60,n=sr*duration;
  const render=(seed,style='immersive_suspense',gain=1)=>{const b={n,dryL:new Float32Array(n),dryR:new Float32Array(n)};const duck=new Float32Array(n).fill(1);duck.fill(.2,sr*20,sr*21);
    renderMusicBed({bus:b,sampleRate:sr,duck,duration,style,seed,finishAt:57,dramaTimes:[1,15,23,35,55],gain});return b;};
  const a=render(2),b=render(2),c=render(3),d=render(2,'immersive_airy'),off=render(2,'immersive_suspense',0);
  assert.deepEqual(a.dryL,b.dryL);assert.notDeepEqual(a.dryL,a.dryR);assert.notDeepEqual(a.dryL,c.dryL);assert.notDeepEqual(a.dryL,d.dryL);
  let peak=0;for(const v of a.dryL){assert(Number.isFinite(v));peak=Math.max(peak,Math.abs(v));}assert(peak>.01&&peak<.8);
  assert(a.dryL[0]===0&&Math.abs(a.dryL.at(-1))<.001);assert(off.dryL.every(v=>v===0));
  assert.equal(selectMusicStyle('immersive','brick_breaker',2),'immersive_mechanical');
  assert.equal(selectMusicStyle('auto','brick_breaker',2),'mechanical'); // legacy auto preserved
});
test('immersive audio maps authoritative timings without altering source trace or duplicating finish',()=>{
  const input=[{type:'gate_chime',time:1},{type:'bounce',time:2},{type:'multiplication_major',time:3}];
  const before=JSON.stringify(input),mapped=immersiveEvents(input,{finishTime:4},5);
  assert.equal(JSON.stringify(input),before);assert.deepEqual(mapped.map(e=>[e.type,e.time]),[['gate',1],['impact',2],['multiplication',3],['finish',4]]);
  assert.equal(immersiveEvents([...input,{type:'finish',time:4}],{finishTime:4},5).filter(e=>e.type==='finish').length,1);
});
test('completed artifacts are reused, failed round attempts retry, tampered output fails closed',async t=>{
  const dir=temp(t),o=parseArgs(['--count','2','--seed','1337','--game','mega_plinko','--profile','QUICK','--out',dir]);
  const digest=f=>require('../scripts/lib/marble-release-evidence').sha256(f);
  const valid=(f,n)=>({valid:true,validationPass:'combined_av',filePath:path.basename(f),sha256:digest(f),bitstreamVerified:true,exactFrameCount:n,width:1080,height:1920,fps:60,videoCodec:'h264',audioCodec:'aac',hasAudio:true,
    truePeakDbtp:-3,loudnessLufs:-14,durationSeconds:n/60,blackFrameScan:{verified:true,intervals:[]}});
  let renders=0,assemblies=0;
  const dataDir=temp(t);
  const deps={sourceIdentity:()=>source,dataDir,...fakeStamp,validateVideo:async(f,spec)=>valid(f,spec.minFrames),
    planEpisode:async j=>({rounds:[mockRound(j,j.firstSeed,j.profile,16)],totalFrames:960,tested:1}),
    browserApi:{createRenderBrowser:async()=>({connected:true}),closeRenderBrowser:async()=>{}},
    renderRound:async(j,r,d,b,s)=>{renders++;fs.mkdirSync(d,{recursive:true});if(renders===1)throw Error('transient test failure');
      const video=path.join(d,'video.mp4'),cover=path.join(d,'cover.jpg');fs.writeFileSync(video,'video '+r.seed);fs.writeFileSync(cover,'cover '+r.seed);
      atomic(path.join(d,'round.json'),{source:s,planHash:hashJSON(r),video:'video.mp4',cover:'cover.jpg',coverHash:digest(cover),
        coverFrameSeconds:0.5,validation:valid(video,r.frameCount),proof:{eventHash:r.eventHash,resultHash:r.resultHash,audioStyle:r.audioStyle}});
    },
    assemble:async(d,rs,n)=>{assemblies++;const video=path.join(d,'episode.mp4'),cover=path.join(d,'cover.jpg');fs.copyFileSync(rs[0].video,video);fs.copyFileSync(rs[0].cover,cover);return {validation:valid(video,n),coverHash:digest(cover)};}
  };
  let state=await runBatch(o,deps);assert(state.jobs.every(j=>j.status==='completed'));assert.equal(renders,3);assert.equal(assemblies,2);
  state=await runBatch(o,deps);assert.equal(renders,3);assert.equal(assemblies,2);
  const index=JSON.parse(fs.readFileSync(path.join(dir,'mixed_batch_index.json')));
  assert.equal(index.videos,2);
  // Every finished video has a permanent ID in its file names, its kit, its stamp and the register.
  const reg=new VideoRegister({dir:dataDir});
  for(const e of index.entries){
    assert.match(e.id,/^BP-\d{8}-\d{6}-MP-STD-[0-9A-Z]{6}$/);
    assert.equal(e.files.video,String(e.order).padStart(3,'0')+'/'+e.id+'.mp4');
    assert.equal(fakeStamp.readStamp(path.join(dir,e.files.video)),e.id);
    const row=reg.get(e.id);
    assert.equal(row.status,'awaiting_review');assert.equal(row.genre.game,'mega_plinko');assert.equal(row.genre.finishType,'pocket_target');
    assert.equal(row.fileSha256,digest(path.join(dir,e.files.video)));
    assert.match(e.youtube.description,new RegExp('Ref '+e.id+'$'));
    assert.throws(()=>reg.assertReleasable(e.id),/listen/);
  }
  reg.close();
  assert.equal(new Set(index.entries.map(e=>e.id)).size,2);
  assert(!fs.existsSync(path.join(dir,'001','episode.mp4')));
  const file=path.join(dir,'001','episode.json');
  const record=JSON.parse(fs.readFileSync(file,'utf8'));
  atomic(file,{...record,coverFrameSeconds:1.1});
  await assert.rejects(()=>runBatch(o,deps),/cover time/);
  atomic(file,record);
  fs.appendFileSync(path.join(dir,index.entries[0].files.video),'tampered');
  await assert.rejects(()=>runBatch(o,deps),/checksum/);
});

test('only creative motion holds consume replacement seeds, with a hard stop after three plans',async t=>{
  for(const [error,expected,status] of [['Gameplay low-motion hold',3,'rejected'],['Round replay proof mismatch',1,'failed']]){
    const o=parseArgs(['--out',temp(t),'--game','brick_breaker','--profile','QUICK','--count','1','--seed','50']);
    const seen=[];
    const dataDir=temp(t);
    const state=await runBatch(o,{
      sourceIdentity:()=>source,dataDir,
      browserApi:{createRenderBrowser:async()=>({connected:true}),closeRenderBrowser:async()=>{}},
      planEpisode:(j,d)=>planEpisode(j,d,async(j,s,p)=>mockRound(j,s,p,14)),
      renderRound:async(j,r)=>{seen.push(r.seed);throw Error(error);}
    });
    assert.equal(state.jobs[0].status,status);
    assert.equal(seen.length,expected);
    assert.equal(new Set(seen).size,expected);
    assert.equal(state.jobs[0].holds?.length||0,status==='failed'?0:3);
    assert.equal(state.jobs[0].error,error);
    // A held plan retires its ID and frees its seeds; a failed one keeps its ID for a retry.
    const reg=new VideoRegister({dir:dataDir});
    const rows=reg.list();reg.close();
    assert.equal(rows.length,expected);
    assert(rows.every(r=>r.status===(status==='failed'?'failed':'abandoned')));
    assert.equal(state.jobs[0].videoId??null,status==='failed'?rows[0].videoId:null);
  }
});
test('two deterministic brick boards clear cleanly, preserve the challenge and end only once',()=>{
  const {compileStory,validateScript}=require('../core/narrative/shorts-script');
  const {directedRound}=require('../scripts/batch-mixed');
  // Also keep direct survivor reporting covered at a tight 18s deadline.
  const tight=GameRegistry.createGame({...JSON.parse(fs.readFileSync(path.join(__dirname,'../configs/brick_sample.json'),'utf8')),gameType:'brick_breaker',seed:1354,fps:60,durationSeconds:18,ballCount:260});
  for(let i=0;i<18*60;i++){tight.step(1/60);if(tight.isFinished())break;}
  assert.equal(tight.getResult().bricksDemolished,41);
  assert.equal(tight.getResult().winner,'99% DAMAGE');
  const [job]=schedule({game:'brick_breaker',count:1,candidates:12,seed:1337,profile:'STANDARD'});
  const rounds=[1354,1361].map(seed=>genericCandidate(job,seed,'QUICK'));
  const script=compileStory(rounds);
  job.plan={rounds,script,totalFrames:rounds.reduce((n,r)=>n+r.frameCount,0)};
  validatePlan(job,job.plan);
  const first=directedRound(job,0),last=directedRound(job,1);
  assert.equal(first.episode.bridge,true);
  assert.equal(last.episode.bridge,false);
  assert.equal(last.episode.previous,'42 of 42');
  assert.equal(last.episode.cues[0].startMs,0);
  assert.match(last.episode.cues[0].text,/Round 2.*235 balls match a full clear/);
  assert.equal(first.episode.cues.at(-1).text,'All 42 bricks broken.');
  assert.equal(last.episode.cues.at(-1).text,'All 42 bricks broken.');
  assert.equal(first.fullResult.winner,'100% DAMAGE');
  assert.equal(last.fullResult.winner,'100% DAMAGE');
  const events=script.cues.filter(c=>c.kind==='event').map(c=>c.text);
  assert.equal(events.length,new Set(events).size);
  assert(!events.some(s=>s.includes('left')));
  const kit=kitFor(job,source,'test',{},1.6);
  assert(!/100%|42 of|subscribe/i.test(JSON.stringify(kit.youtube)));
  assert.equal(kit.result.winner,null);
  assert.match(kit.youtube.description,/280 and 235/);
  const altered=structuredClone(job.plan);
  altered.rounds[0].fullResult.bricksDemolished=41;
  assert.throws(()=>validatePlan(job,altered),/Authoritative result mismatch/);
  const changed=structuredClone(script);changed.cues.at(-1).text='41 of 42 bricks broken.';
  assert.throws(()=>validateScript(rounds,changed),/mismatch/);
});
test('default rotation excludes specialist runs without losing explicit access or accepting retired IDs',()=>{
  const manual=game=>schedule({game,seed:7,count:1,candidates:2})[0];
  assert.equal(manual('mob_multiplier_rush').game,'mob_multiplier_rush');
  assert.equal(manual('factory_run').experience,'factory_run');
  assert.equal(formats().length,8);
  assert.equal(formats(true).length,14);
  for(const game of ['sumo_arena','marble_run','canvas_tetris','knife_hit','multi_race_premium']){
    assert.throws(()=>manual(game),/Unknown/);
  }
});
test('cover candidates use exact frame times and stay clear of the finish',()=>{
  const {candidates}=require('../scripts/lib/episode-cover');
  for(const f of formats()){
    const frames=candidates(f.game,4);
    assert(frames.length>=2);
    assert(frames.every(x=>Number.isInteger(x)&&x>0&&x<3*60));
  }
});
test('immersive score has a count-in drop, a build into the real finish and an audible win stinger',()=>{
  const {arrangement}=require('../core/audio/immersive-score');
  const sr=8000,duration=14,finishAt=12,n=sr*duration;
  const bus={n,dryL:new Float32Array(n),dryR:new Float32Array(n)},duck=new Float32Array(n).fill(1);
  const a=renderMusicBed({bus,sampleRate:sr,duck,duration,style:'immersive_airy',seed:5,finishAt,dramaTimes:[],gain:.48});
  assert.deepEqual(a,arrangement(duration,finishAt,5));
  assert(a.drop>0&&a.drop<=.45&&a.buildFrom<finishAt&&a.buildFrom>=finishAt-1.6);
  const rms=(from,to)=>{let s=0,k=0;for(let i=Math.floor(from*sr);i<Math.floor(to*sr);i++){s+=bus.dryL[i]**2;k++;}return Math.sqrt(s/k);};
  const groove=rms(4,6);
  // Real dB jumps at the bed gain renders use (0.48), not merely 'louder':
  // the bed sits ~15 dB under narration and SFX, so small lifts vanish in the mix.
  const db=(x,y)=>20*Math.log10(x/y);
  assert(rms(.05,a.drop)>0,'count-in is not silent');
  assert(db(rms(a.drop,a.drop+.25),rms(.05,a.drop))>=6,'the drop lands at least 6 dB over the count-in');
  assert(db(rms(a.drop,a.drop+.25),groove)>=9,'the drop stands well above the groove');
  assert(db(rms(a.buildFrom+.5,finishAt-.12),groove)>=6,'the music builds into the finish');
  assert(db(rms(finishAt-.08,finishAt-.01),groove)<=-12,'a short breath of silence before the finish');
  assert(db(rms(finishAt,finishAt+.5),groove)>=6,'win stinger is clearly audible');
  // The video keeps only ~1s after the finish, so the stinger must resolve inside it.
  assert(db(rms(finishAt+1,finishAt+1.3),rms(finishAt,finishAt+.5))<=-12,'the stinger resolves within a second');
  assert(bus.dryL.every(Number.isFinite));
});
