'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createCopy,safeQuestion,publishingDirection}=require('../core/publishing/publishing-direction');
const {observations,validSnapshot,loadTrendSnapshot}=require('../core/publishing/trend-evidence');
const {buildMarblePostKit}=require('../core/publishing/post-kit');
const {entriesCsv,exportPublishingEntries}=require('../core/publishing/batch-index');
const {PROFILES,selectMusicStyle,renderMusicBed}=require('../core/audio/music-direction');
const {AudioSynthesizer}=require('../core/audio/audio-mixer');
const {AudioDirector}=require('../core/audio/audio-director');
const fixture=[{id:{videoId:'abcdefghijk'},snippet:{title:'Marble race #marblerace #multiplication #unrelated'}},
  {id:{videoId:'abcdefghijl'},snippet:{description:'Physics simulation #marblerace #multiplication #unrelated'}}];
test('source-backed tags expire, are mode-relevant, and never claim unverified trends',()=>{
  const now=Date.now(),trend={source:'youtube_data_api_recent_search',region:'IN',observedAt:new Date(now).toISOString(),tags:observations(fixture)};
  assert.equal(trend.tags.length,2);assert.ok(!trend.tags.some(t=>t.tag==='unrelated'));
  const input={left:{name:'CLONER',count:1},right:{name:'SWARM',count:100},mode:'race',rule:'Gates add or multiply balls.',
    direction:{captionStyle:'underdog',captionHook:'Which side are you backing?',hashtags:['#viral','#mathchallenge','#physics']},trend,now};
  const c=createCopy(input);
  assert.equal(c.youtubeTitle,'Can 1 CLONER beat 100 SWARM?');assert.equal(c.pinnedComment,'Which side are you backing?');
  assert.ok(c.hashtags.includes('#multiplication'));assert.ok(!c.hashtags.includes('#viral'));
  assert.equal(c.publishing.trendStatus,'observed_recent_youtube_search');assert.equal(c.publishing.instagramTrendStatus,'not_verified');
  assert.equal(createCopy({...input,now:now+86400000}).publishing.trendStatus,'evergreen_relevant');
  assert.equal(validSnapshot(trend,'IN',now+86400000),null);
  assert.equal(safeQuestion('Will the winner get 1000 dollars?'),null);
  assert.equal(safeQuestion('The red team wins!'),null);
  assert.equal(publishingDirection({hashtags:['#multiplication']},'last_marble_standing').hashtags.length,0);
});
test('trend provider uses bounded daily cache and explicit key, with no retry storm',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'trend-test-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const now=Date.now();let calls=0;
  const request=async(url,opts)=>{calls++;assert.ok(url.includes('order=viewCount'));assert.ok(!url.includes('SECRET'));assert.equal(opts.headers['x-goog-api-key'],'SECRET');return new Response(JSON.stringify({items:fixture}));};
  const a=await loadTrendSnapshot({dataDir:dir,key:'SECRET',region:'IN',now,request});
  const b=await loadTrendSnapshot({dataDir:dir,key:'SECRET',region:'IN',now:now+100,request});
  assert.deepEqual(a,b);assert.equal(calls,1);assert.equal(a.tags.length,2);
  const failing=async()=>{calls++;throw new Error('offline');};
  await loadTrendSnapshot({dataDir:dir,key:'SECRET',region:'US',now,request:failing});
  await loadTrendSnapshot({dataDir:dir,key:'SECRET',region:'US',now:now+100,request:failing});
  assert.equal(calls,2);
});
test('Marble batch publishing kit uses verified evidence and exports explicit unmeasured audience data',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'publishing-kit-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const evidence={mode:'multiplication_vs_speed',experience:'arena',fps:60,frameCount:840,
    conceptSpec:{mode:'multiplication_vs_speed',openingHook:{headline:'CAN 1 BEAT 36?'},competitors:[{id:'left',label:'CLONER',initialCount:1},{id:'right',label:'SWARM',initialCount:36}]},
    result:{winnerId:'left'},qualityReport:{profile:'QUICK',passed:true,metrics:{outputDuration:14,firstPayoffSeconds:.8,longestGapSeconds:1.5,marginRatio:.1,leadChanges:2,eventCounts:{multiplication:4,lead:2}}},
    audioDirection:{style:'playful',musicPolicy:'subtle',source:'original_procedural'},validation:{loudnessLufs:-13.5,truePeakDbtp:-3}};
  evidence.source={commit:'a'.repeat(40)};evidence.conceptSpec.seed=1027;
  evidence.timeline={coverFrameSeconds:.65,coverFrameVideoSeconds:.95};
  evidence.cover={file:'video_cover.jpg',frameIndex:57,videoTime:.95,sha256:'b'.repeat(64),selectionPolicy:'bounded_opening_composition_v1'};
  const kit=buildMarblePostKit({id:'sample',evidence,direction:{captionStyle:'underdog'},branding:{},policy:{}});
  assert.equal(kit.coverFrameSeconds,.95);
  assert.equal(kit.cover.frameIndex,57);
  assert.equal(kit.creativeIdentity.sourceCommit,evidence.source.commit);
  assert.equal(kit.creativeIdentity.seed,1027);
  assert.ok(kit.youtube.title.includes('Can 1 CLONER beat 36 SWARM?'));assert.ok(kit.youtube.title.includes('#shorts'));
  assert.equal(kit.result.winner,'CLONER');assert.ok(!/CLONER wins/.test(kit.youtube.description));
  assert.ok(Number.isFinite(kit.watchScore));assert.equal(kit.attention.actualRetention,null);
  assert.equal(kit.audio.integratedLufs,-13.5);assert.equal(kit.audio.truePeakDbtp,-3);
  const entry={order:1,id:kit.id,kit,files:{video:'one.mp4'},drive:null};
  const csv=entriesCsv([entry]);
  for(const h of ['youtube_hashtags','instagram_hashtags','actual_stayed_to_watch_pct','first_payoff_s','trend_status','music_style'])assert.ok(csv.includes(h));
  assert.ok(csv.includes('not_measured'));
  const out=exportPublishingEntries(dir,'marble_batch',[entry]);assert.ok(fs.existsSync(out.csv));assert.equal(JSON.parse(fs.readFileSync(out.json)).entries[0].attention.actualRetention,null);
  const indexed=JSON.parse(fs.readFileSync(out.json)).entries[0];
  assert.equal(indexed.coverFrameSeconds,.95);assert.equal(indexed.cover.sha256,evidence.cover.sha256);
  assert.deepEqual(indexed.creativeIdentity,kit.creativeIdentity);
});
test('adaptive score is deterministic, finite, distinct and obeys music ducking',()=>{
  const n=48000*3,make=(style,duck=1,gain=.28)=>{
    const bus={n,dryL:new Float32Array(n),dryR:new Float32Array(n)};
    renderMusicBed({bus,sampleRate:48000,duck:new Float32Array(n).fill(duck),duration:3,style,seed:7,tensionAt:1,finishAt:2.6,dramaTimes:[.6,1.4,2.6],gain});
    return bus.dryL;
  };
  const wave=make('playful'),other=make('suspense'),quiet=make('playful',.2);
  assert.deepEqual(wave,make('playful'));assert.notDeepEqual(wave,other);
  const energy=x=>x.reduce((a,v)=>a+v*v,0);
  assert.ok(energy(wave)>0);assert.ok(Math.abs(energy(quiet)/energy(wave)-.04)<1e-5);
  assert.equal(wave[0],0);assert.equal(wave.at(-1),0);assert.equal(energy(make('playful',1,0)),0);
  for(const style of Object.keys(PROFILES))assert.ok(make(style).every(Number.isFinite));
  assert.equal(selectMusicStyle('auto','last_marble_standing',1),'suspense');
  assert.throws(()=>selectMusicStyle('unknown'));
});
test('real WAV paths keep old SFX-only output and add adaptive original music',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'audio-production-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const events=[{type:'intro',time:.05},{type:'bounce',time:.5,lane:'left',impactForce:1.2},{type:'gate',time:1,lane:'left',tier:1},{type:'finish',time:2.1,lane:'left'}];
  const mixer=new AudioSynthesizer(),a=path.join(dir,'a.wav'),b=path.join(dir,'b.wav'),c=path.join(dir,'c.wav');
  mixer.generateWav(events,3,a);mixer.generateWav(events,3,b,{music:'off',musicStyle:'playful'});mixer.generateWav(events,3,c,{music:'subtle',musicStyle:'playful',musicSeed:7});
  assert.deepEqual(fs.readFileSync(a),fs.readFileSync(b));assert.notDeepEqual(fs.readFileSync(a),fs.readFileSync(c));
  assert.equal(fs.readFileSync(c).readUInt32LE(40),3*44100*4);
  const director=new AudioDirector(),d=director.renderWav(events,3,null,{music:'subtle',musicStyle:'suspense',musicSeed:7});
  assert.equal(d.buffer.readUInt32LE(40),3*48000*4);
  assert.ok(Number.isFinite(d.mastering.integratedLufs));assert.ok(d.peak<=.96);
});
