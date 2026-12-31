'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {ConceptGenerator}=require('../core/content/concept-generator');
const {MarbleLabAdapter}=require('../games/marble-lab/game-adapter');
const {CameraDirector}=require('../core/visual/camera-director');
const {HUDRenderer}=require('../core/visual/hud-renderer');
const Mobile={layout:require('../core/visual/camera-director').CameraDirector.marbleLayout,
  currentMoment:require('../core/visual/hud-renderer').HUDRenderer.marbleMoment,
  drawHUD:require('../core/visual/hud-renderer').HUDRenderer.drawMobileMarbleHUD};
const {NarrativeDirector}=require('../core/narrative/narrative-director');
const {EditorialEngine}=require('../core/production/editorial-engine');
const {TimelineExporter}=require('../core/production/timeline-exporter');
const {evaluateQuality}=require('../games/marble-lab/production/quality');
const {MediaValidator}=require('../core/production/media-validator');
const {validateJpeg,createFrameTransport}=require('../core/production/frame-transport');
const {PassThrough,Readable}=require('node:stream');

const concept=(experience='factory_run',seed=1026)=>ConceptGenerator.generate({
  mode:'multiplication_vs_speed',seed,arenaRevision:4,durationProfile:'QUICK',experience});
const game=c=>new MarbleLabAdapter({mode:c.mode,seed:c.seed,fps:60,conceptSpec:c});
function play(c){
  const a=game(c);let ticks=0;
  while(!a.isFinished()&&ticks<3600){a.step(1/60);ticks++;}
  assert.ok(a.isFinished());
  const events=a.getEvents(),result=a.getResult(),trace=a.engine.getCompetitionTrace();
  const plan=new NarrativeDirector().buildPlan(events,c);
  const timeline=new EditorialEngine().buildTimeline(c,events,plan,{totalSimSeconds:ticks/60+.75,
    durationProfile:'QUICK',enableLoopTransition:false});
  return {a,ticks,events,result,trace,timeline};
}
test('experience composes existing V4 primitives; old preset remains unchanged',()=>{
  const a=game(concept()),b=game(concept('arena'));
  assert.equal(a.observe().arena.bottomY-a.observe().arena.topY,4200);
  assert.equal(b.observe().arena.bottomY-b.observe().arena.topY,1460);
  assert.equal(a.observe().arena.course.stages.length,3);
  assert.ok(a.observe().obstacles.every(o=>o.tileType));
  assert.equal(a.observe().gates.find(g=>g.kind==='finish').y,4440);
});
test('factory run is explicit and rejects unsupported physics combinations',()=>{
  assert.throws(()=>ConceptGenerator.generate({mode:'giant_vs_swarm',seed:1,arenaRevision:4,experience:'factory_run'}));
  assert.throws(()=>ConceptGenerator.generate({mode:'multiplication_vs_speed',seed:1,arenaRevision:3,experience:'factory_run'}));
});
test('stage events are causal, once per team, and replay/trace deterministic',()=>{
  const c=concept(),r=play(c),b=game(c);
  for(let i=0;i<r.ticks;i++)b.step(1/60);
  assert.deepEqual(b.getEvents(),r.events);
  assert.deepEqual(b.engine.getCompetitionTrace(),r.trace);
  const stages=r.events.filter(e=>e.type==='course_stage');
  assert.equal(stages.length,4);
  assert.equal(new Set(stages.map(e=>e.teamId+e.data.stageId)).size,4);
  assert.ok(stages.every(e=>e.time>0));
  const report=evaluateQuality({concept:c,events:r.events,result:r.result,timeline:r.timeline,
    outputDuration:TimelineExporter.getOutputDuration(r.timeline),competitionTrace:r.trace});
  assert.ok(report.passed,JSON.stringify(report.issues));
});
test('course camera follows real packs, all offscreen counts are conserved',()=>{
  const a=game(concept());let view=null,lo=Infinity,hi=-Infinity,stages=new Set();
  while(!a.isFinished()){
    a.step(1/60);const s=a.observe();
    const target=CameraDirector.marbleLayout(s,1080,1920);
    view=CameraDirector.smoothMarbleFocus(view,target,s,1/60);
    lo=Math.min(lo,view.worldTop);hi=Math.max(hi,view.worldTop);stages.add(view.stageId);
    assert.ok(view.worldTop>=s.arena.topY-15);
    assert.ok(view.worldBottom<=s.arena.bottomY+15);
    for(const t of s.teams){
      const c=view.offscreen[t.id];
      assert.equal(c.above+c.below+c.visible,s.balls.filter(b=>b.teamId===t.id).length);
    }
  }
  assert.equal(stages.size,3);assert.ok(hi-lo>2000);
});
test('mobile module delegates to existing core directors rather than owning another implementation',()=>{
  assert.equal(Mobile.layout,CameraDirector.marbleLayout);
  assert.equal(Mobile.drawHUD,HUDRenderer.drawMobileMarbleHUD);
});
test('kinetic pose starts readable and settles without overshoot',()=>{
  const a=HUDRenderer.kineticPose(0),b=HUDRenderer.kineticPose(.2);
  assert.ok(a.alpha>=.7&&a.scale>=.9);
  assert.deepEqual(b,{alpha:1,scale:1,offset:0});
});
function mock(){
  const texts=[];const ctx=new Proxy({fillText(v){texts.push(String(v));},measureText(v){return{width:String(v).length*18};}},
    {get(o,k){return k in o?o[k]:(()=>{});}});
  return {ctx,texts};
}
test('cinematic HUD keeps scores authoritative and does not reveal a future winner',()=>{
  const a=game(concept()),state=a.observe(),m=mock();
  state.result={winnerId:'left'};
  new HUDRenderer().render(m.ctx,state,{presentation:'cinematic',videoTime:0});
  assert.ok(!m.texts.includes('FINAL RESULT') && !m.texts.some(s=>/WINS BY|LAST SURVIVOR|MORE (SURVIVOR|FINISHER)/.test(s)));
  assert.ok(m.texts.includes(String(state.teams[0].initialCount)) || m.texts.some(s=>s.includes(String(state.teams[0].initialCount))));
  assert.ok(m.texts.includes('THREE STAGES · MOST COMPLETED RUNS WIN'));
  while(!a.isFinished())a.step(1/60);
  const final=mock();
  new HUDRenderer().render(final.ctx,a.observe(),{presentation:'cinematic',videoTime:15});
  assert.ok(final.texts.includes('FINAL RESULT') || final.texts.some(s=>/^WINS BY |^LAST SURVIVOR$|MORE (SURVIVOR|FINISHER)/.test(s)));
  assert.ok(final.texts.includes(String(a.getResult().winningScore)));
});
test('no future course stage caption is displayed',()=>{
  assert.equal(HUDRenderer.marbleMoment({simTime:1,events:[{type:'course_stage',time:2,id:'next',data:{label:'NEXT'}}]}),null);
});
test('black detector parses even one-frame intervals',()=>{
  const x=MediaValidator.parseBlackIntervals('[blackdetect] black_start:3.5 black_end:3.51667 black_duration:0.01667');
  assert.equal(x.length,1);assert.ok(x[0].duration>0);
  assert.deepEqual(MediaValidator.parseBlackIntervals('normal decode'),[]);
});
function jpeg(){
  const b=Buffer.alloc(256);b[0]=255;b[1]=216;b[254]=255;b[255]=217;return b;
}
function req(body,index){
  const r=Readable.from([body]);r.headers={'x-frame-index':String(index)};return r;
}
function res(){return{status:0,writeHead(s){this.status=s;},end(){this.headersSent=true;}};}
test('frame transport rejects partial JPEG',()=>assert.throws(()=>validateJpeg(Buffer.alloc(256))));
test('frame transport accepts complete ordered buffers and refuses early finish',async()=>{
  const stream=new PassThrough();stream.resume();
  const t=createFrameTransport(stream,2),a=res();
  await t.frame(req(jpeg(),0),a);assert.equal(a.status,200);
  assert.equal(await t.finish(req(Buffer.from('{}'),0),res()),false);
  assert.equal(t.stats().failed,true);
});
test('frame transport finishes only after exactly all frames',async()=>{
  const stream=new PassThrough();stream.resume();
  const t=createFrameTransport(stream,2);
  for(let i=0;i<2;i++){const r=res();await t.frame(req(jpeg(),i),r);assert.equal(r.status,200);}
  assert.equal(await t.finish(req(Buffer.from('{}'),0),res()),true);
  assert.deepEqual(t.stats(),{expectedCount:2,acceptedCount:2,finished:true,failed:false});
});
test('frame transport rejects duplicate index',async()=>{
  const stream=new PassThrough();stream.resume();const t=createFrameTransport(stream,2);
  await t.frame(req(jpeg(),0),res());const r=res();await t.frame(req(jpeg(),0),r);
  assert.equal(r.status,409);assert.equal(t.stats().failed,true);
});


