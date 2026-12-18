'use strict';
// Adapt real game events for the richer mixer only. Never mutate gameplay
// evidence or manufacture a winner. Solo games may emit a result but no finish
// event; the authoritative result timestamp supplies the audio-only resolution.
const map={bounce:'impact',impact:'impact',brick_shatter:'gate',elimination:'gate',
  gate_chime:'gate',gate_fanfare:'gate',multiplication_major:'multiplication',
  tally:'impact',celebration:'multiplication',timeout_draw:'tension'};
function immersiveEvents(events,result,duration,clipStart=0){
  const selected=[];
  for(const e of events){
    const time=e.time;
    if(!Number.isFinite(time)||time<0||time>duration)continue;
    const type=map[e.type]||e.type, out={...e,type,time};
    if(type==='impact'){
      out.mat=e.mat||e.material||'ball';
      out.force=Math.max(.1,Math.min(3,Number(e.force??e.impactForce??(e.volume!=null?e.volume*5:1))||1));
      out.speed=Number.isFinite(e.speed)?Math.max(10,Math.min(1400,e.speed)):Math.min(1000,150+400*out.force);
    }
    selected.push(out);
  }
  const finishAt=result?.finishTime-clipStart;
  if(Number.isFinite(finishAt)&&finishAt>=0&&finishAt<=duration&&!selected.some(e=>e.type==='finish')){
    // A neutral resolution cue is intentionally separate from the event trace.
    selected.push({type:'finish',time:finishAt,derivedFromResult:true});
  }
  return selected.sort((a,b)=>a.time-b.time);
}
module.exports={immersiveEvents};
