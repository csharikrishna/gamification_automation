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
  assert.equal(rate(next,5),.85);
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
