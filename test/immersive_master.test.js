'use strict';
// The immersive masters and the true-peak guard every immersive encode uses.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync,spawnSync}=require('node:child_process');
const M=require('../core/audio/immersive-master');
const {arrangement,INTRO_HIT_SECONDS}=require('../core/audio/immersive-score');
const {PremiumAudio}=require('../core/audio/premium-mixer');

const temp=t=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'imaster-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d;};
const lufs=(file,extra=[])=>{const e=spawnSync('ffmpeg',['-nostdin','-hide_banner',...extra,'-i',file,'-map','0:a:0','-af','ebur128','-f','null','-'],{encoding:'utf8'}).stderr;
  return Number(e.match(/Integrated loudness:\s+I:\s+([-0-9.]+)/)[1]);};
// A 6 s mix: 3 s of busy "gameplay", then 3 s, 6 dB louder, of "finish".
function shapedMix(dir){
  const wav=path.join(dir,'mix.wav');
  execFileSync('ffmpeg',['-nostdin','-v','error','-y','-f','lavfi','-i',"aevalsrc='(0.05+0.05*gte(t,3))*(sin(2*PI*220*t)+0.5*sin(2*PI*1760*t)*exp(-mod(t,0.125)*30))':s=48000:d=6",
    '-ac','2','-c:a','pcm_f32le',wav]);
  return wav;
}
const encodeTo=(input,output)=>af=>execFileSync('ffmpeg',['-nostdin','-v','error','-y','-i',input,'-af',af,'-c:a','aac','-b:a','160k',output]);

test('linear master lands on -14 LUFS under the true-peak ceiling and keeps the mix shape',t=>{
  const dir=temp(t),wav=shapedMix(dir),out=path.join(dir,'linear.m4a');
  const r=M.encodeMastered({style:'linear',input:['-i',wav],output:out,encode:encodeTo(wav,out)});
  assert.equal(r.style,'linear');assert.equal(r.attempts,1);assert(r.truePeakDbtp<=M.CEILING_DBTP);
  assert(Math.abs(lufs(out)-M.TARGET_LUFS)<=1,'integrated loudness near target');
  const rise=lufs(out,['-ss','3.2'])-lufs(out,['-t','2.8']);
  assert(Math.abs(rise-6)<=1,'a 6 dB rise stays about 6 dB, got '+rise.toFixed(2));
});

test('levelled master flattens the same rise, which is why Marble Lab uses linear',t=>{
  const dir=temp(t),wav=shapedMix(dir),out=path.join(dir,'levelled.m4a');
  const r=M.encodeMastered({style:'levelled',input:['-i',wav],output:out,encode:encodeTo(wav,out)});
  assert.equal(r.inputLufs,null);assert(r.truePeakDbtp<=M.CEILING_DBTP);
  const rise=lufs(out,['-ss','3.2'])-lufs(out,['-t','2.8']);
  assert(rise<4,'levelling compresses the rise, got '+rise.toFixed(2));
  assert.equal(M.styleFor('marble_lab'),'linear');
  for(const g of ['mega_plinko','brick_breaker','suika_game','mob_multiplier_rush','multi_race'])assert.equal(M.styleFor(g),'levelled');
});

test('the guard lowers the limiter ceiling when the encoded true peak is too high',t=>{
  const dir=temp(t),out=path.join(dir,'guard.m4a'),limits=[];
  // An encoder that overshoots its limiter by 5 dB, as AAC can on dense transients.
  const hot=chain=>{const limit=Number(chain.match(/alimiter=limit=([0-9.]+)/)[1]);limits.push(limit);
    execFileSync('ffmpeg',['-nostdin','-v','error','-y','-f','lavfi','-i',"aevalsrc='"+(limit*10**(5/20)).toFixed(5)+"*sin(2*PI*997*t)|"+(limit*10**(5/20)).toFixed(5)+"*sin(2*PI*997*t)':s=48000:d=2",
      '-c:a','aac','-b:a','160k',out]);};
  const r=M.encodeMastered({style:'levelled',input:null,output:out,encode:hot});
  assert(r.attempts>=2,'it re-encoded');assert(r.truePeakDbtp<=M.CEILING_DBTP);
  assert(limits.every((x,i)=>i===0||x<limits[i-1]),'each retry lowers the ceiling');
  assert.equal(M.truePeak(out),r.truePeakDbtp);
  // An encoder that never comes under the ceiling fails closed.
  const stuck=()=>execFileSync('ffmpeg',['-nostdin','-v','error','-y','-f','lavfi','-i',"aevalsrc='0.99*sin(2*PI*997*t)|0.99*sin(2*PI*997*t)':s=48000:d=1",'-c:a','aac','-b:a','160k',out]);
  assert.throws(()=>M.encodeMastered({style:'levelled',input:null,output:out,encode:stuck}),/could not hold true peak/);
});

