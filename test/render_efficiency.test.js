'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {Readable,PassThrough}=require('node:stream');
const {createFrameTransport}=require('../core/production/frame-transport');
const {assessMotion}=require('../core/production/creative-motion-review');
const {MediaValidator}=require('../core/production/media-validator');
const {parseArgs,assertComparable,median}=require('../scripts/benchmark-marble-render');
function request(parts,index,length){
  const r=Readable.from(parts);r.headers={'x-frame-index':String(index),'content-length':String(length)};return r;
}
function response(){return {status:0,writeHead(s){this.status=s;},end(){this.headersSent=true;}};}
test('RGBA frames have exact byte counts, ordering and bounded transport',async()=>{
  const stream=new PassThrough(),received=[];stream.on('data',b=>received.push(b));
  const t=createFrameTransport(stream,2,{rawFrameBytes:16});
  for(let i=0;i<2;i++){
    const b=Buffer.alloc(16,i+1),res=response();
    await t.frame(request([b.subarray(0,4),b.subarray(4)],i,16),res);assert.equal(res.status,200);
  }
  assert.equal(await t.finish(request([Buffer.from('{}')],0,2),response()),true);
  assert.equal(t.metrics().bytes,32);assert.equal(t.stats().acceptedCount,2);
  assert.deepEqual(Buffer.concat(received),Buffer.concat([Buffer.alloc(16,1),Buffer.alloc(16,2)]));
  const bad=new PassThrough();bad.resume();const t2=createFrameTransport(bad,1,{rawFrameBytes:16});
  const res=response();await t2.frame(request([Buffer.alloc(12)],0,12),res);
  assert.equal(res.status,422);assert.equal(t2.stats().failed,true);bad.destroy();
  assert.throws(()=>createFrameTransport(new PassThrough(),1,{rawFrameBytes:17}));
});
test('motion screen merges intervals, excludes intentional final hold, rejects prolonged stalls',()=>{
  const make=intervals=>({fps:60,frameCount:600,timeline:{finishVideoTime:9},validation:{lowMotionScan:{verified:true,intervals}}});
  const hold=assessMotion(make([{start:4,end:6},{start:5,end:7},{start:9,end:10}]));
  assert.equal(hold.status,'HOLD_FOR_CREATIVE_REVIEW');assert.equal(hold.totalLowMotionSeconds,3);
  assert.equal(assessMotion(make([{start:9,end:10}])).status,'PASS_MOTION_SCREEN');
  assert.throws(()=>assessMotion(make([{start:4,end:30}])));
  assert.throws(()=>assessMotion({}));
});
test('matched benchmark rejects changed outcomes, timeline, duration and encoder',()=>{
  const e={mode:'multiplication_vs_speed',seed:1027,frameCount:886,result:{winnerId:'left'},timeline:{durationProfile:'QUICK'},performance:{encoder:'h264_nvenc'}};
  assert.doesNotThrow(()=>assertComparable(e,JSON.parse(JSON.stringify(e))));
  assert.throws(()=>assertComparable(e,{...e,frameCount:1500}),/frameCount/);
  assert.throws(()=>assertComparable(e,{...e,result:{winnerId:'right'}}),/result/);
  assert.throws(()=>assertComparable(e,{...e,timeline:{durationProfile:'STANDARD'}}),/timeline/);
  assert.throws(()=>assertComparable(e,{...e,performance:{encoder:'libx264'}}),/encoder/);
  assert.equal(median([9,1,5]),5);assert.equal(median([8,2]),5);
  assert.equal(parseArgs(['--base','base','--out','out']).runs,3);
  assert.throws(()=>parseArgs(['--base','base','--out','out','--capture','bad']));
});
test('combined loudness parser preserves measured values and missing data',()=>{
  assert.deepEqual(MediaValidator.parseLoudness('Integrated loudness:\n I: -14.5 LUFS\nTrue peak:\n Peak: -4.5 dBFS'),
    {loudnessLufs:-14.5,truePeakDbtp:-4.5,loudnessStatus:'MEASURED'});
  assert.equal(MediaValidator.parseLoudness('no summary').loudnessStatus,'NOT_MEASURED');
});
