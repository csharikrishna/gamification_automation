'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { MarbleLabSimulation } = require('../games/marble-lab/engine/simulation');
const { MarbleLabAdapter } = require('../games/marble-lab/game-adapter');
const { ConceptGenerator } = require('../core/content/concept-generator');
const { ConceptSchema } = require('../core/content/concept-schema');
const { evaluateQuality } = require('../games/marble-lab/production/quality');
const { candidateRecord } = require('../games/marble-lab/production/candidate-selector');
const { EditorialEngine } = require('../core/production/editorial-engine');
const { TimelineExporter } = require('../core/production/timeline-exporter');
const { NarrativeDirector } = require('../core/narrative/narrative-director');
const { MobMultiplierRushGame } = require('../games/mob-multiplier-rush/game-adapter');
const { SumoArenaGame } = require('../games/sumo-battle-royale/game-adapter');
const { MarbleRunGame } = require('../games/marble-run/game-adapter');
const { MegaPlinkoGame } = require('../games/mega-plinko/game-adapter');
const { BrickBreakerGame } = require('../games/neon-brick-breaker/game-adapter');
const { TetrisBurstGame } = require('../games/canvas-arcade/game-adapter');
const { SuikaBurstGame } = require('../games/suika-game/game-adapter');
const dt = 1/60;

function emptySim(extra = {}) {
  const sim = new MarbleLabSimulation({ seed: 1337, ...extra });
  for (const b of [...sim.pool.active]) sim.pool.release(b);
  for (const t of sim.teams) { t.activeCount = 0; t.score = 0; }
  sim.obstacles = []; sim.gates = []; sim.hazards = [];
  sim.arena.safeZone.active = false;
  sim.arena.splitLanes = false;
  return sim;
}
function gateFixture(reverse, later = false) {
  const sim = emptySim({mode:'impossible_gate', rules:{arenaRevision:4,scoringVersion:2}});
  const gate = {id:'narrow_gate_0',kind:'narrowing',x:540,y:800,height:12,width:100,
    minWidth:30,shrinkPerPass:12,passCount:0};
  const balls = ['left','right'].map((teamId,i) => sim.pool.acquire({teamId,lane:'center',
    x:540+(i?31:-31), y:805, radius:14, vx:0,vy:300}));
  balls.forEach((b,i)=>{b.prevX=b.x;b.prevY= later && i ? 790 : 795;});
  sim._checkNarrowingGate(gate,reverse?[...balls].reverse():balls);
  return {score:sim.teams.map(t=>t.score), width:gate.width, count:gate.passCount};
}

test('P1-01: simultaneous gate crossings share width; later crossing sees shrink; permutation invariant',()=>{
  assert.deepEqual(gateFixture(false),{score:[5,5],width:76,count:2});
  assert.deepEqual(gateFixture(true),gateFixture(false));
  assert.deepEqual(gateFixture(false,true),{score:[5,0],width:88,count:1});
  assert.deepEqual(gateFixture(true,true),gateFixture(false,true));
});

test('P1-02: a shield resolves radial hazard contact and is not consumed repeatedly',()=>{
  const sim=emptySim({mode:'split_vs_shield',rules:{arenaRevision:4,scoringVersion:2}});
  Object.assign(sim.arena.safeZone,{active:true,x:540,y:1010,radius:300});
  const b=sim.pool.acquire({teamId:'right',x:869,y:1010,radius:16,shield:3,maxShield:3,vx:500,vy:0});
  sim.frameIndex=1;
  sim._checkHazards(b);
  assert.equal(b.shield,2);assert.ok(b.x<840);assert.ok(b.vx<0);
  for(let i=0;i<10;i++){b.x=869;sim._checkHazards(b);}
  sim.frameIndex++;b.x=869;sim._checkHazards(b);
  assert.equal(b.shield,2);assert.equal(b.eliminated,false);
  b.x=540;sim._checkHazards(b); // actual re-entry into safety
  sim.frameIndex++;b.x=869;sim._checkHazards(b);assert.equal(b.shield,1);
  assert.equal(sim.events.filter(e=>e.type==='shield_block').length,2);
  sim.pool.release(b);const recycled=sim.pool.acquire({});
  assert.equal(recycled._hazardContacts,null);assert.equal(recycled._hazardFrames,null);
});