test('word-level kinetic typography retains every word on the first frame',()=>{
  const m=mock();
  HUDRenderer.kineticWords(m.ctx,'CAN 2 BEAT 26?',450,100,900,90,'#fff',0,'#aab');
  assert.deepEqual(m.texts,['CAN','2','BEAT','26?']);
});
test('analytics does not resolve ambiguous same-seed render variants by seed',()=>{
  const {AnalyticsEngine}=require('../core/analytics/analytics-engine');
  const engine=new AnalyticsEngine({history:[{videoId:'a',seed:42,presentation:'classic'},
    {videoId:'b',seed:42,presentation:'cinematic'}]});
  const rows=engine.joinRecords([{seed:42},{videoId:'b',seed:42}]);
  assert.equal(rows[0].joined.matched,false);
  assert.equal(rows[1].presentation,'cinematic');
});

test('HUDRenderer tracks stage transitions and score-pop motion without altering authoritative scores',()=>{
  const hud=new HUDRenderer();
  const a=game(concept()),s=a.observe();
  while(a.observe().simTime<1.5&&!a.isFinished())a.step(1/60);
  const s1={...a.observe(),events:[]};
  const stage0=s1.arena.course.stages[0];
  const stage1=s1.arena.course.stages[1];
  const m1=mock();
  hud.render(m1.ctx,s1,{presentation:'cinematic',videoTime:1.5,layout:{stageId:stage0.id}});
  assert.equal(hud._marbleStageMotion.stageId,stage0.id);
  assert.ok(m1.texts.includes(stage0.label.split(/\s+/)[0]));

  const s2={...a.observe(),events:[]};
  s2.teams=s2.teams.map((t,i)=>i===0?{...t,metric:(t.metric||0)+1}:t);
  const m2=mock();
  hud.render(m2.ctx,s2,{presentation:'cinematic',videoTime:3.0,layout:{stageId:stage1.id}});
  assert.equal(hud._marbleStageMotion.stageId,stage1.id);
  assert.equal(hud._marbleScoreMotion.get(s2.teams[0].id).value,s2.teams[0].metric);
  assert.ok(m2.texts.includes(String(s2.teams[0].metric)));
  assert.ok(m2.texts.includes(stage1.label.split(/\s+/)[0]));
});

