'use strict';
// Original, seeded score: separate bass, kit, sustained harmony, melodic motif
// and event-responsive transitions. Sample clock is the video clock.
const TAU=2*Math.PI;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const profiles=Object.freeze({
  playful:{bpm:118,peak:143,scale:[0,2,4,7,9,12],roots:[0,5,9,7],bass:.054,pad:.028,lead:.044,kit:.062},
  suspense:{bpm:91,peak:126,scale:[0,3,5,7,10,12],roots:[0,-2,-5,-4],bass:.065,pad:.032,lead:.035,kit:.060},
  mechanical:{bpm:110,peak:150,scale:[0,3,5,7,10,12],roots:[0,-5,-2,3],bass:.065,pad:.024,lead:.034,kit:.077},
  airy:{bpm:83,peak:116,scale:[0,2,4,7,9,12],roots:[0,7,5,9],bass:.038,pad:.040,lead:.043,kit:.044}
});
function hash(n,seed){let x=(n^seed)>>>0;x=Math.imul(x^(x>>>16),0x45d9f3b);x=Math.imul(x^(x>>>16),0x45d9f3b);return ((x^(x>>>16))>>>0)/4294967296;}
function smooth(x){x=clamp(x,0,1);return x*x*(3-2*x);}
function arrangement(duration,finish,seed){
  const end=clamp(Number.isFinite(finish)?finish:duration,0,duration);
  return {version:'immersive_v1',seed:seed>>>0,sections:[{name:'hook',time:0},{name:'build',time:end*.19},{name:'escalation',time:end*.50},{name:'climax',time:end*.78},{name:'resolution',time:end}],finishAt:end};
}
function renderImmersive({bus,sampleRate:sr,duck,duration,style,seed=0,finishAt,dramaTimes=[],gain=1}){
  const p=profiles[style.replace(/^immersive_/,'')];
  if(!p||!Number.isFinite(gain)||gain<0||gain>1||!Number.isFinite(duration)||duration<=0||
    !Number.isFinite(sr)||sr<=0||bus.n!==duck.length)throw Error('Invalid immersive score settings');
  const a=arrangement(duration,finishAt,seed);const end=a.finishAt;
  const root=[-3,0,2,5,7][Math.floor(hash(17,seed)*5)],hz=note=>220*2**((note+root)/12);
  const motif=Array.from({length:8},(_,j)=>p.scale[Math.floor(hash(j+100,seed)*p.scale.length)]);
  const chordFreqs=p.roots.map(r=>({pad:[hz(r-12),hz(r+(p.scale[2]===4?4:3)-12),hz(r+7-12)],bass:hz(r-24),
    leads:motif.map(note=>hz(r+note)),root:hz(r)}));
  const events=dramaTimes.filter(x=>Number.isFinite(x)&&x>=0&&x<=end).sort((a,b)=>a-b);
  let beat=0,event=0,bassPhase=0,leadPhase=0,noiseState=(seed^0x32ae4f91)>>>0;
  for(let i=0;i<bus.n;i++){
    const t=i/sr,progress=clamp(t/Math.max(.1,end),0,1),done=t>=end;
    while(event+1<events.length&&Math.abs(events[event+1]-t)<Math.abs(events[event]-t))event++;
    const delta=events.length?Math.abs(events[event]-t):Infinity,accent=Math.max(0,1-delta/.32);
    const build=smooth(progress/.3),climax=smooth((progress-.55)/.3);
    const bpm=p.bpm+(p.peak-p.bpm)*(.55*build+.45*climax);
    beat+=bpm/(60*sr);
    const bar=Math.floor(beat/4),b=beat%1,beatSeconds=b*60/bpm;
    const idx=done?0:(bar+Math.floor(seed%4))%4,prev=(idx+3)%4;
    const c=chordFreqs[idx],last=chordFreqs[prev],blend=done?smooth((t-end)/.12):smooth((beat%4)/.25);
    const chord=(f)=>Math.sin(TAU*f*t)+.12*Math.sin(TAU*f*2*t);
    let padL=0,padR=0;
    for(let j=0;j<3;j++){const v=chord(c.pad[j])*blend+chord(last.pad[j])*(1-blend);
      padL+=v*(j===1?.55:.85);padR+=v*(j===1?.95:.55);}
    const pulse=(.43+.57*build)*(.7+.3*climax);
    bassPhase=(bassPhase+TAU*c.bass/sr)%TAU;
    const bass=(Math.sin(bassPhase)+.23*Math.sin(2*bassPhase))*Math.exp(-b*1.1)*p.bass*pulse;
    const subdivision=Math.floor(beat*2),sub=(beat*2)%1,noteIndex=(subdivision+Math.floor(bar/2))%8;
    const leadHz=c.leads[noteIndex];leadPhase=(leadPhase+TAU*leadHz/sr)%TAU;
    const melody=(Math.sin(leadPhase)+.18*Math.sin(leadPhase*2))*Math.min(1,sub*25)*Math.exp(-sub*3.6)*p.lead*(.3+.7*build);
    noiseState=(Math.imul(noiseState,1664525)+1013904223)>>>0;
    const noise=noiseState/2147483648-1;
    const kick=Math.sin(TAU*(48*beatSeconds+2.4*(1-Math.exp(-beatSeconds/.027))))*Math.exp(-beatSeconds/.10);
    const offbeat=((beat+.5)%1)*60/bpm;
    const hi=noise*Math.exp(-offbeat/.019);
    const snare=(Math.floor(beat)%4===1||Math.floor(beat)%4===3)?(noise*.7+Math.sin(TAU*175*beatSeconds)*.3)*Math.exp(-beatSeconds/.07):0;
    const kit=(kick*.8+hi*(.13+.12*climax)+snare*.26)*p.kit*pulse;
    // A brief music-space dip around real gameplay accents. Existing cue ducking
    // remains authoritative; no simulated event is added or moved by the score.
    const edge=smooth(t/.12)*smooth((duration-t)/.25);
    const tail=done?Math.exp(-(t-end)/.7):1,active=done?0:smooth((end-t)/.12);
    const level=gain*duck[i]*(1-.22*accent)*edge;
    const melodicL=melody*(noteIndex%2?.75:1),melodicR=melody*(noteIndex%2?1:.75);
    const resolution=done?Math.sin(TAU*chordFreqs[0].root*(t-end))*.018*smooth((t-end)/.05)*tail:0;
    bus.dryL[i]+=(padL*p.pad*tail+(bass+kit+melodicL)*active+resolution)*level;
    bus.dryR[i]+=(padR*p.pad*tail+(bass+kit+melodicR)*active+resolution)*level;
    if(bus.sendL&&bus.sendR){bus.sendL[i]+=padL*.004*level*tail;bus.sendR[i]+=padR*.004*level*tail;}
  }
  return a;
}
module.exports={profiles,arrangement,renderImmersive};
