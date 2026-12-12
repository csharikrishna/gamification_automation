'use strict';
// Publishing suitability is separate from technical integrity. An intentional
// winner hold is not a gameplay stall. Fail closed when scan evidence is absent.
function assessMotion(evidence){
  const scan=evidence?.validation?.lowMotionScan;
  const finish=evidence?.timeline?.finishVideoTime;
  const duration=evidence?.frameCount/evidence?.fps;
  if(!scan?.verified||!Array.isArray(scan.intervals)||!Number.isFinite(duration)||duration<=0||
    !Number.isFinite(finish)||finish<=0||finish>duration+.15)throw new Error('Missing verified creative motion evidence');
  const intervals=[];
  for(const i of scan.intervals){
    if(!Number.isFinite(i.start)||!Number.isFinite(i.end)||i.start<0||i.end<i.start||i.end>duration+.15)
      throw new Error('Invalid creative motion interval');
    const end=Math.min(i.end,finish);
    if(end>i.start)intervals.push({start:i.start,end});
  }
  intervals.sort((a,b)=>a.start-b.start);
  const merged=[];
  for(const i of intervals){
    const last=merged.at(-1);
    if(last&&i.start<=last.end)last.end=Math.max(last.end,i.end);
    else merged.push({...i});
  }
  const total=merged.reduce((a,i)=>a+i.end-i.start,0);
  const longest=merged.reduce((a,i)=>Math.max(a,i.end-i.start),0);
  const reasons=[];
  if(longest>=2)reasons.push('PROLONGED_GAMEPLAY_LOW_MOTION');
  if(total>=3||total/finish>=.20)reasons.push('CUMULATIVE_GAMEPLAY_LOW_MOTION');
  return {status:reasons.length?'HOLD_FOR_CREATIVE_REVIEW':'PASS_MOTION_SCREEN',
    totalLowMotionSeconds:total,longestLowMotionSeconds:longest,gameplayFraction:total/finish,
    intervals:merged,reasons,disclaimer:'Editorial screen, not a retention prediction or technical media failure.'};
}
module.exports={assessMotion};
