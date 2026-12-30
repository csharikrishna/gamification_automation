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
const INTRO_HIT_SECONDS=.33;
function arrangement(duration,finish,seed){
  const end=clamp(Number.isFinite(finish)?finish:duration,0,duration);
  // drop: the downbeat after a short count-in. ending: the build into the
  // real finish. Both are read from the video clock, never from new events.
  // The opening intro cue (PremiumAudio.whooshHit, at t=0) lands its hit
  // INTRO_HIT_SECONDS in; the drop shares that downbeat instead of arriving
  // as a second, weaker hit just after it.
  const drop=Math.min(INTRO_HIT_SECONDS,end*.1),build=Math.min(1.6,end*.15);
  return {version:'immersive_v3',seed:seed>>>0,drop,buildFrom:Math.max(drop,end-build),sections:[{name:'count_in',time:0},{name:'hook',time:drop},{name:'build',time:end*.19},{name:'escalation',time:end*.50},{name:'climax',time:end*.78},{name:'resolution',time:end}],finishAt:end};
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
  // The groove's first downbeat lands on the drop; negative beats are the count-in.
  let beat=-a.drop*p.bpm/60,event=0,bassPhase=0,leadPhase=0,noiseState=(seed^0x32ae4f91)>>>0,hp=0,lastNoise=0;
  // Win stinger: a fast rising C-major arpeggio, in the key of the shared finish
  // swell (PremiumAudio.finishHit is C-G-C-E-G), sized to land in the ~1s the
  // video keeps after the finish. It starts at C6, above the swell's register,
  // so it is not masked by it.
  const tonic=chordFreqs[0].root,sting=[0,4,7,12,16].map(x=>1046.5*2**(x/12)),step=.065;
  // Accents (count-in, drop, build, stinger) sit near effect level, not bed level,
  // so they read over narration; gain 0 still silences them.
  const accentGain=Math.min(1,gain*2.1);
  for(let i=0;i<bus.n;i++){
    const t=i/sr,progress=clamp(t/Math.max(.1,end),0,1),done=t>=end;
    while(event+1<events.length&&Math.abs(events[event+1]-t)<Math.abs(events[event]-t))event++;
    const delta=events.length?Math.abs(events[event]-t):Infinity,accent=Math.max(0,1-delta/.32);
    const build=smooth(progress/.3),climax=smooth((progress-.55)/.3);
    const bpm=p.bpm+(p.peak-p.bpm)*(.55*build+.45*climax);
    beat+=bpm/(60*sr);
    const countIn=beat<0;
    const bar=Math.floor(Math.max(0,beat)/4),b=((beat%1)+1)%1,beatSeconds=b*60/bpm;
    const idx=done?0:(bar+Math.floor(seed%4))%4,prev=(idx+3)%4;
    const c=chordFreqs[idx],last=chordFreqs[prev],blend=done?smooth((t-end)/.12):smooth((beat%4)/.25);
    const chord=(f)=>Math.sin(TAU*f*t)+.12*Math.sin(TAU*f*2*t);
    let padL=0,padR=0;
    for(let j=0;j<3;j++){const v=chord(c.pad[j])*blend+chord(last.pad[j])*(1-blend);
      padL+=v*(j===1?.55:.85);padR+=v*(j===1?.95:.55);}
    // The groove starts with more energy after the drop, then still builds.
    const pulse=(.58+.42*build)*(.7+.3*climax);
    bassPhase=(bassPhase+TAU*c.bass/sr)%TAU;
    const bass=countIn?0:(Math.sin(bassPhase)+.23*Math.sin(2*bassPhase))*Math.exp(-b*1.1)*p.bass*pulse;
    const subdivision=Math.floor(Math.max(0,beat)*2),sub=((beat*2)%1+1)%1,noteIndex=(subdivision+Math.floor(bar/2))%8;
    const leadHz=c.leads[noteIndex];leadPhase=(leadPhase+TAU*leadHz/sr)%TAU;
    const melody=countIn?0:(Math.sin(leadPhase)+.18*Math.sin(leadPhase*2))*Math.min(1,sub*25)*Math.exp(-sub*3.6)*p.lead*(.3+.7*build);
    noiseState=(Math.imul(noiseState,1664525)+1013904223)>>>0;
    const noise=noiseState/2147483648-1;
    hp=.92*(hp+noise-lastNoise);lastNoise=noise; // bright, high-passed noise for crash and risers
    const kick=Math.sin(TAU*(48*beatSeconds+2.4*(1-Math.exp(-beatSeconds/.027))))*Math.exp(-beatSeconds/.10);
    const offbeat=(((beat+.5)%1+1)%1)*60/bpm;
    const hi=noise*Math.exp(-offbeat/.019);
    const snare=(Math.floor(beat)%4===1||Math.floor(beat)%4===3)?(noise*.7+Math.sin(TAU*175*beatSeconds)*.3)*Math.exp(-beatSeconds/.07):0;
    let kit=countIn?0:(kick*.8+hi*(.13+.12*climax)+snare*.26)*p.kit*pulse;
    // Count-in: a snare roll that speeds up (8ths to 16ths) and a rising sweep into the drop.
    let fx=0;
    if(t<a.drop){
      const k=smooth(t/a.drop),rate=4+8*k,ph=(t*rate)%1;
      // Kept quiet on purpose, so the drop is a clear jump.
      fx+=(noise*.75+Math.sin(TAU*190*ph/rate)*.25)*Math.exp(-ph/rate/.035)*.025*k;
      fx+=hp*.03*k*k+Math.sin(TAU*tonic*(.5+.5*k)*t)*.012*k;
    }
    // The drop: crash, sub kick and a tonic stab on the first downbeat.
    const sinceDrop=t-a.drop;
    if(sinceDrop>=0&&sinceDrop<1.6){
      const stab=chordFreqs[0].pad.reduce((v,f)=>v+Math.sin(TAU*f*2*sinceDrop),0);
      fx+=hp*.16*Math.exp(-sinceDrop/.5)+
        Math.sin(TAU*(44*sinceDrop+3*(1-Math.exp(-sinceDrop/.03))))*Math.exp(-sinceDrop/.2)*.2+
        stab*Math.min(1,sinceDrop/.006)*Math.exp(-sinceDrop/.28)*.035;
    }
    // Build into the real finish: a tightening snare roll and a rising sweep,
    // then a short breath of silence right before the finish so the hit lands.
    let gap=1;
    if(!done&&t>=a.buildFrom){
      const k=smooth((t-a.buildFrom)/Math.max(.05,end-a.buildFrom)),rate=bpm/60*(2+6*k),ph=(t*rate)%1;
      fx+=noise*Math.exp(-ph/rate/.028)*.15*k+hp*.12*k*k;
      gap=1-smooth((t-(end-.11))/.03);
    }
    // A brief music-space dip around real gameplay accents. Existing cue ducking
    // remains authoritative; no simulated event is added or moved by the score.
    const edge=smooth(t/.12)*smooth((duration-t)/.25);
    // The bed's own chord tail fades fast so the C-major stinger owns the ending.
    const tail=done?Math.exp(-(t-end)/.4):1,active=done?0:smooth((end-t)/.12);
    const level=gain*duck[i]*(1-.22*accent)*edge*gap;
    const melodicL=melody*(noteIndex%2?.75:1),melodicR=melody*(noteIndex%2?1:.75);
    // Win stinger after the finish: five quick rising notes, the top one ringing,
    // plus a crash. All of it fits inside about 0.9s.
    let stingL=0,stingR=0;
    if(done){
      const u=t-end;
      for(let j=0;j<sting.length;j++){const on=u-j*step;if(on<0)break;
        const len=j===sting.length-1?.45:.12,env=Math.min(1,on/.004)*Math.exp(-on/len);
        const v=(Math.sin(TAU*sting[j]*on)+.25*Math.sin(TAU*sting[j]*2*on))*env*.11;
        stingL+=v*(j%2?.75:1);stingR+=v*(j%2?1:.75);}
      stingL+=hp*.08*Math.exp(-u/.35);stingR+=hp*.08*Math.exp(-u/.35);
    }
    const lift=accentGain*(.75+.25*duck[i])*edge,fxLevel=accentGain*(.75+.25*duck[i])*edge*gap;
    bus.dryL[i]+=(padL*p.pad*tail+(bass+kit+melodicL)*active)*level+fx*fxLevel+stingL*lift;
    bus.dryR[i]+=(padR*p.pad*tail+(bass+kit+melodicR)*active)*level+fx*fxLevel+stingR*lift;
    if(bus.sendL&&bus.sendR){bus.sendL[i]+=padL*.004*level*tail;bus.sendR[i]+=padR*.004*level*tail;}
  }
  return a;
}
module.exports={profiles,arrangement,renderImmersive,INTRO_HIT_SECONDS};
