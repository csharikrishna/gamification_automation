'use strict';
// Permanent video identity, genre labels, the register's step order and the human review gate.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {mintVideoId,isVideoId,parseVideoId,contentFingerprint,MODE_CODES}=require('../core/production/video-identity');
const {genreFor,durationBand}=require('../core/production/genre-taxonomy');
const {VideoRegister,TRANSITIONS}=require('../core/production/video-register');
const {withVideoIdentity}=require('../core/publishing/post-kit');
const temp=()=>fs.mkdtempSync(path.join(os.tmpdir(),'video-identity-'));
const genre=(o={})=>genreFor({game:'marble_lab',mode:'giant_vs_swarm',durationProfile:'QUICK',durationSeconds:16,roundCount:1,
  hookStyle:'direct_prediction',musicStyle:'immersive_suspense',winCondition:'barrier_damage',path:'mixed_batch',...o});
const fp=seed=>contentFingerprint({game:'marble_lab',mode:'giant_vs_swarm',rounds:[{seed,setupHash:'s'+seed,resultHash:'r'+seed}]});
function withRegister(t,fn){
  const dir=temp();let clock=Date.UTC(2026,11,30,12,0,0);
  const reg=new VideoRegister({dir,now:()=>clock});
  try{return fn(reg,ms=>{clock+=ms;},dir);}finally{reg.close();fs.rmSync(dir,{recursive:true,force:true});}
}

test('video IDs are readable, sortable by mint time and parse back to their game and mode',()=>{
  const fixed=n=>Buffer.alloc(6,n);
  const a=mintVideoId({game:'marble_lab',mode:'giant_vs_swarm',now:new Date('2026-12-30T09:05:01Z'),random:()=>fixed(1)});
  const b=mintVideoId({game:'brick_breaker',now:new Date('2026-12-30T09:05:02Z'),random:()=>fixed(31)});
  assert.equal(a,'BP-20261230-090501-ML-GVS-111111');
  assert.equal(b,'BP-20261230-090502-BB-STD-ZZZZZZ');
  assert(a<b&&isVideoId(a)&&isVideoId(b)&&!isVideoId('BP-2026-x'));
  assert.deepEqual(parseVideoId(a),{id:a,mintedAt:'2026-12-30T09:05:01Z',gameCode:'ML',modeCode:'GVS',game:'marble_lab',mode:'giant_vs_swarm',suffix:'111111'});
  assert.throws(()=>mintVideoId({game:'marble_lab',mode:'brand_new_mode'}),/mode/);
  assert.throws(()=>mintVideoId({game:'unknown'}),/game/);
  assert.equal(new Set(Object.values(MODE_CODES)).size,Object.keys(MODE_CODES).length);
  const many=new Set(Array.from({length:2000},()=>mintVideoId({game:'suika_game'})));
  assert.equal(many.size,2000);
});

test('content fingerprints follow what the viewer sees, not the ID, commit or file bytes',()=>{
  assert.equal(fp(7),fp(7));assert.notEqual(fp(7),fp(8));
  assert.notEqual(fp(7),contentFingerprint({game:'marble_lab',mode:'gravity_vs_chaos',rounds:[{seed:7,setupHash:'s7',resultHash:'r7'}]}));
  assert.match(fp(7),/^bpfp1:[0-9a-f]{64}$/);
  assert.throws(()=>contentFingerprint({game:'marble_lab',rounds:[]}));
});

test('genre labels come from a closed vocabulary with the finish type from the planned rules',()=>{
  const g=genre();
  assert.equal(g.finishType,'target_damage');assert.equal(g.format,'head_to_head');assert.equal(g.durationBand,'s10_22');
  assert.equal(g.key,'marble_lab/giant_vs_swarm/QUICK/target_damage');
  assert.equal(genre({game:'suika_game',mode:null,winCondition:null}).finishType,'target_score');
  assert.equal(genre({game:'suika_game',mode:null}).mode,'standard');
  assert.equal(genre({winCondition:null}).finishType,'unrecorded');
  assert.throws(()=>genre({hookStyle:'clickbait'}));assert.throws(()=>genre({winCondition:'mystery'}));assert.throws(()=>genre({path:'elsewhere'}));
  assert.equal(durationBand(30),'s22_40');assert.equal(durationBand(55),'s42_60');
});

