'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {analyzeStory}=require('../games/marble-lab/production/story-analysis');
const {scoreCandidate,compareCandidates}=require('../games/marble-lab/production/candidate-selector');
const {EditorialEngine}=require('../core/production/editorial-engine');
const {CameraDirector}=require('../core/visual/camera-director');
const hud=require('../core/visual/marble-hud')((x,a,b)=>Math.max(a,Math.min(b,x)));
const {MarbleSpriteCache}=require('../games/marble-lab/rendering/materials');
const timeline={totalSimSeconds:10,segments:[{simStart:0,simEnd:10,playbackRate:1}]};
function story(scores,events,mode='most_laps'){
  const trace=scores.map(([a,b],time)=>({time,finished:time===scores.length-1,
    teams:[{id:'left',score:a},{id:'right',score:b}]}));
  return analyzeStory({concept:{rules:{winCondition:mode}},trace,timeline,
    events:events.concat({id:'finish',type:'finish',time:scores.length-1}),
    result:{isFinished:true,winnerId:'left',winningScore:scores.at(-1)[0],losingScore:scores.at(-1)[1]}});
}
test('progressing competition beats static tie and earns recovery only from real trace',()=>{
  const contacts=Array.from({length:9},(_,i)=>({id:'gate'+i,type:'gate',time:i+.2,data:{gateId:'finish_gate'}}));
  const meaningful=[{id:'unlock',type:'comeback_trigger',time:3.2},{id:'clone',type:'multiplication',time:4.2}];
  const stalled=story([[0,0],[4,4],[4,4],[4,4],[4,4],[4,4],[4,4],[4,4],[4,4],[4,4],[5,4]],contacts);
  const comeback=story([[0,0],[1,4],[2,6],[3,8],[5,9],[8,10],[11,12],[14,13],[17,14],[19,16],[21,20]],contacts.concat(meaningful));
  assert.equal(comeback.status,'MEASURED_TRACE');
  assert.ok(comeback.score>stalled.score);
  assert.ok(comeback.winnerSustainedDeficit>=.5&&comeback.preFinishRecoveryFraction>0);
  assert.ok(comeback.sustainedReversals>=1);
  assert.equal(stalled.winnerSustainedDeficit,0);
  assert.equal(stalled.preFinishRecoveryFraction,0);
  const same=story([[0,0],[1,4],[2,6],[3,8],[5,9],[8,10],[11,12],[14,13],[17,14],[19,16],[21,20]],contacts.concat(meaningful));
  assert.deepEqual(comeback,same);
  assert.equal(analyzeStory({}).score,null);
  const burst=story([[0,0],[1,4],[2,6],[3,8],[5,9],[8,10],[11,12],[14,13],[17,14],[19,16],[21,20]],contacts.concat(meaningful,Array.from({length:100},(_,i)=>({id:'spam'+i,type:'multiplication',time:4.21}))));
  assert.equal(burst.score,comeback.score);
  const metrics={outputDuration:14,firstPayoffSeconds:1,longestGapSeconds:1,marginRatio:.1};
  assert.ok(scoreCandidate({profile:'QUICK',metrics:{...metrics,story:comeback}})>scoreCandidate({profile:'QUICK',metrics:{...metrics,story:stalled}}));
  assert.ok(compareCandidates({passed:false,issues:[],heuristicScore:100},{passed:true,issues:[],heuristicScore:1})>0);
});
test('survival uses actual progressing counts and does not interpret one-zero finish as a stall',()=>{
  const s=story([[6,6],[6,5],[5,5],[5,4],[4,4],[4,3],[3,2],[2,2],[2,1],[1,1],[1,0]],
    Array.from({length:9},(_,i)=>({id:'out'+i,type:'elimination',time:i+.2})),'last_standing');
  assert.equal(s.format,'survival');assert.ok(s.competitiveFraction>0);
  assert.ok(s.scoreProgressFraction>.5);
});
test('camera keeps actual finish and higher-priority events without changing timeline mapping',()=>{
  const events=[{id:'g',type:'gate',time:4,intensity:.9},{id:'unlock',type:'comeback_trigger',time:4.2,intensity:1},
    {id:'late',type:'gate',time:8.9,intensity:1},{id:'f',type:'finish',time:9.1,intensity:1,data:{winner:'LEFT'}}];
  const engine=new EditorialEngine(),concept={rules:{arenaRevision:4}};
  const args={totalSimSeconds:10,durationProfile:'QUICK',enableLoopTransition:false};
  const old=engine.buildTimeline(concept,events,{}, {...args,storyCamera:false});
  const next=engine.buildTimeline(concept,events,{}, {...args,storyCamera:true});
  assert.deepEqual(next.segments,old.segments);assert.equal(next.finishVideoTime,old.finishVideoTime);
  assert.deepEqual(next.audioCues,old.audioCues);assert.deepEqual(next.captionOverlays,old.captionOverlays);
  assert.ok(next.cameraMarkers.some(m=>m.sourceEventId==='unlock'));
  assert.ok(next.cameraMarkers.some(m=>m.sourceEventId==='f'));
  assert.ok(!next.cameraMarkers.some(m=>m.sourceEventId==='g'));
  const camera=new CameraDirector();
  camera.setEditorialMarkers([{time:1,duration:1,priority:90,zoom:1.15,reason:'unlock'},
    {time:1.3,duration:1,priority:15,zoom:1.05,reason:'gate'}]);
  assert.equal(camera.applyEditorialHint(1.4).reason,'unlock');
});
test('live stakes do not reveal winners or invent progress',()=>{
  const state={winCondition:'most_laps',durationSeconds:15,simTime:12,teams:[{metric:30},{metric:29}]};
  assert.equal(hud.competitionStakes(state),'1 LAP APART');
  assert.equal(hud.competitionStakes({...state,arena:{course:{}}}),'1 RUN APART');
  assert.equal(hud.competitionStakes({...state,simTime:2}),null);
  assert.equal(hud.competitionStakes({...state,isFinished:true}),null);
  assert.equal(hud.competitionStakes({...state,teams:[{metric:0},{metric:0}]}),null);
  assert.equal(hud.competitionStakes({...state,winCondition:'last_standing',teams:[{activeCount:1},{activeCount:1}]}),'FINAL TWO');
});
test('sprite cache retains artwork and bounds estimated pixel storage with LRU',()=>{
  const original=global.document;
  const gradient={addColorStop(){}};
  const ctx=new Proxy({createRadialGradient:()=>gradient,createLinearGradient:()=>gradient},{get:(o,k)=>k in o?o[k]:(()=>{})});
  global.document={createElement:()=>({width:0,height:0,getContext:()=>ctx})};
  try{
    const cache=new MarbleSpriteCache(2,20000);
    const get=color=>cache.getSprite(8,color,'glass','dark_arcade',{pixelScale:1});
    const a=get('#112233');get('#223344');assert.equal(get('#112233'),a);get('#334455');
    assert.equal(cache.size,2);assert.equal(get('#112233'),a);
    assert.ok(cache.getStats().evictions>=1);
    assert.ok(cache.getStats().estimatedBytes<=20000);
    assert.equal(cache.getSprite(10000,'#fff','glass','dark_arcade'),null);
    assert.ok(cache.getStats().bypasses>0);
    const small=new MarbleSpriteCache(20,3000);
    small.getSprite(8,'#112233','glass','dark_arcade',{pixelScale:1});
    small.getSprite(8,'#223344','glass','dark_arcade',{pixelScale:1});
    assert.equal(small.size,1);assert.ok(small.getStats().estimatedBytes<=3000);
    cache.clear();assert.equal(cache.getStats().estimatedBytes,0);
  }finally{if(original===undefined)delete global.document;else global.document=original;}
});