test('P1-03/P2-04: concept and raw simulation reject invalid cardinality, IDs and initial caps',()=>{
  const concept=ConceptGenerator.generate({mode:'gravity_vs_chaos',seed:1337,arenaRevision:4});
  const three={...concept,competitors:[...concept.competitors,{...concept.competitors[0],id:'third'}]};
  assert.equal(ConceptSchema.validate(three).valid,false);
  assert.throws(()=>new MarbleLabSimulation(three),/exactly two/);
  assert.throws(()=>new MarbleLabAdapter({conceptSpec:concept,competitors:[concept.competitors[0]]}),/exactly two/);
  assert.throws(()=>new MarbleLabSimulation({competitors:[{id:'x'},{id:'x'}]}),/distinct/);
  for(const arenaRevision of [2,3,4]) assert.throws(()=>new MarbleLabSimulation({
    mode:'gravity_vs_chaos',rules:{arenaRevision,maxEntities:10},competitors:[{initialCount:6},{initialCount:6}]
  }),/Entity cap/);
  assert.throws(()=>new MarbleLabSimulation({mode:'unknown'}),/Unknown/);
  assert.throws(()=>new MarbleLabSimulation({rules:{arenaRevision:4,scoringVersion:1}}),/scoringVersion/);
});

function actualPlan(seed=1343) {
  const conceptSpec=ConceptGenerator.generate({mode:'multiplication_vs_speed',seed,arenaRevision:4,durationProfile:'QUICK'});
  const g=new MarbleLabAdapter({conceptSpec,seed});
  while(!g.isFinished())g.step(dt);
  const events=g.getEvents(),result=g.getResult(),competitionTrace=g.engine.getCompetitionTrace();
  const timeline=new EditorialEngine().buildTimeline(conceptSpec,events,new NarrativeDirector().buildPlan(events,conceptSpec),
    {totalSimSeconds:g.engine.simTime+.75,durationProfile:'QUICK'});
  const outputDuration=TimelineExporter.getOutputDuration(timeline);
  const qualityReport=evaluateQuality({concept:conceptSpec,events,result,competitionTrace,timeline,outputDuration});
  return {conceptSpec,events,result,competitionTrace,timeline,outputDuration,qualityReport};
}
test('P1-04: altered winner, duplicate finish, missing terminal evidence and trace mismatch fail closed',()=>{
  const p=actualPlan(); assert.equal(p.qualityReport.passed,true,JSON.stringify(p.qualityReport.issues));
  assert.equal(candidateRecord(p.conceptSpec.seed,p).passed,true);
  const variants=[
    q=>{q.events.at(-1).data.winner='WRONG';q.events.at(-1).data.isDraw=true;},
    q=>{q.events.push({...q.events.at(-1)});},
    q=>{q.events.push({type:'gate',time:q.events.at(-1).time});},
    q=>{q.competitionTrace.at(-1).time+=1;},
    q=>{q.competitionTrace[1].finished=true;},
    q=>{q.result.winnerId=null;},
  ];
  for(const mutate of variants){
    const q=structuredClone(p);mutate(q);
    const preflight=evaluateQuality({...q,concept:q.conceptSpec});
    assert.equal(preflight.passed,false);
    // Deliberately trust neither a stale passing report nor an altered outcome.
    assert.equal(candidateRecord(q.conceptSpec.seed,q).passed,false);
  }
  assert.equal(candidateRecord(p.conceptSpec.seed,{...p,events:undefined}).passed,false);
});

test('P1-05: Mob VS result derives both scores and the winning side from resolved populations',()=>{
  const g=new MobMultiplierRushGame({mode:'vs',durationSeconds:16,gameSpecific:{leftStart:7,rightStart:12}},42);
  g.vsClock=g.vsDropTime+1;g.simTime=g.matchDuration-1;g._vsCheckFinish();
  assert.equal(g.winner.side,'right');
  const r=g.getResult();
  assert.equal(r.winningScore,12);assert.equal(r.losingScore,7);
  assert.equal(r.winnerSide,'right');assert.equal(r.isDraw,false);
  assert.equal(r.swarmSize,12);
  const draw=new MobMultiplierRushGame({mode:'vs',durationSeconds:16,gameSpecific:{leftStart:7,rightStart:7}},42);
  draw.vsClock=draw.vsDropTime+1;draw.simTime=draw.matchDuration-1;draw._vsCheckFinish();
  assert.equal(draw.getResult().isDraw,true);assert.equal(draw.getResult().winner,null);
});