test('course_stage emits FX pulses, maps audio cues, and respects music policies',()=>{
  const {FXEngine}=require('../core/visual/fx-engine');
  const {AudioDirector}=require('../core/audio/audio-director');
  const {MarbleLabRenderer}=require('../games/marble-lab/rendering/renderer');

  const fx=new FXEngine();
  fx.processEvents([{id:'cs_1',type:'course_stage',time:1.0,x:540,y:1200}],1.0);
  assert.ok(fx.activePulses>=2);

  const audio=new AudioDirector({music:'subtle'});
  assert.deepEqual(audio._resolveMusicPolicy('subtle',true),{enabled:true,gain:0.38});
  assert.deepEqual(audio._resolveMusicPolicy('off',true),{enabled:false,gain:0});
  assert.throws(()=>audio._resolveMusicPolicy('invalid_policy',true));
  const dirs=audio.direct([{id:'cs_1',type:'course_stage',time:1.0,lane:'center',intensity:0.8}]);
  assert.equal(dirs.length,1);
  assert.equal(dirs[0].eventType,'course_stage');
  assert.equal(dirs[0].cue,'rise_tone');

  const seenStyles=[];
  const drawMock=(mode)=>{
    const styles=new Set();
    const ctx=new Proxy({
      set fillStyle(v){styles.add(String(v));},
      set strokeStyle(v){styles.add(String(v));},
      createLinearGradient(){return{addColorStop(){}};},
      createRadialGradient(){return{addColorStop(){}};},
      measureText(v){return{width:String(v).length*10};}
    },{get(o,k){return k in o?o[k]:(()=>{});}});
    const r=new MarbleLabRenderer({width:1080,height:1920,requirePremium:false});
    const st=game(ConceptGenerator.generate({mode,seed:1026,arenaRevision:4,durationProfile:'QUICK'})).observe();
    r.render(ctx,st,{width:1080,height:1920,videoTime:0.5});
    return styles;
  };
  seenStyles.push(drawMock('split_vs_shield'),drawMock('last_marble_standing'));
  assert.ok(seenStyles[0].has('rgba(56, 189, 248, 0.15)'));
  assert.ok(seenStyles[1].has('rgba(251, 113, 133, 0.16)'));
});