test('story pacing preserves opening, first payoff, mechanical highlight and result against compression',()=>{
  const engine=new EditorialEngine();
  const events=[{id:'first',type:'multiplication',time:2},{id:'unlock',type:'comeback_trigger',time:5},{id:'finish',type:'finish',time:9,data:{winner:'LEFT'}}];
  const concept={rules:{arenaRevision:4}};
  const narrative={deadZones:[{startTime:0,endTime:10,recommendedSpeed:2}]};
  const opts={totalSimSeconds:10,enableLoopTransition:false};
  const next=engine.buildTimeline(concept,events,narrative,opts);
  const legacy=engine.buildTimeline(concept,events,narrative,{...opts,storyPacing:false});
  const rate=(t,time)=>t.segments.find(s=>s.simStart<=time&&s.simEnd>time).playbackRate;
  assert.equal(rate(next,.5),1);
  assert.equal(rate(next,2),1);
  assert.equal(rate(next,5),.78);
  assert.equal(rate(next,9.8),1);
  assert.equal(rate(next,3.5),2);
  assert.equal(rate(legacy,5),2);
  assert.ok(next.protectedWindows.some(w=>w.reason==='mechanical_highlight'&&w.sourceEventId==='unlock'));
  assert.ok(next.audioCues.find(c=>c.cue==='payoff').time>=next.finishVideoTime-1e-6);
  assert.ok(next.captionOverlays.find(c=>c.requiresFinish).startTime>=next.finishVideoTime);
  assert.equal(next.segments[0].simStart,0);
  assert.equal(next.segments.at(-1).simEnd,10);
  for(let i=1;i<next.segments.length;i++)assert.equal(next.segments[i-1].simEnd,next.segments[i].simStart);
});

