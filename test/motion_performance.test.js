'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {Readable,PassThrough}=require('node:stream');
const hud=require('../core/visual/marble-hud')((x,a,b)=>Math.max(a,Math.min(b,x)));
const {renderDocument,publicFiles}=require('../scripts/lib/studio-http');
const {createFrameTransport}=require('../core/production/frame-transport');

function canvas(){
  const draws=[],calls={measure:0,stroke:0};
  const ctx=new Proxy({fillText(word,x,y,maxWidth){draws.push({word,colour:this.fillStyle,maxWidth});},
    measureText(word){calls.measure++;return {width:String(word).length*18};},
    stroke(){calls.stroke++;}}, {get(o,k){return k in o?o[k]:(()=>{});}});
  return {ctx,draws,calls};
}
test('render shell uses canonical script order, fonts and registry without interactive Studio',()=>{
  const root=path.resolve(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8');
  const page=renderDocument(html,publicFiles(root));
  const scripts=s=>[...s.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)].map(m=>m[1]);
  assert.deepEqual(scripts(page),scripts(html).filter(p=>p!=='studio/studio.js'));
  assert.ok(page.includes('studio/studio.css'));assert.ok(page.includes('src/game_manager.js'));
  assert.ok(!page.includes('simCanvas'));assert.ok(!page.includes('studio/studio.js'));
  assert.throws(()=>renderDocument('<script src=".env"></script>',new Set()),/Unregistered/);
});
test('typography preserves every word, stable colors and bounded layout cache',()=>{
  const m=canvas();
  const draw=(text,age,kind='normal')=>hud.kineticWords(m.ctx,text,500,100,900,80,'#fff',age,['#00f','#f00'],1,kind);
  draw('2 vs 37',0,'opening');
  assert.deepEqual(m.draws.map(d=>d.word),['2','vs','37']);
  assert.deepEqual(m.draws.map(d=>d.colour),['#00f','#fff','#f00']);
  const first=m.calls.measure; m.draws.length=0;
  for(let i=0;i<900;i++)draw('2 vs 37',i/60);
  assert.equal(m.calls.measure,first);
  assert.equal(hud.layoutStats(m.ctx).hits,900);
  for(let i=0;i<400;i++)draw('SCORE '+i,.6);
  assert.ok(hud.layoutStats(m.ctx).entries<=hud.layoutStats(m.ctx).limit);
  hud.clearLayouts(m.ctx);assert.equal(hud.layoutStats(m.ctx).entries,0);
});
test('event motion is deterministic, readable and settles without continual flashes',()=>{
  for(const kind of ['opening','winner','impact','unlock','clone','speed','flip','shield','release','lead','stage']){
    for(let i=0;i<=60;i++){
      const pose=hud.kineticPose(i/60,1,kind);
      assert.ok(pose.alpha>=.82&&pose.alpha<=1&&pose.scale>=.9&&pose.scale<=1.1);
      assert.deepEqual(pose,hud.kineticPose(i/60,1,kind));
    }
    const end=hud.kineticPose(1,1,kind);assert.equal(end.scale,1);assert.equal(end.alpha,1);
  }
  const m=canvas();hud.kineticWords(m.ctx,'BOOST!',500,100,500,32,'#fff',.08,null,1,'speed');
  assert.ok(m.calls.stroke>0);const strokes=m.calls.stroke;
  hud.kineticWords(m.ctx,'BOOST!',500,100,500,32,'#fff',.8,null,1,'speed');
  assert.equal(m.calls.stroke,strokes);
  const state={mode:'comeback_machine',simTime:5,events:[{type:'comeback_trigger',id:'actual',time:4.9,data:{reinforcements:10}}]};
  assert.equal(hud.currentMoment(state).text,'+10 BALLS!');assert.equal(hud.currentMoment(state).motion,'unlock');
  state.isFinished=true;assert.equal(hud.currentMoment(state),null);
  assert.equal(hud.scorePopPose(.5).scale,1);
});
function jpeg(){const b=Buffer.alloc(256);b[0]=255;b[1]=216;b[254]=255;b[255]=217;return b;}
function req(parts,index,length){const r=Readable.from(parts);r.headers={'x-frame-index':String(index)};if(length!==undefined)r.headers['content-length']=String(length);return r;}
function res(){return {status:0,writeHead(s){this.status=s;},end(){this.headersSent=true;}};}
test('bounded transport handles split buffers and reports exact accepted bytes without relaxing proof',async()=>{
  const stream=new PassThrough(),parts=[];stream.on('data',b=>parts.push(b));
  const t=createFrameTransport(stream,2),b=jpeg();
  for(const [i,chunks] of [[0,[b]],[1,[b.subarray(0,100),b.subarray(100)]]]){
    const response=res();await t.frame(req(chunks,i,b.length),response);assert.equal(response.status,200);
  }
  assert.equal(await t.finish(req([Buffer.from('{}')],0,2),res()),true);
  assert.deepEqual(Buffer.concat(parts),Buffer.concat([b,b]));
  assert.deepEqual(t.stats(),{expectedCount:2,acceptedCount:2,finished:true,failed:false});
  assert.equal(t.metrics().bytes,512);assert.equal(t.metrics().maxFrameBytes,256);
  const bad=new PassThrough();bad.resume();
  const rejected=createFrameTransport(bad,1),response=res();
  await rejected.frame(req([b],0,300),response);
  assert.equal(response.status,422);assert.equal(rejected.stats().failed,true);
  bad.destroy();
});