test('quality.js flags LATE_FIRST_ACTION and LOW_MACHINE_DIVERSITY in V4/V5 runs',()=>{
  const c=concept();
  const r=play(c);
  const lateEvents=r.events.filter(e=>!['tile_impact','tile_boost','tile_break','multiplication','bounce','gate'].includes(e.type)||e.time>2.5);
  const lateReport=evaluateQuality({
    concept:c,events:lateEvents,result:r.result,timeline:r.timeline,
    outputDuration:TimelineExporter.getOutputDuration(r.timeline),competitionTrace:r.trace
  });
  assert.ok(lateReport.issues.some(i=>i.code==='LATE_FIRST_ACTION'));

  const lowDivTrace=JSON.parse(JSON.stringify(r.trace));
  const keepType=lowDivTrace[0].machines[0].type;
  for(const snap of lowDivTrace){
    for(const m of snap.machines||[]){
      if(m.type!==keepType)m.hits=0;
    }
  }
  const divReport=evaluateQuality({
    concept:c,events:r.events,result:r.result,timeline:r.timeline,
    outputDuration:TimelineExporter.getOutputDuration(r.timeline),competitionTrace:lowDivTrace
  });
  assert.ok(divReport.issues.some(i=>i.code==='LOW_MACHINE_DIVERSITY'));
});

test('CameraDirector and MarbleLabRenderer stay finite with editorial markers across seed 1027 climax',()=>{
  const {MarbleLabRenderer}=require('../games/marble-lab/rendering/renderer');
  const c=concept('arena',1027);
  const r=play(c);
  const cam=new CameraDirector({width:1080,height:1920});
  cam.setEditorialMarkers([
    ...(r.timeline.cameraMarkers||[]),
    {time:0.5,duration:0,panX:Infinity,panY:NaN,zoom:NaN,shake:NaN,reason:'bad_marker'}
  ]);
  const renderer=new MarbleLabRenderer({width:1080,height:1920,requirePremium:false,cameraDirector:cam});
  const a=game(c);
  const badTransforms=[];
  const ctx=new Proxy({
    translate(x,y){if(!Number.isFinite(x)||!Number.isFinite(y))badTransforms.push(['translate',x,y]);},
    scale(sx,sy){if(!Number.isFinite(sx)||!Number.isFinite(sy)||sx<=0||sy<=0)badTransforms.push(['scale',sx,sy]);},
    createLinearGradient(){return{addColorStop(){}};},
    createRadialGradient(){return{addColorStop(){}};},
    measureText(v){return{width:String(v).length*10};}
  },{get(o,k){return k in o?o[k]:(()=>{});}});
  for(let f=0;f<Math.min(900,r.ticks+60);f++){
    const vt=f/60;
    if(!a.isFinished())a.step(1/60);
    cam.applyEditorialHint(vt);
    renderer.render(ctx,a.observe(),{width:1080,height:1920,videoTime:vt,dt:1/60,presentation:'cinematic',timeline:r.timeline});
  }
  assert.deepEqual(badTransforms,[]);
});