test('live cover never shows the finish; routine gates do not steal protected mechanical windows',()=>{
  const engine=new EditorialEngine();
  const events=[{type:'gate',id:'lap',time:.2,data:{gateId:'finish_gate'}},
    {type:'multiplication',id:'clone',time:1.8},{type:'finish',id:'f',time:9,data:{winner:'LEFT'}}];
  const opts={totalSimSeconds:10,enableLoopTransition:false};
  const t=engine.buildTimeline({mode:'multiplication_vs_speed',rules:{arenaRevision:4}},events,{},opts);
  assert.equal(t.coverPolicy,'live_opening_no_spoiler');
  assert.equal(t.coverFrameSeconds,.45);
  assert.ok(t.coverFrameVideoSeconds<t.finishVideoTime);
  assert.equal(t.protectedWindows.find(w=>w.reason==='first_mechanical_payoff').sourceEventId,'clone');
  const legacy=engine.buildTimeline({mode:'multiplication_vs_speed',rules:{arenaRevision:4}},events,{}, {...opts,storyPacing:false});
  assert.equal(legacy.coverPolicy,undefined);
});
test('opening and survival projection safely frame actual competitors; anticipation does not pre-shake',()=>{
  const arena={leftX:48,rightX:1032,topY:256,bottomY:1740};
  const state={arena,arenaRevision:4,simTime:.45,balls:[
    {x:280,y:340,radius:18,teamId:'left'},{x:720,y:360,radius:12,teamId:'right'}]};
  const full=CameraDirector.marbleLayout({...state,simTime:2},1080,1920,{zoom:1});
  const opening=CameraDirector.marbleLayout(state,1080,1920,{zoom:1});
  assert.ok(opening.scale>full.scale);
  const check=(layout,balls)=>{const v=layout.viewport;
    for(const b of balls){assert.ok(layout.x+(b.x-b.radius-layout.left)*layout.scale>=v.x-1e-6);
      assert.ok(layout.x+(b.x+b.radius-layout.left)*layout.scale<=v.x+v.width+1e-6);
      assert.ok(layout.y+(b.y-b.radius-layout.top)*layout.scale>=v.y-1e-6);
      assert.ok(layout.y+(b.y+b.radius-layout.top)*layout.scale<=v.y+v.height+1e-6);}
  };
  check(opening,state.balls);
  const spread={...state,balls:[{x:70,y:280,radius:18},{x:1010,y:1718,radius:12}]};
  check(CameraDirector.marbleLayout(spread,1080,1920,{zoom:1}),spread.balls);
  const survival={...state,simTime:8,winCondition:'last_standing'};
  check(CameraDirector.marbleLayout(survival,1080,1920,{zoom:1}),survival.balls);
  const camera=new CameraDirector();
  camera.setEditorialMarkers([{time:2,priority:80,reason:'barrier_break_impact',duration:1,zoom:1.2,shake:.3}]);
  assert.equal(camera.applyEditorialHint(1.85).shake,0);
  assert.equal(camera.applyEditorialHint(2).shake,.3);
});
test('payoff margin is authoritative and unavailable before finish',()=>{
  const state={winCondition:'most_laps',result:{winnerId:'left',winningScore:98,losingScore:97}};
  assert.equal(hud.payoffDetail(state),null);
  assert.equal(hud.payoffDetail({...state,isFinished:true}),'WINS BY 1 LAP');
  assert.equal(hud.payoffDetail({...state,isFinished:true,arena:{course:{}}}),'WINS BY 1 RUN');
  assert.equal(hud.payoffDetail({isFinished:true,winCondition:'last_standing',result:{winnerId:'right',winningScore:1,losingScore:0}}),'LAST SURVIVOR');
  assert.equal(hud.payoffDetail({...state,isFinished:true,result:{winnerId:null,winningScore:8,losingScore:8}}),null);
});
test('audio mix thins routine contacts without shifting mechanical or finish timestamps',()=>{
  const {AudioDirector,selectStoryMix}=require('../core/audio/audio-director');
  const director=new AudioDirector();
  const events=Array.from({length:60},(_,i)=>({type:'gate',time:i/100,data:{gateId:'finish_gate'}}));
  events.push({type:'barrier_break',time:.15,intensity:1},{type:'comeback_trigger',time:.35,intensity:1},
    {type:'finish',time:1,intensity:1});
  const raw=director.direct(events,null,null,{storyMix:true});
  assert.ok(raw.filter(d=>d.eventType==='gate').every(d=>d.cue==='click'));
  const narrow=director.direct([{type:'gate',time:.1,data:{gateId:'narrow_gate_0',newWidth:100}}],null,null,{storyMix:true});
  assert.equal(narrow[0].cue,'barrier_break');
  const chosen=selectStoryMix(raw);
  assert.ok(chosen.length<raw.length/2);
  assert.ok(chosen.some(d=>d.eventType==='barrier_break'&&d.time===.15));
  assert.ok(chosen.some(d=>d.eventType==='comeback_trigger'&&d.time===.35));
  assert.ok(chosen.some(d=>d.cue==='payoff'&&d.time===1));
  assert.ok(chosen.every(d=>raw.includes(d)));
  assert.ok(director.verifySync(events).synchronized);
});
test('mode premise requires actual demonstrated mechanics and ignores routine gate spam',()=>{
  const scores=[[0,0],[1,2],[3,3],[5,4],[7,6]];
  const trace=scores.map(([a,b],time)=>({time,finished:time===4,teams:[{id:'left',score:a},{id:'right',score:b}]}));
  const input={concept:{mode:'multiplication_vs_speed',rules:{winCondition:'most_laps'}},trace,timeline,
    result:{isFinished:true,winnerId:'left',winningScore:7,losingScore:6}};
  const finish={type:'finish',time:4};
  const base=analyzeStory({...input,events:[finish]});
  const spam=analyzeStory({...input,events:Array.from({length:200},(_,i)=>({type:'gate',time:i/100,data:{gateId:'finish_gate'}})).concat(finish)});
  assert.equal(base.score,spam.score);
  assert.equal(spam.premiseFulfillment,0);
  const fulfilled=analyzeStory({...input,events:[{type:'multiplication',time:1},{type:'tile_boost',time:2},finish]});
  assert.equal(fulfilled.premiseFulfillment,1);
  assert.ok(fulfilled.score>spam.score);
});
test('sensor artwork does not react to a future timestamp',()=>{
  const {drawSensor}=require('../games/marble-lab/rendering/machine-renderer');
  const labels=[];
  const ctx=new Proxy({fillText(label){labels.push(label);}}, {get:(o,k)=>k in o?o[k]:(()=>{})});
  const gate={kind:'multiply',x:500,y:600,width:200,machine:{lastTime:2,lastAction:'clone',amount:3}};
  drawSensor(ctx,gate,1,false);
  drawSensor(ctx,gate,2.1,false);
  assert.deepEqual(labels,['CLONE','+3']);
});

