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

test('native combined validation decodes video/audio and rejects actual black footage',async t=>{
  const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'combined-media-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const create=(file,source)=>{
    const run=spawnSync('ffmpeg',['-nostdin','-v','error','-y','-f','lavfi','-i',source,'-f','lavfi','-i','sine=frequency=440:sample_rate=48000',
      '-t','1','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',file],{encoding:'utf8',timeout:30000});
    assert.equal(run.status,0,run.stderr);
  };
  const valid=path.join(dir,'valid.mp4');create(valid,'testsrc2=size=320x240:rate=30');
  const opts={minSizeBytes:1,resolution:'320x240',fps:30,videoCodec:'h264',requireAudio:true,audioCodec:'aac',
    requireLoudness:true,requireTruePeak:true,rejectBlackFrames:true,scanLowMotion:true,minFrames:30,targetDuration:1};
  const proof=await MediaValidator.validateVideoFile(valid,opts);
  assert.equal(proof.validationPass,'combined_av');assert.equal(proof.exactFrameCount,30);
  assert.equal(proof.bitstreamVerified,true);assert.equal(proof.blackFrameScan.intervals.length,0);
  const black=path.join(dir,'black.mp4');create(black,'color=c=black:s=320x240:r=30');
  await assert.rejects(MediaValidator.validateVideoFile(black,opts),/black frames/i);
  const truncated=path.join(dir,'broken.mp4');const bytes=fs.readFileSync(valid);fs.writeFileSync(truncated,bytes.subarray(0,Math.floor(bytes.length/2)));
  await assert.rejects(MediaValidator.validateVideoFile(truncated,opts));
});

