'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {ConceptGenerator}=require('../core/content/concept-generator');
const {MarbleLabAdapter}=require('../games/marble-lab/game-adapter');
const {CameraDirector}=require('../core/visual/camera-director');
const {HUDRenderer}=require('../core/visual/hud-renderer');
const Mobile=require('../games/marble-lab/rendering/mobile-experience');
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
  assert.ok(!m.texts.includes('FINAL RESULT'));
  assert.ok(m.texts.includes(String(state.teams[0].initialCount)));
  assert.ok(m.texts.includes('THREE STAGES · MOST RUNS WINS'));
  while(!a.isFinished())a.step(1/60);
  const final=mock();
  new HUDRenderer().render(final.ctx,a.observe(),{presentation:'cinematic',videoTime:15});
  assert.ok(final.texts.includes('FINAL RESULT'));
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