test('creative comparison permits only intentional editorial differences and requires genuine cover and audio proof',()=>{
  const {assertComparable,assertStoryComparable,STORY_FIXTURES,fixtureKey,parseArgs}=require('../scripts/benchmark-marble-render');
  const before={mode:'multiplication_vs_speed',seed:1027,fps:60,frameCount:600,
    result:{winnerId:'left'},eventHash:'same',traceHash:'same',performance:{encoder:'h264_nvenc'},
    timeline:{totalSimSeconds:10,targetOutputSeconds:10,segments:[{simStart:0,simEnd:10,playbackRate:1}],finishVideoTime:9,loopTransition:{enabled:false}},
    audioDirection:{style:'auto'}};
  const after={...before,frameCount:675,timeline:{...before.timeline,targetOutputSeconds:11.25,finishVideoTime:10,
    segments:[{simStart:0,simEnd:5,playbackRate:1},{simStart:5,simEnd:10,playbackRate:.8}],coverPolicy:'live_opening_no_spoiler'},
    cover:{file:'episode_cover.jpg',frameIndex:27,videoTime:.45,sha256:'a'.repeat(64)},
    audioDirection:{...before.audioDirection,mix:{policy:'story-priority',rawDirectiveCount:100,selectedDirectiveCount:50,payoffCount:1}}};
  assert.doesNotThrow(()=>assertStoryComparable(before,after));
  assert.throws(()=>assertComparable(before,after),/Unmatched/);
  assert.throws(()=>assertStoryComparable(before,{...after,result:{winnerId:'right'}}),/Unmatched/);
  assert.throws(()=>assertStoryComparable(before,{...after,timeline:{...after.timeline,unexpected:true}}),/Unmatched/);
  assert.throws(()=>assertStoryComparable(before,{...after,frameCount:600}),/frame count/);
  assert.throws(()=>assertStoryComparable(before,{...after,cover:{...after.cover,frameIndex:600,videoTime:10}}),/cover\/audio/);
  assert.equal(STORY_FIXTURES.length,8);
  assert.equal(new Set(STORY_FIXTURES.map(fixtureKey)).size,8);
  assert.throws(()=>parseArgs(['--base','base','--out','out','--comparison','story','--capture','rgba']),/Invalid/);
});