test('resource sampler distinguishes system CPU and unavailable GPU counters',async()=>{
  const {cpuPercent,parseGpuSamples,startResourceSampler}=require('../core/production/resource-profiler');
  assert.equal(cpuPercent({total:100,idle:50},{total:200,idle:75}),75);
  assert.equal(cpuPercent({total:100,idle:50},{total:100,idle:50}),null);
  assert.deepEqual(parseGpuSamples('0, 22, 14, 1024, 4096\n1, 10, [N/A], 500, 8192'),[
    {index:0,gpuPercent:22,encoderPercent:14,usedMiB:1024,totalMiB:4096},
    {index:1,gpuPercent:10,encoderPercent:null,usedMiB:500,totalMiB:8192}]);
  assert.equal(await startResourceSampler({enabled:false}).stop(),null);
  const sampler=startResourceSampler({enabled:true,queryGpu:async()=>[{index:0,gpuPercent:22,encoderPercent:14,usedMiB:1024,totalMiB:4096}]});
  const report=await sampler.stop();
  assert.ok(report.samples>=1&&report.gpuSamples>=1);
  assert.equal(report.gpus[0].maxUsedMiB,1024);
  assert.deepEqual(await sampler.stop(),report);
});

test('shared page preparation rejects HTTP or browser failures and closes failed pages',async()=>{
  const {prepareRenderPage}=require('../core/production/render-manager');
  function fake(ok=true){
    const handlers={};let closed=0;
    const page={on(k,fn){handlers[k]=fn;},setViewport:async()=>{},setCacheEnabled:async()=>{},
      goto:async url=>{assert.ok(url.endsWith('/render.html'));return {ok:()=>ok};},
      evaluate:async()=>{},close:async()=>{closed++;}};
    return {browser:{newPage:async()=>page},handlers,get closed(){return closed;}};
  }
  const f=fake(),boot=await prepareRenderPage(f.browser,{port:8080});
  boot.assertHealthy();f.handlers.pageerror(new Error('actual browser error'));
  assert.throws(()=>boot.assertHealthy(),/actual browser error/);
  const bad=fake(false);await assert.rejects(prepareRenderPage(bad.browser,{port:8080}),/failed to load/);
  assert.equal(bad.closed,1);
});