test('P2-01: out-of-envelope physics is rejected; swept thin barrier resolves on entry face',()=>{
  assert.throws(()=>new MarbleLabSimulation({competitors:[{radius:1,speedMultiplier:100},{}]}),/physics/);
  assert.throws(()=>new MarbleLabSimulation({maxSubsteps:1}),/substep/);
  const sim=emptySim({gravity:0,rules:{winCondition:'barrier_damage'}});
  const b=sim.pool.acquire({teamId:'left',x:300,y:605,radius:6,mass:1,vy:12000,speedMultiplier:3});
  b.prevX=300;b.prevY=590;
  const barrier={kind:'barrier',id:'thin',x:300,y:600,width:150,height:4,hp:1000,maxHp:1000,restitution:.8};
  sim._resolveBarrierCollision(b,barrier);
  assert.ok(barrier.hp<1000);assert.ok(b.y<=592);assert.ok(b.vy<0);
  assert.throws(()=>sim.step(1),/Physics step/);
});

test('P2-02: exhausted spawn search neither allocates nor consumes RNG or population',()=>{
  const sim=emptySim();const team=sim.teams[0];
  sim._minClearanceAt=()=>-34;
  const before=[sim.pool.active.length,team.activeCount,team.totalSpawned,sim.rng.s];
  assert.equal(sim._findCollisionFreeSpawnPos(300,400,14,'left'),null);
  assert.equal(sim._spawnBallFromTeam(team,300,400,14),null);
  assert.deepEqual([sim.pool.active.length,team.activeCount,team.totalSpawned,sim.rng.s],before);
});
test('P2-03/P3-01: tied current leader is null; history counts only genuine leader changes and ties draw',()=>{
  const s=emptySim({rules:{winCondition:'most_laps',scoringVersion:2}});
  const [a,b]=s.teams;a.finishedCount=1;b.finishedCount=0;s._updateTeamsAndLeader();
  assert.equal(s.leader,a.id);
  b.finishedCount=1;s._updateTeamsAndLeader();assert.equal(s.leader,null);
  a.finishedCount=2;s._updateTeamsAndLeader();assert.equal(s.leadChanges,0);
  b.finishedCount=3;s._updateTeamsAndLeader();assert.equal(s.leadChanges,1);
  a.finishedCount=3;s.simTime=s.durationSeconds;s._checkWinCondition();assert.equal(s.result.isDraw,true);
  const raw=emptySim({rules:{winCondition:'most_laps'}});
  raw.simTime=raw.durationSeconds;raw._checkWinCondition();assert.equal(raw.result.isDraw,true);
  const legacy=emptySim({rules:{winCondition:'most_laps',scoringVersion:1}});
  legacy.simTime=legacy.durationSeconds;legacy._checkWinCondition();assert.equal(legacy.result.winnerId,legacy.teams[0].id);
});

test('P2-05: Sumo all-out is draw, timeout among current survivors only',()=>{
  const g=new SumoArenaGame({competitorCount:2},1337);
  g.marbles.forEach((b,i)=>Object.assign(b,{x:g.centerX+(i?1:-1)*(g.arenaRadius+20),y:g.centerY,vx:0,vy:0}));
  g.step(dt);assert.equal(g.aliveCount,0);assert.equal(g.getResult().isDraw,true);assert.equal(g.getResult().winner,null);
  const h=new SumoArenaGame({competitorCount:3},1337);
  h.simTime=h.durationSeconds-dt;
  const [a,b,c]=h.marbles;Object.assign(a,{x:h.centerX+h.arenaRadius+30,y:h.centerY,vx:0,vy:0});
  Object.assign(b,{x:h.centerX+100,y:h.centerY,vx:0,vy:0});Object.assign(c,{x:h.centerX-180,y:h.centerY,vx:0,vy:0});
  h.step(dt);assert.equal(h.getResult().winner,b.name);assert.equal(h.winner.isTimeout,true);
});