test('semantic highlight prefers the genuine later mode payoff over equal routine early events',()=>{
  const engine=new EditorialEngine();
  const events=[{type:'barrier_break',id:'early',time:2,intensity:1},
    {type:'barrier_break',id:'late',time:8,intensity:.8},{type:'finish',id:'finish',time:12,data:{winner:'LEFT'}}];
  const trace=[{time:1,teams:[{score:0},{score:0}]},{time:3,teams:[{score:2},{score:2}]},
    {time:7,teams:[{score:4},{score:8}]},{time:9,teams:[{score:9},{score:8}]}];
  const t=engine.buildTimeline({mode:'giant_vs_swarm',rules:{arenaRevision:4}},events,{},
    {totalSimSeconds:13,competitionTrace:trace,enableLoopTransition:false});
  const w=t.protectedWindows.find(w=>w.reason==='mechanical_highlight');
  assert.equal(w.sourceEventId,'late');assert.equal(w.rate,.78);
  assert.ok(t.finishVideoTime>0);
});
test('gate congestion ignores narrative-only chatter but protects actual near misses and crossings',()=>{
  const {gatePacingZones}=require('../core/production/editorial-engine');
  const trace=Array.from({length:11},(_,i)=>({time:2+i*.5,active:20,stalled:14,teams:[{id:'left',score:1},{id:'right',score:2}]}));
  const events=[{type:'tension',time:3},{type:'bounce',time:3.5},{type:'near_miss',time:4},
    {type:'gate',time:5.5},{type:'finish',time:10}];
  const zones=gatePacingZones(trace,events);
  assert.ok(zones.some(z=>z.startTime<3&&z.endTime>3));
  assert.ok(zones.every(z=>z.recommendedSpeed===1.7));
  assert.ok(zones.every(z=>![4,5.5].some(t=>z.startTime<t&&z.endTime>t)));
});
test('bounded opening candidates exclude finish and composition rewards visible distinct team colors',()=>{
  const {openingFrames,scoreFrame}=require('../scripts/lib/opening-cover');
  assert.deepEqual(openingFrames(60,100,1.2),[0,12,27,42,57,69]);
  assert.deepEqual(openingFrames(60,100,.45),[0,12]);
  const w=100,h=100, blank=new Uint8Array(w*h*3), populated=blank.slice();
  for(let y=35;y<65;y++)for(let x=20;x<75;x++){
    const p=(y*w+x)*3;populated[p+(x<47?0:2)]=255;
  }
  const a=scoreFrame(blank,['#ff0000','#0000ff'],w,h);
  const b=scoreFrame(populated,['#ff0000','#0000ff'],w,h);
  assert.ok(b.score>a.score);assert.ok(b.balance>.9);assert.ok(b.visibility>.9);
  assert.throws(()=>scoreFrame(blank.slice(1),['#ff0000','#0000ff'],w,h),/Invalid opening/);
});
test('survivor stays visible in tighter result hold',()=>{
  const state={arenaRevision:4,winCondition:'last_standing',isFinished:true,simTime:11,
    arena:{leftX:48,rightX:1032,topY:256,bottomY:1740},
    balls:[{x:500,y:800,radius:15,teamId:'left'}]};
  const layout=CameraDirector.marbleLayout(state,1080,1920,{zoom:1});
  const v=layout.viewport,b=state.balls[0];
  assert.ok(layout.focus);
  assert.ok(layout.x+(b.x-b.radius-layout.left)*layout.scale>=v.x);
  assert.ok(layout.x+(b.x+b.radius-layout.left)*layout.scale<=v.x+v.width);
  assert.ok(layout.y+(b.y-b.radius-layout.top)*layout.scale>=v.y);
  assert.ok(layout.y+(b.y+b.radius-layout.top)*layout.scale<=v.y+v.height);
});