test('qualified QUICK release seeds reproduce the audited truthful outcomes',async t=>{
  const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
  const {runMarbleLabRender,parseArgs:renderArgs}=require('../scripts/render-marble-lab');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'release-planning-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  assert.equal(renderArgs([]).profile,'QUICK');
  for(const [mode,seed,experience,hook,winner,winningScore,losingScore] of [
    ['multiplication_vs_speed',1027,'arena','unexpected_mechanics','left',197,139],
    ['last_marble_standing',3006,'arena','direct_prediction','right',1,0],
    ['comeback_machine',5024,'arena','unexpected_mechanics','left',98,97],
    ['giant_vs_swarm',2003,'arena','simple_competition','left',623.8,605.7],
    ['gravity_vs_chaos',4021,'arena','simple_competition','left',37,33],
    ['multiplication_vs_speed',1031,'factory_run','simple_competition','right',57,55],
    ['impossible_gate',7011,'arena','simple_competition','left',7,3],
    // Post-contact/spawn correctness: seed 6002 changes from left 4–2 to right 6–0.
    ['split_vs_shield',6002,'arena','simple_competition','right',6,0]
  ]){
    const p=await runMarbleLabRender({mode,seed,experience,profile:'QUICK',out:dir,dryRun:true,strictQuality:true});
    assert.equal(p.qualityReport.passed,true);
    assert.equal(p.conceptSpec.openingHook.style,hook);
    assert.equal(p.result.winnerId,winner);
    assert.deepEqual([p.result.winningScore,p.result.losingScore],[winningScore,losingScore]);
    assert.equal(p.events.filter(e=>e.type==='finish').length,1);
    assert.deepEqual(p.competitionTrace.at(-1).teams.map(t=>t.score).sort((a,b)=>b-a),[winningScore,losingScore]);
    if(mode==='split_vs_shield'){
      const replay=await runMarbleLabRender({mode,seed,experience,profile:'QUICK',out:dir,dryRun:true,strictQuality:true});
      assert.deepEqual(replay.result,p.result);
      assert.deepEqual(replay.events,p.events);
      assert.deepEqual(replay.competitionTrace,p.competitionTrace);
    }
  }
});
test('direct release proof requires matched native evidence, alternating pairs and final candidate hash',()=>{
  const {inspectReport,BASELINE}=require('../scripts/lib/matched-release');
  const {FIXTURES,median}=require('../scripts/benchmark-marble-render');
  const {createHash}=require('node:crypto');
  const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
  const source={commit:'a'.repeat(40),tree:'b'.repeat(40)},beforeTree='c'.repeat(40),entries=[],byRun=new Map();
  const report={schemaVersion:1,status:'MATCHED_TIMINGS_PENDING_VISUAL_REVIEW',comparisonScope:'SOURCE_AND_CAPTURE',beforeRevision:BASELINE,beforeTree,
    afterRevision:source.commit,afterTree:source.tree,environment:{node:'synthetic',ffmpeg:'synthetic'},settings:{profile:'QUICK',fps:60,
      resolution:'1080x1920',quality:.84,presentation:'cinematic',musicPolicy:'subtle',musicStyle:'auto',baselineCapture:'jpeg',baselineCanvasBackend:'auto',
      capture:'jpeg',canvasBackend:'auto'},workloads:[]};
  for(const fixture of FIXTURES){
    const w={...fixture,runs:[]};
    for(let i=0;i<6;i++){
      const variant=['before','after','after','before','before','after'][i],isAfter=variant==='after',events=[{type:'finish'}],trace=[{time:0},{time:1}];
      const performance={totalMs:100+i,renderMs:90+i,encoder:'h264_nvenc',...(isAfter?{captureSettings:{capture:'jpeg',canvasBackend:'auto',jpegQuality:.84}}:{})};
      const e={source:{commit:isAfter?source.commit:BASELINE,tree:isAfter?source.tree:beforeTree,dirty:false},mode:fixture.mode,seed:fixture.seed,
        experience:'arena',conceptSpec:{openingHook:{style:fixture.hook}},qualityReport:{profile:'QUICK',passed:true,issues:[]},presentation:'cinematic',musicPolicy:'subtle',
        fps:60,frameCount:600,result:{isFinished:true,winnerId:'left',isDraw:false},timeline:{finishVideoTime:9},events,competitionTrace:trace,
        eventHash:hash(events),browserEventHash:hash(events),traceHash:hash(trace),browserTraceHash:hash(trace),
        frameTransport:{finished:true,failed:false,acceptedCount:600},performance,
        validation:{width:1080,height:1920,exactFrameCount:600,fps:60,valid:true,bitstreamVerified:true,hasAudio:true,videoCodec:'h264',audioCodec:'aac',
          loudnessLufs:-13.5,truePeakDbtp:-3,blackFrameScan:{verified:true,intervals:[]},lowMotionScan:{verified:true,intervals:[]},
          filePath:'fixture.mp4',sha256:hash([fixture.mode,i])}};
      const r={variant,wallMs:200+i,totalMs:performance.totalMs,renderMs:performance.renderMs,frames:600,encoder:performance.encoder,performance,sha256:e.validation.sha256};
      byRun.set(r,e);w.runs.push(r);
    }
    w.beforeMs=w.runs.filter(r=>r.variant==='before').map(r=>r.wallMs);
    w.afterMs=w.runs.filter(r=>r.variant==='after').map(r=>r.wallMs);
    w.medianBeforeMs=median(w.beforeMs);w.medianAfterMs=median(w.afterMs);w.observedSpeedup=w.medianBeforeMs/w.medianAfterMs;
    report.workloads.push(w);
    entries.push({mode:fixture.mode,seed:fixture.seed,experience:'arena',sha256:w.runs[1].sha256});
  }
  const verify=()=>inspectReport(report,entries,source,r=>byRun.get(r));
  assert.equal(verify().length,3);
  const run=report.workloads[0].runs[1],e=byRun.get(run);
  e.qualityReport.profile='STANDARD';assert.throws(verify,/mismatched/);e.qualityReport.profile='QUICK';
  const saved=entries[0].sha256;entries[0].sha256='f'.repeat(64);assert.throws(verify,/reuse/);entries[0].sha256=saved;
  report.workloads[0].medianBeforeMs++;assert.throws(verify,/timing summary/);report.workloads[0].medianBeforeMs--;
  run.variant='before';assert.throws(verify,/run order/);run.variant='after';
  assert.equal(verify().length,3);
});