test('the register enforces the production step order and journals every move',t=>withRegister(t,reg=>{
  const id=reg.mint({game:'marble_lab',mode:'giant_vs_swarm',path:'mixed_batch',batchId:'b1',batchOrder:1});
  assert.equal(reg.get(id).status,'minted');
  assert.throws(()=>reg.finalize(id,{files:{video:id+'.mp4'},fileSha256:'a'.repeat(64),durationSeconds:16,stamped:true}),/cannot move/);
  reg.plan(id,{fingerprint:fp(1),seeds:[1],genre:genre(),hook:'Who breaks the wall first?'});
  assert.throws(()=>reg.assertReleasable(id),/listen/);
  reg.finalize(id,{files:{video:id+'.mp4'},fileSha256:'a'.repeat(64),durationSeconds:16,stamped:true});
  // Finalizing again with the same file is a no-op; a different file is a conflict.
  reg.finalize(id,{files:{video:id+'.mp4'},fileSha256:'a'.repeat(64),durationSeconds:16,stamped:true});
  assert.throws(()=>reg.finalize(id,{files:{video:id+'.mp4'},fileSha256:'b'.repeat(64),durationSeconds:16,stamped:true}),/another file/);
  assert.throws(()=>reg.markHandedOff(id,{transport:'omnipost'}),/listen/);
  assert.deepEqual(reg.events(id).map(e=>e.to_status),['minted','planned','awaiting_review']);
  for(const [from,to] of Object.entries(TRANSITIONS))assert(Array.isArray(to),from);
}));

test('approval requires a named person who listened; nothing else can release a video',t=>withRegister(t,reg=>{
  const id=reg.mint({game:'brick_breaker',path:'mixed_batch'});
  reg.plan(id,{fingerprint:contentFingerprint({game:'brick_breaker',rounds:[{seed:5,resultHash:'r'}]}),seeds:[5],genre:genre({game:'brick_breaker',mode:null})});
  reg.finalize(id,{files:{video:id+'.mp4'},fileSha256:'c'.repeat(64),durationSeconds:16,stamped:true});
  assert.throws(()=>reg.review(id,{decision:'approved',reviewer:'',listened:true}),/reviewer/);
  assert.throws(()=>reg.review(id,{decision:'approved',reviewer:'Hari',listened:false}),/listened/);
  reg.review(id,{decision:'rejected',reviewer:'Hari',listened:true,note:'peak at 12s'});
  assert.equal(reg.get(id).audioReview.status,'LISTENED_REJECTED');
  assert.throws(()=>reg.assertReleasable(id),/listen/);
  reg.review(id,{decision:'approved',reviewer:'Hari',listened:true,note:'fixed mix'});
  const row=reg.assertReleasable(id);
  assert.equal(row.audioReview.status,'LISTENED_APPROVED');assert.equal(row.audioReview.reviewer,'Hari');
  reg.markHandedOff(id,{transport:'omnipost'});
  reg.recordPost(id,{platform:'youtube',transport:'omnipost',idempotencyKey:id+':youtube',omnipostJobId:'job_1'});
  assert.equal(reg.get(id).status,'handed_off');
  // The receipt arrives later with the platform's post ID, under the same idempotency key.
  reg.recordPost(id,{platform:'youtube',platformPostId:'abcDEF12345',transport:'omnipost',idempotencyKey:id+':youtube'});
  assert.equal(reg.get(id).status,'posted');assert.equal(reg.posts(id).length,1);
  assert.equal(reg.videoForPost('youtube','abcDEF12345'),id);
  reg.recordPost(id,{platform:'instagram',platformPostId:'1789',transport:'omnipost',idempotencyKey:id+':instagram'});
  assert.equal(reg.posts(id).length,2);
  const other=reg.mint({game:'brick_breaker',path:'mixed_batch'});
  assert.throws(()=>reg.recordPost(other,{platform:'youtube',platformPostId:'abcDEF12345',transport:'manual'}),/listen|register/);
}));