test('chosen semantic turning point controls camera priority and survives the audio mix at its real timestamp',()=>{
  const events=[{id:'first',type:'multiplication',time:2,intensity:.8},
    {id:'highlight',type:'multiplication',time:7,intensity:.8,x:400,y:800},
    {id:'noise',type:'tile_break',time:7.05,intensity:1},
    {id:'finish',type:'finish',time:12,data:{winner:'LEFT'}}];
  const t=new EditorialEngine().buildTimeline({mode:'multiplication_vs_speed',rules:{arenaRevision:4}},events,{},
    {totalSimSeconds:13,enableLoopTransition:false});
  const selected=t.protectedWindows.find(w=>w.reason==='mechanical_highlight');
  assert.equal(selected.sourceEventId,'highlight');
  assert.ok(t.cameraMarkers.some(m=>m.sourceEventId==='highlight'&&m.priority===95&&m.storyHighlight));
  const {AudioDirector,selectStoryMix}=require('../core/audio/audio-director');
  const director=new AudioDirector();
  const raw=director.direct(events,null,t,{storyMix:true});
  const protectedCue=raw.find(d=>d.protectedStoryBeat);
  assert.equal(protectedCue.sourceEventId,'highlight');
  assert.ok(selectStoryMix(raw).includes(protectedCue));
  assert.ok(director.verifySync(events,t).synchronized);
});
test('semantic comparison accepts changed congestion only with complete bounded opening selection evidence',()=>{
  const {assertStoryComparable}=require('../scripts/benchmark-marble-render');
  const before={mode:'impossible_gate',seed:7011,fps:60,frameCount:600,
    result:{winnerId:'left'},eventHash:'same',traceHash:'same',performance:{encoder:'h264_nvenc'},
    timeline:{totalSimSeconds:10,targetOutputSeconds:10,segments:[{simStart:0,simEnd:10,playbackRate:1}],finishVideoTime:9,
      congestionZones:[],loopTransition:{enabled:false}},audioDirection:{style:'auto'}};
  const after={...before,timeline:{...before.timeline,congestionZones:[{startTime:3,endTime:4}],coverPolicy:'live_opening_no_spoiler',coverFrameVideoSeconds:.95},
    cover:{file:'x_cover.jpg',frameIndex:57,videoTime:.95,sha256:'a'.repeat(64),
      selectionPolicy:'bounded_opening_composition_v1',candidates:[0,12,27,42,57,69].map(frameIndex=>{const v=frameIndex===57?.8:.5;return {frameIndex,score:v,visibility:v,balance:v,focus:v,detail:v,color:v};})},
    audioDirection:{...before.audioDirection,mix:{policy:'story-priority',rawDirectiveCount:10,selectedDirectiveCount:5,payoffCount:1}}};
  assert.doesNotThrow(()=>assertStoryComparable(before,after,true));
  assert.throws(()=>assertStoryComparable(before,after),/Unmatched/);
  assert.throws(()=>assertStoryComparable(before,{...after,cover:{...after.cover,candidates:after.cover.candidates.slice(1)}},true),/opening selection/);
  assert.throws(()=>assertStoryComparable(before,{...after,cover:{...after.cover,frameIndex:27,videoTime:.45}},true),/opening selection/);
});