test('P2-06: Marble Run earliest crossing wins; simultaneous crossing draws independent of array order',()=>{
  function run(reverse,tie){
    const g=new MarbleRunGame({marbleCount:2},1337);
    g.ramps=[];g.pegs=[];g.wheels=[];g.seesaws=[];
    const [a,b]=g.marbles;
    Object.assign(a,{y:g.finishY-(tie?5:10),vy:1200,vx:0});
    Object.assign(b,{y:g.finishY-5,vy:1200,vx:0});
    if(reverse)g.marbles.reverse();g.step(dt);return [g.getResult(),b.name];
  }
  assert.equal(run(false,false)[0].winner,run(false,false)[1]);
  assert.deepEqual(run(false,false),run(true,false));
  assert.equal(run(false,true)[0].isDraw,true);assert.deepEqual(run(false,true),run(true,true));
});

for(const [label,Game] of [['P2-07: Plinko',MegaPlinkoGame],['P2-08: Brick Breaker',BrickBreakerGame]])test(label+' terminal result stays immutable during outro',()=>{
  const g=new Game({durationSeconds:16},1337);
  while(!g.winner)g.step(dt);
  const score=g.getResult().winningScore,finish=g.getResult().finishTime;
  const count=g.getEvents().length;
  assert.equal(g.winner.winningScore,score);assert.equal(g.getEvents().at(-1).type,'finish');
  while(!g.isFinished())g.step(dt);
  assert.equal(g.getResult().winningScore,score);assert.equal(g.getResult().finishTime,finish);
  assert.equal(g.getEvents().length,count);assert.ok(g.winnerBannerAlpha>.95);
  const final=structuredClone(g.getResult());g.step(dt);assert.deepEqual(g.getResult(),final);
});

test('P3-02: fitting a short target never accelerates protected opening or result windows',()=>{
  const events=[{type:'intro',time:0},{type:'gate',time:2},{type:'finish',time:9}];
  const e=new EditorialEngine();
  const concept={mode:'multiplication_vs_speed',rules:{arenaRevision:4}};
  const opts={totalSimSeconds:10,targetOutputSeconds:5};
  const original=e.buildTimeline(concept,events,{},opts);
  const fitted=e.buildTimeline(concept,events,{}, {...opts,fitTargetDuration:true});
  const map=(t,x)=>TimelineExporter.simTimeToVideoTime(t,x);
  for(const w of original.protectedWindows){
    assert.ok(Math.abs((map(fitted,w.end)-map(fitted,w.start))-(map(original,w.end)-map(original,w.start)))<.001);
  }
  assert.ok(fitted.targetOutputSeconds-fitted.finishVideoTime>=.65);
});
test('P3-03: Tetris clear FX deterministic with independent RNG',()=>{
  const a=new TetrisBurstGame({},1337),b=new TetrisBurstGame({},1337),c=new TetrisBurstGame({},1338);
  a._spawnClearParticles([10],true);b._spawnClearParticles([10],true);c._spawnClearParticles([10],true);
  assert.deepEqual(a.particles,b.particles);assert.notDeepEqual(a.particles,c.particles);
  const unaffected=new TetrisBurstGame({},1337);
  assert.equal(a.rng.next(),unaffected.rng.next());
});
test('Suika objective achievement survives later overflow; danger timer uses supplied delta',()=>{
  const g=new SuikaBurstGame({durationSeconds:16},1337);
  g.targetAchieved=true;g.fruits=[{y:0,radius:20,vy:0,dangerTimer:2.79}];
  g._checkMilestones(20,.005);assert.equal(g.finished,false);
  g._checkMilestones(20,.02);assert.equal(g.finished,true);
  assert.equal(g.getResult().finishReason,'TARGET_OBJECTIVE_ACHIEVED');
});

test('legacy weighted survival and finish metrics are labelled as points, not physical counts',()=>{
  const {HUDRenderer}=require('../core/visual/hud-renderer');
  const hud=new HUDRenderer();
  for(const mode of ['last_marble_standing','gravity_vs_chaos']){
    const game=new MarbleLabAdapter({mode,seed:1337,durationSeconds:.1});
    const texts=[];
    const ctx=new Proxy({fillText(v){texts.push(String(v));},measureText(v){return {width:String(v).length*18};}},
      {get(t,k){return t[k]||(()=>{});}});
    while(!game.isFinished())game.step(dt);
    hud.render(ctx,game.observe());
    assert.ok(texts.includes('POINTS'));
    assert.ok(!texts.some(x=>/completed runs|survived with/.test(x)));
  }
});