test('seeds and content are unique forever; abandoned content releases its seeds',t=>withRegister(t,reg=>{
  const a=reg.mint({game:'marble_lab',mode:'giant_vs_swarm',path:'mixed_batch'});
  reg.plan(a,{fingerprint:fp(10),seeds:[10,11],genre:genre()});
  assert.equal(reg.seedAvailable('marble_lab','giant_vs_swarm',10),false);
  assert.equal(reg.seedAvailable('marble_lab','giant_vs_swarm',10,a),true);
  assert.equal(reg.seedAvailable('marble_lab','gravity_vs_chaos',10),true);
  const b=reg.mint({game:'marble_lab',mode:'giant_vs_swarm',path:'marble_batch'});
  assert.throws(()=>reg.plan(b,{fingerprint:fp(10),seeds:[12],genre:genre()}),e=>e.code==='DUPLICATE_CONTENT');
  assert.throws(()=>reg.plan(b,{fingerprint:fp(12),seeds:[11],genre:genre()}),e=>e.code==='DUPLICATE_SEED');
  reg.abandon(a,'motion hold');
  assert.equal(reg.seedAvailable('marble_lab','giant_vs_swarm',10),true);
  reg.plan(b,{fingerprint:fp(10),seeds:[10],genre:genre()});
  assert.equal(reg.get(b).status,'planned');
  // A path whose seed does not define the content records seeds without claiming them.
  const c=reg.mint({game:'multi_race',path:'production_worker'});
  reg.plan(c,{fingerprint:contentFingerprint({game:'multi_race',rounds:[{seed:3,setupHash:'x',resultHash:'y'}]}),seeds:[3],claimSeeds:false,
    genre:genreFor({game:'multi_race',durationProfile:'FIXED',durationSeconds:30,musicStyle:'auto',path:'production_worker'})});
  assert.equal(reg.seedAvailable('multi_race',null,3),true);
}));

test('hook cooldown, daily counts, aliases and metric snapshots',t=>withRegister(t,(reg,advance)=>{
  const ids=[];
  for(let i=0;i<3;i++){const id=reg.mint({game:'marble_lab',mode:'giant_vs_swarm',path:'mixed_batch'});
    reg.plan(id,{fingerprint:fp(100+i),seeds:[100+i],genre:genre(),hook:'hook '+i});ids.push(id);advance(1000);}
  assert.deepEqual(reg.recentHooks(2),['hook 2','hook 1']);
  assert.equal(reg.countSince(Date.UTC(2026,11,30),{game:'marble_lab'}),3);
  assert.equal(reg.countSince(Date.UTC(2026,11,30),{genreKey:'marble_lab/giant_vs_swarm/QUICK/target_damage'}),3);
  reg.mint({game:'suika_game',path:'mixed_batch'});
  assert.equal(reg.countSince(0),3,'an ID without content does not count against a limit');
  reg.addAlias('legacy-batch-1',ids[0]);assert.equal(reg.resolve('legacy-batch-1'),ids[0]);
  assert.throws(()=>reg.addAlias('legacy-batch-1',ids[1]),/belongs/);
  assert.equal(reg.recordMetrics({videoId:ids[0],platform:'youtube',capturedAt:'2027-01-02T00:00:00Z',source:'test',views:100,avgPercentageViewed:61}),true);
  assert.equal(reg.recordMetrics({videoId:ids[0],platform:'youtube',capturedAt:'2027-01-02T00:00:00Z',source:'test',views:100}),false,'same snapshot twice is ignored');
  reg.recordMetrics({videoId:ids[0],platform:'youtube',capturedAt:'2027-01-05T00:00:00Z',source:'test',views:250,avgPercentageViewed:58});
  const latest=reg.latestMetrics();
  assert.equal(latest.length,1);assert.equal(latest[0].views,250);
  assert.throws(()=>reg.recordMetrics({videoId:ids[0],platform:'youtube',capturedAt:'2027-01-06',source:'test'}),/no values/);
  assert.throws(()=>reg.recordMetrics({videoId:ids[0],platform:'youtube',capturedAt:'2027-01-06',source:'test',views:-1}),/Invalid metric/);
}));

test('the post kit carries the ID, genre and a reference line, and waits for review',()=>{
  const kit={id:'old',youtube:{description:'A race.'},instagram:{caption:'A race.'}};
  const id='BP-20261230-090501-ML-GVS-111111';
  const out=withVideoIdentity(kit,{videoId:id,genre:genre(),contentFingerprint:fp(1)});
  assert.equal(out.id,id);assert.equal(out.videoId,id);assert.equal(out.review.audio,'PENDING_HUMAN_REVIEW');
  assert.equal(out.youtube.description,'A race.\n\nRef '+id);assert.equal(out.instagram.caption,'A race.\n\nRef '+id);
  assert.equal(withVideoIdentity(out,{videoId:id,genre:genre(),contentFingerprint:fp(1)}).youtube.description,out.youtube.description);
  assert.equal(kit.id,'old','the input kit is not modified');
});