test('cover evidence rejects inconsistent components and arbitrary tie selection',()=>{
  const {validateOpeningSelection}=require('../scripts/lib/opening-cover');
  const options={fps:60,frameCount:100,finishVideoTime:1.2};
  const candidates=[0,12,27,42,57,69].map(frameIndex=>({frameIndex,score:.5,visibility:.5,balance:.5,focus:.5,detail:.5,color:.5}));
  const cover={selectionPolicy:'bounded_opening_composition_v1',frameIndex:27,videoTime:.45,candidates};
  assert.equal(validateOpeningSelection(cover,options),true);
  assert.throws(()=>validateOpeningSelection({...cover,frameIndex:42,videoTime:.7},options),/opening selection/);
  assert.throws(()=>validateOpeningSelection({...cover,candidates:candidates.map(c=>({...c,score:.7}))},options),/opening selection/);
  assert.throws(()=>validateOpeningSelection({...cover,candidates:[...candidates.slice(0,5),{...candidates[5],detail:NaN}]},options),/opening selection/);
});

test('maintained semantic benchmark preserves historical comparison and pins maintenance source',()=>{
  const {parseArgs,MAINTAINED_BASELINE,MAINTAINED_BASE_TREE,MAINTAINED_LOCK_BLOB,SEMANTIC_BASELINE}=require('../scripts/benchmark-marble-render');
  const args=['--base','baseline','--out','out','--comparison'];
  assert.equal(parseArgs([...args,'semantic-maintained']).comparison,'semantic-maintained');
  assert.equal(parseArgs([...args,'semantic']).comparison,'semantic');
  assert.equal(MAINTAINED_BASELINE,'eb8e3ceb5393625db897c1ab0ba09d8589be1a8f');
  assert.equal(MAINTAINED_BASE_TREE,'333564f5ffb11c31371b620e4b5bf6868203a4be');
  assert.equal(MAINTAINED_LOCK_BLOB,'4597b6f780bf6bc8b66be5fcd1bb6c1394206524');
  assert.equal(SEMANTIC_BASELINE,'4400aa02a3303a01af3e407ef4d4026d02daf35a');
  assert.throws(()=>parseArgs([...args,'semantic-maintained','--capture','rgba']),/Invalid benchmark options/);
});
