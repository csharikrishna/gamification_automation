'use strict';
// Adapt real game events for the richer mixer only. Never mutate gameplay
// evidence or manufacture a winner. Solo games may emit a result but no finish
// event; the authoritative result timestamp supplies the audio-only resolution.
const map={bounce:'impact',impact:'impact',brick_shatter:'gate',elimination:'gate',
  knockout:'gate',gate_chime:'gate',gate_fanfare:'gate',multiplication_major:'multiplication',
  tally:'impact',celebration:'multiplication',timeout_draw:'tension'};
function immersiveEvents(events,result,duration,clipStart=0,game=null){
  const selected=[];
  for(const e of events){
    const time=e.time;
    if(!Number.isFinite(time)||time<0||time>duration)continue;
    const type=map[e.type]||e.type, out={...e,type,time};
    if(type==='impact'){
      out.mat=e.mat||e.material||(game==='mega_plinko'?'peg':game==='brick_breaker'?'tile':game==='knife_hit'?'peg':game==='canvas_tetris'?'tile':'ball');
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
  // Dense identical reward chimes otherwise stack long tails into noise.
  // Select strongest real event in each 100ms interval; retain exact source
  // timestamps, terminal cues, and a bounded number of material impacts.
  const buckets=new Map(),other=[];
  for(const e of selected){
    const span=(e.type==='gate'||e.type==='multiplication') ? .10 : e.type==='impact' ? .035 : null;
    if(span===null){other.push(e);continue;}
    const key=e.type+':'+Math.floor(e.time/span);
    const rank=Number(e.final?10:e.tier??e.force??e.count??1)||1;
    const group=buckets.get(key)||[];group.push({event:e,rank});group.sort((a,b)=>b.rank-a.rank||a.event.time-b.event.time);
    group.length=Math.min(group.length,e.type==='impact'?4:1);buckets.set(key,group);
  }
  return [...other,...[...buckets.values()].flatMap(g=>g.map(x=>x.event))].sort((a,b)=>a.time-b.time);
}
module.exports={immersiveEvents};
