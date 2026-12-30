'use strict';
// Final masters for the immersive score, and the true-peak guard every
// rendered encode goes through (immersive and classic music alike).
//
// linear (Marble Lab): one measured gain to -14 LUFS, then a true-peak limiter
//   running at 192 kHz. Marble mixes are dense, and the levelling chain below
//   flattened their score: a +3 LU build and a +5.5 LU finish came out at
//   about +0.5 LU.
// levelled (generic games): bus compressor + dynamic loudnorm + limiter, as
//   before. These mixes are sparse; the levelling lifts quiet gameplay that a
//   single gain would leave ~8 LU lower (measured on Suika).
//
// AAC can overshoot the limiter by several dB on dense transients (measured:
// +4.8 dB on a Giant vs Swarm mix, ending at +0.9 dBTP). So every encode is
// decoded and re-measured; above CEILING_DBTP the limiter ceiling is lowered by
// the excess and the encode repeated. Same mix, same result: it is
// deterministic. The validator's own -1 dBTP check still runs afterwards.
const {spawnSync}=require('node:child_process');

const TARGET_LUFS=-14;
const CEILING_DBTP=-1.5;
const MAX_ATTEMPTS=3;
// A real mix is never this far from the target; outside it the input is broken.
const MAX_GAIN_DB=24;
const STYLES=Object.freeze({
  linear:{limit:.71,measure:true,chain:(limit,lufs)=>{
    const gain=TARGET_LUFS-lufs;
    if(Math.abs(gain)>MAX_GAIN_DB)throw Error('Immersive master gain out of range: '+gain.toFixed(1)+' dB');
    return 'volume='+gain.toFixed(2)+'dB,aresample=192000,alimiter=limit='+limit+':attack=1:release=60:level=false:latency=true,aresample=48000';
  }},
  levelled:{limit:.54,chain:limit=>'acompressor=threshold=0.125:ratio=3:attack=4:release=120:makeup=1,'+
    'loudnorm=I=-14:TP=-3:LRA=9,aresample=48000,alimiter=limit='+limit+':attack=5:release=60:level=false:latency=true'}
});

function run(args){
  const res=spawnSync('ffmpeg',['-nostdin','-hide_banner','-nostats',...args],{encoding:'utf8',timeout:300000,maxBuffer:32*1024*1024});
  if(res.status!==0||res.error)throw Error('Immersive master measurement failed: '+(res.error?.message||String(res.stderr).slice(-400)));
  return String(res.stderr);
}
const summary=(log,re,what)=>{const m=log.match(re);if(!m)throw Error('Immersive master '+what+' measurement missing');return Number(m[1]);};

// Integrated loudness of the audio a command is about to master. `input` is
// the ffmpeg input arguments. With `complex`, the pre-master mix is that
// filter graph's `label` output; otherwise it is the first audio stream.
function measureLoudness(input,{complex=null,label=null}={}){
  const log=run(complex
    ?[...input,'-filter_complex',complex+';['+label+']ebur128[measured]','-map','[measured]','-f','null','-']
    :[...input,'-map','0:a:0','-af','ebur128','-f','null','-']);
  const lufs=summary(log,/Integrated loudness:\s+I:\s+([-0-9.]+)\s+LUFS/,'loudness');
  if(!Number.isFinite(lufs)||lufs<=-70)throw Error('Immersive master needs a measured, non-silent mix');
  return lufs;
}
function truePeak(file){
  return summary(run(['-i',file,'-map','0:a:0','-af','ebur128=peak=true','-f','null','-']),/True peak:\s+Peak:\s+([-0-9.]+)\s+dBFS/,'true peak');
}

// Masters and encodes through `encode(chain)`, which must apply the filter
// chain it is given to the pre-master audio and write `output`. `style` is a
// name from STYLES or a {name,limit,chain(limit)} master defined by its owner
// (the classic chains). Returns the evidence: style, limiter ceiling used,
// attempts and the decoded true peak.
function encodeMastered({style,input,complex=null,label=null,encode,output}){
  const s=typeof style==='string'?STYLES[style]:style;
  if(!s||typeof s.chain!=='function'||!Number.isFinite(s.limit))throw Error('Unknown immersive master style '+(s?.name||style));
  const name=typeof style==='string'?style:s.name;
  const lufs=s.measure?measureLoudness(input,{complex,label}):null;
  let limit=s.limit;
  for(let attempt=1;attempt<=MAX_ATTEMPTS;attempt++){
    encode(s.chain(limit,lufs));
    const tp=truePeak(output);
    if(tp<=CEILING_DBTP)return {style:name,inputLufs:lufs,limit,attempts:attempt,truePeakDbtp:tp};
    limit=Number((limit*10**(-(tp-CEILING_DBTP+.2)/20)).toFixed(4));
  }
  throw Error('Immersive master could not hold true peak at '+CEILING_DBTP+' dBTP');
}

// Marble Lab uses the linear master; every other game keeps levelling.
const styleFor=game=>game==='marble_lab'?'linear':'levelled';

module.exports={TARGET_LUFS,CEILING_DBTP,STYLES,styleFor,measureLoudness,truePeak,encodeMastered};
