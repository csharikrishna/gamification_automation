'use strict';
// Original, deterministic procedural score. No external music or licensed recording.
// The original event SFX bus remains authoritative. New music is a quiet independent layer.
const PROFILES=Object.freeze({
  playful:{bpm:128,peakBpm:144,chords:[[0,4,7],[2,5,9],[-3,0,4],[5,9,12]],pad:.012,kick:.060,hat:.013,arp:.020},
  suspense:{bpm:104,peakBpm:140,chords:[[0,3,7],[-4,0,3],[3,7,10],[-2,2,5]],pad:.018,kick:.070,hat:.010,arp:.012},
  mechanical:{bpm:120,peakBpm:152,chords:[[0,3,7],[-2,2,5],[0,5,7],[-5,-2,2]],pad:.012,kick:.080,hat:.017,arp:.014},
  airy:{bpm:96,peakBpm:124,chords:[[0,4,7],[5,9,12],[-3,0,4],[2,5,9]],pad:.020,kick:.044,hat:.008,arp:.016}
});
const {renderImmersive}=require('./immersive-score');
const STYLES=['auto','classic',...Object.keys(PROFILES),'immersive',...Object.keys(PROFILES).map(x=>'immersive_'+x)];
const DEFAULTS={multiplication_vs_speed:'playful',factory_run:'mechanical',giant_vs_swarm:'mechanical',gravity_vs_chaos:'airy',
  last_marble_standing:'suspense',comeback_machine:'suspense',impossible_gate:'mechanical',split_vs_shield:'playful',one_life_challenge:'suspense'};
function selectMusicStyle(requested='auto',mode='race',seed=0){
  if(!STYLES.includes(requested))throw new Error('Unknown music style');
  if(requested==='immersive'){const gameStyles={multi_race:'playful',multi_race_premium:'mechanical',mob_multiplier_rush:'mechanical',mega_plinko:'playful',sumo_arena:'suspense',brick_breaker:'mechanical',marble_run:'airy',canvas_tetris:'mechanical',suika_game:'playful',knife_hit:'suspense'};return 'immersive_'+(DEFAULTS[mode]||gameStyles[mode]||Object.keys(PROFILES)[(Number(seed)>>>0)%4]);}
  if(requested!=='auto')return requested;
  return DEFAULTS[mode]||Object.keys(PROFILES)[(Number(seed)>>>0)%4];
}
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const TAU=2*Math.PI;
function renderMusicBed({bus,sampleRate,duck,duration,style,seed=0,tensionAt,finishAt,dramaTimes=[],gain=1}){
  if(typeof style==='string'&&style.startsWith('immersive_'))return renderImmersive({bus,sampleRate,duck,duration,style,seed,tensionAt,finishAt,dramaTimes,gain});
  const p=PROFILES[style];
  if(!p)throw new Error('Unknown adaptive music style');
  if(!Number.isFinite(gain)||gain<0||gain>1)throw new Error('Invalid music gain');
  const n=bus.n,sr=sampleRate,root=[-2,0,2,3,5][(seed>>>0)%5];
  tensionAt=clamp(Number.isFinite(tensionAt)?tensionAt:duration*.65,0,duration);
  finishAt=clamp(Number.isFinite(finishAt)?finishAt:duration,duration>0?Math.min(.1,duration):0,duration);
  const times=dramaTimes.filter(Number.isFinite).sort((a,b)=>a-b);
  // Precompute note frequencies, not repeated pow() per sample. Moving nearest-event
  // pointer replaces an O(samples * events) scan with O(samples + events).
  const freqs=[...p.chords,[0,7,12]].map(ch=>ch.map(note=>220*Math.pow(2,(note+root-12)/12)));
  let eventIndex=0,phase=0;
  const fadeSamples=Math.max(1,Math.floor(.25*sr));
  for(let s=0;s<n;s++){
    const t=s/sr;
    while(eventIndex+1<times.length&&Math.abs(times[eventIndex+1]-t)<=Math.abs(times[eventIndex]-t))eventIndex++;
    const distance=times.length?Math.abs(times[eventIndex]-t):Infinity;
    const swell=.16*Math.max(0,1-distance/.65);
    const progress=t<tensionAt?.50+.25*t/Math.max(.1,tensionAt):.75+.25*clamp((t-tensionAt)/Math.max(.2,finishAt-tensionAt),0,1);
    const tension=clamp(progress+swell,.35,1);
    const finished=t>=finishAt;
    // Integrate beat phase so tempo transitions do not abruptly reset rhythm.
    phase+=(p.bpm+(p.peakBpm-p.bpm)*tension)/(60*sr);
    const beat=(phase%1)*60/(p.bpm+(p.peakBpm-p.bpm)*tension);
    const chordIndex=Math.floor(t/2)%p.chords.length;
    const chord=finished?freqs.at(-1):freqs[chordIndex];
    const prev=finished?freqs[chordIndex]:freqs[(chordIndex+p.chords.length-1)%p.chords.length];
    const blend=clamp((finished?t-finishAt:t%2)/.10,0,1);
    let pad=0;
    for(let j=0;j<3;j++){
      const a=Math.sin(TAU*chord[j]*t)+.16*Math.sin(TAU*chord[j]*2*t);
      if(blend>=1)pad+=a;
      else {const b=Math.sin(TAU*prev[j]*t)+.16*Math.sin(TAU*prev[j]*2*t);pad+=a*blend+b*(1-blend);}
    }
    const kick=finished?0:Math.sin(TAU*(55+34*Math.exp(-beat/.028))*beat)*Math.exp(-beat/.085);
    const hatPhase=(phase+.5)%1,hatTime=hatPhase*60/p.bpm;
    const noise=((Math.imul(s+1,1103515245)+12345)>>>16)/32768-1;
    const hat=finished?0:noise*Math.exp(-hatTime/.010);
    const arpStep=Math.floor(phase*2)%3;
    const arp=finished?0:Math.sin(TAU*chord[arpStep]*4*t)*Math.exp(-((phase*2)%1)*4);
    const envelope=Math.min(1,s/fadeSamples,Math.max(0,(n-1-s)/fadeSamples));
    const tail=finished?Math.max(.22,1-(t-finishAt)/1.6):1;
    const level=duck[s]*gain*envelope;
    const v=(pad*p.pad*tail+kick*p.kick*tension+hat*p.hat+arp*p.arp*tension)*level;
    bus.dryL[s]+=v;bus.dryR[s]+=v;
    if(bus.sendL&&bus.sendR){bus.sendL[s]+=pad*.0035*level*tail;bus.sendR[s]+=pad*.0035*level*tail;}
  }
}
module.exports={STYLES,PROFILES,selectMusicStyle,renderMusicBed};
