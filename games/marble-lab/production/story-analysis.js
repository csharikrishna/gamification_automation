'use strict';
// Editorial evidence, not a model of viewer psychology or retention probability.
// Compare score trajectories in video time. Nothing here mutates the simulation.
const {TimelineExporter}=require('../../../core/production/timeline-exporter');
const clamp=n=>Math.max(0,Math.min(1,n));
const round=n=>Number(n.toFixed(4));
const weights=Object.freeze({comeback_trigger:5,barrier_break:4,elimination:3,shield_block:2,
  multiplication:2,tile_break:3,tile_boost:1,gravity_shift:3,course_stage:3,near_miss:2,gate:1});
// A routine lap is already represented in the score trace. Do not reward
// the same event again as mechanical novelty or an editorial turning point.
function eventWeight(e, mode) {
  if (e.type !== 'gate') return weights[e.type] || 0;
  const gate=e.data?.gateId;
  if (typeof gate !== 'string') return 0;
  if (gate.startsWith('narrow_gate_') && Number.isFinite(e.data?.newWidth)) return 3;
  return mode==='impossible_gate'&&gate==='finish_gate'?3:0;
}
const PROMISES=Object.freeze({
  multiplication_vs_speed:['multiplication','tile_boost'],
  giant_vs_swarm:['barrier_break'],
  gravity_vs_chaos:['gravity_shift'],
  comeback_machine:['comeback_trigger','multiplication'],
  last_marble_standing:['elimination'],
  split_vs_shield:['multiplication','shield_block'],
  impossible_gate:['narrow_gate','finish_gate'],
  one_life_challenge:['elimination']
});
function analyzeStory({concept={},events=[],trace,timeline,result}={}){
  const unavailable=reason=>({version:3,status:'UNAVAILABLE',reason,score:null});
  if(!Array.isArray(trace)||trace.length<2||!Array.isArray(events)||!result?.isFinished||
    !Array.isArray(timeline?.segments)||!timeline.segments.length)return unavailable('MISSING_EVIDENCE');
  const finish=events.find(e=>e?.type==='finish'&&Number.isFinite(e.time));
  if(!finish||finish.time<=0||trace[0]?.time!==0||!trace.at(-1)?.finished||
    Math.abs(trace.at(-1).time-finish.time)>.05)return unavailable('INVALID_BOUNDARY');
  const ids=Array.isArray(trace[0]?.teams)?trace[0].teams.map(t=>t.id):null;
  if(!ids||ids.length!==2||new Set(ids).size!==2||!ids.includes(result.winnerId))return unavailable('INVALID_TEAMS');
  const toVideo=t=>TimelineExporter.simTimeToVideoTime(timeline,t);
  const end=toVideo(finish.time);
  if(!Number.isFinite(end)||end<=0)return unavailable('INVALID_TIMELINE');
  const winIndex=ids.indexOf(result.winnerId),loseIndex=1-winIndex;
  const rows=[];
  for(const r of trace){
    if(!Number.isFinite(r?.time)||r.time<0||!Array.isArray(r.teams)||r.teams.length!==2||
      r.teams.some((t,i)=>t.id!==ids[i]||!Number.isFinite(t.score)||t.score<0)||
      (rows.length&&r.time<=rows.at(-1).simTime))return unavailable('INVALID_TRACE');
    const a=r.teams[winIndex].score,b=r.teams[loseIndex].score;
    const t=toVideo(r.time);
    if(!Number.isFinite(t)||(rows.length&&t<=rows.at(-1).time))return unavailable('INVALID_TIME_MAPPING');
    rows.push({time:t,simTime:r.time,a,b,gap:(a-b)/Math.max(1,a,b),alive:r.active,finished:!!r.finished});
  }
  const final=rows.at(-1);
  if(final.a!==result.winningScore||final.b!==result.losingScore)return unavailable('RESULT_MISMATCH');
  let close=0,lateClose=0,lateObserved=0,observed=0,deficit=0,deficitStart=null,recovery=null;
  const progressWindows=new Set(), progressTimes=[];
  let reversals=0,stableLeader=0,challenger=0,challengerSince=0,bestRecovery=0;
  let deficitAt=null;
  const survival=concept.rules?.winCondition==='last_standing';
  // Piecewise constant time weighting avoids rewarding denser trace sampling.
  // Zero-zero before scoring is not competitive progress.
  for(let i=1;i<rows.length;i++){
    const prev=rows[i-1],r=rows[i],dt=Math.min(end,r.time)-prev.time;
    if(dt<=0||prev.finished)continue;
    observed+=dt;
    const hasStake=prev.a>0||prev.b>0;
    const competitive=hasStake&&prev.a>0&&prev.b>0&&Math.abs(prev.gap)<=.25;
    if(competitive)close+=dt;
    const lateDt=Math.max(0,Math.min(end,r.time)-Math.max(prev.time,end*.65));
    lateObserved+=lateDt;if(competitive)lateClose+=lateDt;
    if((r.a!==prev.a||r.b!==prev.b)&&!r.finished){progressWindows.add(Math.floor(r.time));progressTimes.push(r.time);}
    if(prev.gap<=-.20){
      if(deficitStart===null)deficitStart=prev.time;
      if(r.time-deficitStart>=.5&&-prev.gap>deficit){deficit=-prev.gap;deficitAt=prev.time;bestRecovery=0;}
    }else deficitStart=null;
    if(deficitAt!==null&&!r.finished&&r.time>deficitAt)bestRecovery=Math.max(bestRecovery,clamp((r.gap+deficit)/deficit));
    const leader=prev.gap>=.10?1:prev.gap<=-.10?-1:0;
    if(!leader){challenger=0;continue;}
    if(leader!==challenger){challenger=leader;challengerSince=prev.time;}
    if(r.time-challengerSince>=.5&&stableLeader!==leader){
      if(stableLeader)reversals++;
      stableLeader=leader;
      if(leader===1&&deficit>0&&recovery===null&&!r.finished)recovery=r.time;
    }
  }
  // Repeated contacts in one half-second bin are one beat, not dozens of rewards.
  const bins=new Map(),types=new Set(), demonstrated=new Set();
  for(const e of events){
    if(!e||!Number.isFinite(e.time)||e.time<0||e.time>=finish.time)continue;
    const w=eventWeight(e,concept.mode);
    if(!w)continue;
    const time=toVideo(e.time);if(!Number.isFinite(time)||time<0||time>=end)continue;
    const k=Math.floor(time/.5);
    types.add(e.type);
    demonstrated.add(e.type==='gate'?(e.data.gateId==='finish_gate'?'finish_gate':'narrow_gate'):e.type);
    const old=bins.get(k);
    if(!old||w>old.weight)bins.set(k,{time,weight:w,type:e.type,eventId:e.id??null});
  }
  const beats=[...bins.values()].sort((a,b)=>a.time-b.time);
  let longestGap=0,last=0;
  for(const time of progressTimes.concat(beats.map(b=>b.time)).sort((a,b)=>a-b)){longestGap=Math.max(longestGap,time-last);last=time;}
  longestGap=Math.max(longestGap,end-last);
  const closeFraction=observed?close/observed:0,lateFraction=lateObserved?lateClose/lateObserved:0;
  const progressFraction=clamp(progressWindows.size/Math.max(1,Math.ceil(end)));
  const early=beats.length?clamp(1-beats[0].time/3):0;
  const continuity=clamp(1-longestGap/Math.min(5,end));
  const variety=clamp(types.size/4);
  const density=clamp(beats.length/Math.max(1,end/1.2));
  // Survival finishes at one versus zero by design; measure actual competing
  // time and population change rather than penalizing its necessary final margin.
  const tension=clamp((closeFraction*.45+lateFraction*.40)*Math.min(1,progressFraction*3)+Math.min(2,reversals)*.075);
  const comeback=clamp(deficit/.6)*bestRecovery;
  const progression=clamp(progressFraction*.6+density*.4);
  const promised=[...(PROMISES[concept.mode]||[])];
  if(concept.rules?.courseLayout==='factory_run')promised.push('course_stage');
  const fulfilled=promised.filter(type=>demonstrated.has(type));
  const premise=promised.length?fulfilled.length/promised.length:variety;
  // A sustained recovery can be an interesting arc even if the scores are
  // far apart early. Use the stronger of two evidence-backed trajectories,
  // not a bonus for a named mode or an invented reversal.
  const contestArc=(5*tension+comeback)/6;
  const recoveryArc=(.70*comeback+.30*tension)*Math.min(1,progressFraction*2)*premise;
  const arc=Math.max(contestArc,recoveryArc);
  const score=100*(.15*early+.15*continuity+.10*variety+.20*progression+.30*arc+.10*premise);
  return {version:3,status:'MEASURED_TRACE',score:round(score),format:survival?'survival':'competitive',
    activeSeconds:round(end),firstBeatSeconds:beats.length?round(beats[0].time):null,longestBeatGapSeconds:round(longestGap),
    promisedMechanics:promised,demonstratedMechanics:fulfilled,premiseFulfillment:round(premise),
    distinctBeatTypes:types.size,beatWindows:beats.length,scoreProgressFraction:round(progressFraction),progressWindowSeconds:1,
    arcType:recoveryArc>contestArc?'sustained_recovery':'competitive_contest',contestArc:round(contestArc),recoveryArc:round(recoveryArc),
    competitiveFraction:round(closeFraction),lateCompetitiveFraction:round(lateFraction),sustainedReversals:reversals,
    winnerSustainedDeficit:round(deficit),preFinishRecoveryFraction:round(bestRecovery),
    sustainedRecoverySeconds:recovery===null?null:round(recovery),
    // Bounded evidence: only strongest actual events, never synthetic captions.
    highlights:beats.slice().sort((a,b)=>b.weight-a.weight||a.time-b.time).slice(0,8).sort((a,b)=>a.time-b.time),
    disclaimer:'Deterministic story heuristic, not audience retention or visual certification.'};
}
module.exports={analyzeStory};