test('V6 review plan accounts for every delivered experience without duplicate slots',()=>{
  const {reviewSlots}=require('../scripts/package-marble-lab-review');
  assert.equal(reviewSlots(false).length,5);
  const slots=reviewSlots(true);
  assert.equal(slots.length,8);
  assert.equal(new Set(slots.map(s=>s.mode+'/'+s.experience)).size,8);
  assert.ok(slots.some(s=>s.mode==='impossible_gate'));
  assert.ok(slots.some(s=>s.mode==='split_vs_shield'));
});
test('V6 production HUD owns event captions; world FX retain particles without text',()=>{
  const {FXEngine}=require('../core/visual/fx-engine');
  const engine=new FXEngine();
  engine.processEvents([
    {id:'g',type:'gravity_shift',time:1},
    {id:'m',type:'multiplication',time:1,data:{delta:2}},
    {id:'b',type:'barrier_break',time:1}
  ],1,{editorialCaptions:true,restrained:true});
  assert.equal(engine.activeCallouts,0);
  assert.ok(engine.activePulses>0);
  assert.ok(engine.activeParticles>0);
});
test('V6 course pacing tracks the main pack without changing outcome',()=>{
  const c=concept('factory_run',1031),a=game(c),plain=game(c);
  let view=null,frames=0,final=0;
  while(!a.isFinished()&&frames<3600){
    a.step(1/60);plain.step(1/60);frames++;
    const state=a.observe();
    view=CameraDirector.smoothMarbleFocus(view,CameraDirector.marbleLayout(state,1080,1920),state,1/60);
    if(view.stageId==='final')final++;
  }
  assert.ok(a.isFinished());
  assert.equal(a.getResult().winningScore,plain.getResult().winningScore);
  assert.equal(a.getResult().losingScore,plain.getResult().losingScore);
  assert.equal(a.getResult().winnerId,plain.getResult().winnerId);
  assert.ok(final/frames<0.60,'Final chamber must not dominate the full journey');
});
test('V6 audit distinguishes static references, test-only imports and uncertain candidates',()=>{
  const {analyze}=require('../scripts/audit-components');
  const r=analyze({'core/a.js':'module.exports=1;','core/b.js':'module.exports=2;',
    'core/c.js':'module.exports=3;','test/demo.js':"require('../core/b')",
    'index.html':'<script src="core/a.js"></script>'});
  assert.equal(r.modules.find(x=>x.file==='core/a.js').classification,'referenced');
  assert.equal(r.modules.find(x=>x.file==='core/b.js').classification,'test-only-reference');
  assert.equal(r.modules.find(x=>x.file==='core/c.js').classification,'needs-manual-review');
});


test('component audit does not treat an isolated import cycle as production reachability',()=>{
  const {analyze}=require('../scripts/audit-components');
  const result=analyze({'core/a.js':"require('./b')",'core/b.js':"require('./a')",
    'studio/studio.js':"require('../core/live')",'core/live.js':'module.exports=1',
    'index.html':'<script src="studio/studio.js"></script>'});
  assert.equal(result.modules.find(m=>m.file==='core/a.js').reachableFromKnownRoot,false);
  assert.equal(result.modules.find(m=>m.file==='core/live.js').reachableFromKnownRoot,true);
});
test('Marble Lab extracted production modules are loaded before their consumers',()=>{
  const fs=require('node:fs'),path=require('node:path');
  const manifest=require('../games/marble-lab/manifest');
  const html=fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8');
  for(const [dep,consumer] of [['engine/collision-solver.js','engine/simulation.js'],
    ['rendering/arena-art.js','rendering/renderer.js'],['rendering/obstacle-art.js','rendering/renderer.js']]){
    assert.ok(manifest.browserScripts.includes(dep));
    assert.ok(manifest.browserScripts.indexOf(dep)<manifest.browserScripts.indexOf(consumer));
    assert.ok(html.indexOf('games/marble-lab/'+dep)<html.indexOf('games/marble-lab/'+consumer));
  }
  assert.ok(html.indexOf('core/visual/marble-hud.js')<html.indexOf('core/visual/hud-renderer.js'));
  assert.ok(html.includes('studio/studio.js')&&html.includes('studio/studio.css'));
});