test('silent or unmeasurable mixes are refused, not mastered',t=>{
  const dir=temp(t),wav=path.join(dir,'silence.wav');
  execFileSync('ffmpeg',['-nostdin','-v','error','-y','-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t','2','-c:a','pcm_s16le',wav]);
  assert.throws(()=>M.measureLoudness(['-i',wav]),/non-silent/);
  assert.throws(()=>M.measureLoudness(['-i',path.join(dir,'missing.wav')]),/measurement failed/);
  assert.throws(()=>M.encodeMastered({style:'loud',input:['-i',wav],output:wav,encode:()=>{}}),/Unknown immersive master style/);
});

test('the score drop lands on the intro cue hit instead of just after it',()=>{
  // Find where PremiumAudio.whooshHit's hit starts when the cue fires at t=0.
  const sr=48000,n=sr,bus={n,dryL:new Float32Array(n),dryR:new Float32Array(n),sendL:new Float32Array(n),sendR:new Float32Array(n)};
  new PremiumAudio(sr).whooshHit(bus,0);
  const env=i=>{let s=0;for(let k=i;k<i+240;k++)s+=bus.dryL[k]**2;return s;};
  let hit=0;for(let i=240;i<n-240;i+=48)if(env(i)>8*env(i-240)&&env(i)>env(hit))hit=i;
  assert(Math.abs(hit/sr-INTRO_HIT_SECONDS)<=.02,'whoosh hit at '+(hit/sr).toFixed(3)+'s');
  for(const [duration,finish] of [[14,12],[22,20.5],[50,48]]){const a=arrangement(duration,finish,3);
    assert.equal(a.drop,INTRO_HIT_SECONDS);assert.equal(a.version,'immersive_v3');}
  // Very short clips keep a proportional count-in.
  assert(arrangement(2,2,3).drop<INTRO_HIT_SECONDS);
});

test('the validator says whether the true peak was too high or not measured',async t=>{
  const {MediaValidator}=require('../core/production/media-validator');
  const dir=temp(t),hot=path.join(dir,'hot.mp4');
  execFileSync('ffmpeg',['-nostdin','-v','error','-y','-f','lavfi','-i','testsrc2=size=320x240:rate=30','-f','lavfi','-i',
    "aevalsrc='0.999*sin(2*PI*997*t)|0.999*sin(2*PI*997*t)':s=48000",'-t','1','-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p',
    '-c:a','aac','-b:a','160k','-shortest',hot]);
  await assert.rejects(MediaValidator.validateVideoFile(hot,{requireTruePeak:true}),/true peak -?[0-9.]+ dBTP is above -1 dBTP/);
  // A file without a measurable peak is reported as not measured, not as loud.
  const quiet=path.join(dir,'video-only.mp4');
  execFileSync('ffmpeg',['-nostdin','-v','error','-y','-f','lavfi','-i','testsrc2=size=320x240:rate=30','-t','1','-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p',quiet]);
  await assert.rejects(MediaValidator.validateVideoFile(quiet,{requireTruePeak:true}),/true peak could not be measured/);
});

test('a classic master defined by its owner goes through the same guard',t=>{
  const dir=temp(t),wav=shapedMix(dir),out=path.join(dir,'classic.m4a');
  const classic={name:'classic_test',limit:.7,chain:limit=>'loudnorm=I=-14:TP=-2:LRA=11,aresample=192000,alimiter=limit='+limit+':attack=5:release=50:level=false,aresample=48000'};
  const r=M.encodeMastered({style:classic,input:null,output:out,encode:encodeTo(wav,out)});
  assert.equal(r.style,'classic_test');assert.equal(r.inputLufs,null);assert(r.truePeakDbtp<=M.CEILING_DBTP);
  assert.throws(()=>M.encodeMastered({style:{name:'broken'},input:null,output:out,encode:()=>{}}),/Unknown immersive master style broken/);
});
