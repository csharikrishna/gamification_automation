'use strict';
// Reproducible cold-process A/B. A raw/backend experiment cannot be promoted by
// an unmatched duration, outcome, encoder, or one convenient timing sample.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync,execFileSync}=require('node:child_process');
const {sha256,portableName}=require('./lib/marble-release-evidence');
const {createHash}=require('node:crypto');
const hashJSON=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const {assessMotion}=require('../core/production/creative-motion-review');
const FIXTURES=Object.freeze([
  {mode:'multiplication_vs_speed',seed:1027,hook:'unexpected_mechanics'},
  {mode:'last_marble_standing',seed:3006,hook:'direct_prediction'},
  {mode:'comeback_machine',seed:5024,hook:'unexpected_mechanics'}
]);
const STORY_BASELINE='3f25d7c625b7627808a512c38e9592be2edf46ed';
const STORY_BASE_TREE='ca8617f24b123d1165f5beab2435a971c0fa4340';
const SEMANTIC_BASELINE='4400aa02a3303a01af3e407ef4d4026d02daf35a';
const SEMANTIC_BASE_TREE='8d4fc7745f561d2b24a585b9e2dfd7ba7c494549';
const MAINTAINED_BASELINE='eb8e3ceb5393625db897c1ab0ba09d8589be1a8f';
const MAINTAINED_BASE_TREE='333564f5ffb11c31371b620e4b5bf6868203a4be';
const MAINTAINED_LOCK_BLOB='4597b6f780bf6bc8b66be5fcd1bb6c1394206524';
const STORY_FIXTURES=Object.freeze([...FIXTURES,
  {mode:'giant_vs_swarm',seed:2003,hook:'simple_competition'},
  {mode:'gravity_vs_chaos',seed:4021,hook:'simple_competition'},
  {mode:'multiplication_vs_speed',experience:'factory_run',seed:1031,hook:'simple_competition'},
  {mode:'impossible_gate',seed:7011,hook:'simple_competition'},
  {mode:'split_vs_shield',seed:6002,hook:'simple_competition'}
]);
const fixtureKey=f=>f.experience==='factory_run'?f.mode+'_factory_run':f.mode;
const git=(root,...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
function identity(root){
  if(git(root,'status','--porcelain','--untracked-files=normal'))throw Error('Benchmark checkout must be clean: '+root);
  return {commit:git(root,'rev-parse','HEAD'),tree:git(root,'rev-parse','HEAD^{tree}'),dirty:false};
}
function parseArgs(args){
  const opts={base:null,out:null,runs:3,capture:'jpeg',canvasBackend:'auto',mode:null,comparison:'exact'};
  for(let i=0;i<args.length;i++){
    const a=args[i],v=args[++i];
    if(!v||v.startsWith('--'))throw Error('Missing benchmark value: '+a);
    if(a==='--base')opts.base=path.resolve(v);
    else if(a==='--out')opts.out=path.resolve(v);
    else if(a==='--runs')opts.runs=Number(v);
    else if(a==='--capture')opts.capture=v;
    else if(a==='--canvas-backend')opts.canvasBackend=v;
    else if(a==='--mode')opts.mode=v;
    else if(a==='--comparison')opts.comparison=v;
    else throw Error('Unknown benchmark option: '+a);
  }
  if(!opts.base||!opts.out||!Number.isInteger(opts.runs)||opts.runs<1||opts.runs>5||
    !['jpeg','rgba'].includes(opts.capture)||!['auto','software'].includes(opts.canvasBackend)||
    !['exact','story','semantic','semantic-maintained'].includes(opts.comparison)||
    (opts.comparison!=='exact'&&(opts.capture!=='jpeg'||opts.canvasBackend!=='auto'))||
    (opts.mode&&!(opts.comparison!=='exact'?STORY_FIXTURES:FIXTURES).some(f=>fixtureKey(f)===opts.mode)))throw Error('Invalid benchmark options');
  return opts;
}
function validateEvidence(e,fixture,source){
  const v=e.validation,quality=e.qualityReport;
  if(!e.source||e.source.commit!==source.commit||e.source.tree!==source.tree||e.source.dirty!==false||
    e.mode!==fixture.mode||e.seed!==fixture.seed||e.experience!==(fixture.experience||'arena')||quality?.profile!=='QUICK'||
    e.conceptSpec?.openingHook?.style!==fixture.hook||e.presentation!=='cinematic'||e.musicPolicy!=='subtle'||
    e.fps!==60||v?.width!==1080||v?.height!==1920||!Number.isInteger(e.frameCount)||e.frameCount<=0||
    v.exactFrameCount!==e.frameCount||v.valid!==true||v.bitstreamVerified!==true||!v.hasAudio||v.videoCodec!=='h264'||v.audioCodec!=='aac'||v.fps!==60||!Number.isFinite(v.loudnessLufs)||
    !Number.isFinite(v.truePeakDbtp)||v.truePeakDbtp>-1||!v.blackFrameScan?.verified||v.blackFrameScan.intervals.length||
    !quality.passed||quality.issues.length||!e.result?.isFinished||!e.result.winnerId||e.result.isDraw||
    !Array.isArray(e.events)||!Array.isArray(e.competitionTrace)||hashJSON(e.events)!==e.eventHash||hashJSON(e.competitionTrace)!==e.traceHash||
    !e.eventHash||e.eventHash!==e.browserEventHash||!e.traceHash||e.traceHash!==e.browserTraceHash||
    !e.frameTransport?.finished||e.frameTransport.failed||e.frameTransport.acceptedCount!==e.frameCount||
    !Number.isFinite(e.performance?.totalMs)||e.performance.totalMs<=0||!Number.isFinite(e.performance.renderMs)||e.performance.renderMs<=0||!['h264_nvenc','libx264'].includes(e.performance.encoder)||!portableName(v.filePath)||!v.filePath.endsWith('.mp4'))
    throw Error('Benchmark evidence not strict or mismatched: '+fixture.mode);
  if(assessMotion(e).status!=='PASS_MOTION_SCREEN')throw Error('Benchmark video held for creative motion review');
}
function assertComparable(a,b){
  for(const key of ['mode','seed','fps','frameCount','presentation','musicPolicy','theme','experience','eventHash','traceHash','result','conceptSpec','adapterConfig','normalizedConfig','timeline','audioDirection']){
    if(JSON.stringify(a[key])!==JSON.stringify(b[key]))throw Error('Unmatched benchmark field: '+key);
  }
  if(a.performance.encoder!==b.performance.encoder)throw Error('Unmatched encoder');
}
// Creative A/B deliberately changes timing, but not a single simulation input,
// outcome or trace. Every other timeline/audio field must remain equal.
function assertStoryComparable(before,after,semantic=false){
  const allowed=new Set(['segments','targetOutputSeconds','coverFrameSeconds','coverFrameVideoSeconds',
    'cameraMarkers','audioCues','captionOverlays','finishVideoTime','protectedWindows','coverPolicy','storyMix','loopTransition']);
  if(semantic)allowed.add('congestionZones');
  const strip=e=>({...e,frameCount:null,timeline:Object.fromEntries(Object.entries(e.timeline||{}).filter(([k])=>!allowed.has(k))),
    audioDirection:Object.fromEntries(Object.entries(e.audioDirection||{}).filter(([k])=>k!=='mix'))});
  assertComparable(strip(before),strip(after));
  for(const e of [before,after]){
    const t=e.timeline;
    if(!Number.isFinite(t?.finishVideoTime)||t.loopTransition?.enabled!==false||!Array.isArray(t.segments)||!t.segments.length||
      t.segments[0].simStart!==0||t.segments.at(-1).simEnd!==t.totalSimSeconds||
      t.segments.some((s,i)=>!Number.isFinite(s.playbackRate)||s.playbackRate<=0||s.simEnd<=s.simStart||(i&&s.simStart!==t.segments[i-1].simEnd)))
      throw Error('Invalid creative timeline');
    const duration=t.segments.reduce((sum,s)=>sum+(s.simEnd-s.simStart)/s.playbackRate,0);
    if(Math.abs(duration-t.targetOutputSeconds)>1e-5||e.frameCount!==Math.ceil(duration*e.fps))
      throw Error('Creative timeline/frame count mismatch');
  }
  const c=after.cover,m=after.audioDirection?.mix;
  if(after.timeline.coverPolicy!=='live_opening_no_spoiler'||!c||!portableName(c.file)||
    !/^[a-f0-9]{64}$/.test(c.sha256||'')||!Number.isInteger(c.frameIndex)||c.frameIndex<0||
    c.frameIndex>=after.frameCount||c.videoTime!==c.frameIndex/after.fps||c.videoTime>=after.timeline.finishVideoTime||
    m?.policy!=='story-priority'||!Number.isInteger(m.rawDirectiveCount)||!Number.isInteger(m.selectedDirectiveCount)||
    m.selectedDirectiveCount>m.rawDirectiveCount||m.payoffCount!==1)throw Error('Missing creative cover/audio proof');
  if(semantic){
    const {validateOpeningSelection}=require('./lib/opening-cover');
    validateOpeningSelection(c,{fps:after.fps,frameCount:after.frameCount,finishVideoTime:after.timeline.finishVideoTime});
    if(after.timeline.coverFrameVideoSeconds!==c.videoTime)throw Error('Timeline cover selection mismatch');
    const highlight=(after.timeline.protectedWindows||[]).find(w=>w.reason==='mechanical_highlight'&&w.sourceEventId!=null);
    if(highlight){
      const event=after.events?.find(e=>e.id===highlight.sourceEventId);
      const retained=m.protectedStoryBeats?.find(d=>d.sourceEventId===highlight.sourceEventId);
      const {TimelineExporter}=require('../core/production/timeline-exporter');
      if(!event||!retained||!Number.isFinite(retained.time)||
        Math.abs(retained.time-TimelineExporter.simTimeToVideoTime(after.timeline,event.time))>1e-5)
        throw Error('Missing synchronized turning-point audio evidence');
    }
  }
}
function median(values){const a=[...values].sort((a,b)=>a-b);return (a[(a.length-1)>>1]+a[a.length>>1])/2;}
function runOne(root,source,fixture,folder,variant,options){
  fs.mkdirSync(folder,{recursive:true});
  const args=['scripts/render-marble-lab.js','--mode',fixture.mode,'--seed',String(fixture.seed),'--profile','QUICK','--experience',fixture.experience||'arena',
    '--fps','60','--quality','0.84','--presentation','cinematic','--music','subtle','--music-style','auto','--strict-quality','--out',folder];
  if(variant==='after')args.push('--capture',options.capture,'--canvas-backend',options.canvasBackend);
  const log=path.join(folder,'native.log'),fd=fs.openSync(log,'wx');
  let r;const start=performance.now();
  try{fs.writeSync(fd,JSON.stringify(args)+'\n');r=spawnSync(process.execPath,args,{cwd:root,stdio:['ignore',fd,fd],env:{...process.env,RENDER_PROFILE_RESOURCES:'0'}});
    fs.writeSync(fd,'\nExit '+r.status+' '+(r.signal||'')+'\n');}
  finally{fs.closeSync(fd);}
  const wallMs=performance.now()-start;
  if(r.error||r.status!==0||r.signal)throw Error('Benchmark render failed: '+log);
  const files=fs.readdirSync(folder).filter(n=>n.endsWith('_evidence.json'));
  if(files.length!==1)throw Error('Expected one benchmark evidence file');
  const evidencePath=path.join(folder,files[0]),e=JSON.parse(fs.readFileSync(evidencePath,'utf8'));
  validateEvidence(e,fixture,source);
  const video=path.join(folder,path.basename(e.validation.filePath));
  if(sha256(video)!==e.validation.sha256)throw Error('Benchmark media checksum mismatch');
  if(e.cover&&(!portableName(e.cover.file)||sha256(path.join(folder,e.cover.file))!==e.cover.sha256))throw Error('Benchmark cover checksum mismatch');
  const capture=e.performance.captureSettings;
  if(variant==='after'&&(!capture||capture.capture!==options.capture||capture.canvasBackend!==options.canvasBackend||capture.jpegQuality!==(options.capture==='jpeg'?.84:null)))throw Error('Capture settings mismatch');
  if(variant==='before'&&capture&&(capture.capture!=='jpeg'||capture.canvasBackend!=='auto'||capture.jpegQuality!==.84))throw Error('Baseline capture settings mismatch');
  return {e,record:{variant,wallMs,totalMs:e.performance.totalMs,renderMs:e.performance.renderMs,frames:e.frameCount,encoder:e.performance.encoder,
    performance:e.performance,video:path.relative(options.out,video).replaceAll(path.sep,'/'),sha256:e.validation.sha256,
    evidence:path.relative(options.out,evidencePath).replaceAll(path.sep,'/'),evidenceSha256:sha256(evidencePath),log:path.relative(options.out,log).replaceAll(path.sep,'/'),logSha256:sha256(log)}};
}
function benchmark(options){
  const current=path.resolve(__dirname,'..'),base=identity(options.base),after=identity(current);
  const maintained=options.comparison==='semantic-maintained';
  const semantic=options.comparison==='semantic'||maintained,story=options.comparison==='story'||semantic;
  if(story&&(base.commit!==(maintained?MAINTAINED_BASELINE:semantic?SEMANTIC_BASELINE:STORY_BASELINE)||
    base.tree!==(maintained?MAINTAINED_BASE_TREE:semantic?SEMANTIC_BASE_TREE:STORY_BASE_TREE)))throw Error('Creative comparison requires qualified immediate baseline');
  if(maintained&&[options.base,current].some(root=>git(root,'rev-parse','HEAD:package-lock.json')!==MAINTAINED_LOCK_BLOB))
    throw Error('Maintained semantic comparison requires unchanged dependency lockfile');
  const captureOnly=base.tree===after.tree;
  if(captureOnly&&options.capture==='jpeg'&&options.canvasBackend==='auto')throw Error('Identical source and capture settings; no comparison to perform');
  if(fs.existsSync(options.out))throw Error('Benchmark output must be new');
  fs.mkdirSync(options.out,{recursive:true});
  const report={schemaVersion:1,beforeRevision:base.commit,afterRevision:after.commit,beforeTree:base.tree,afterTree:after.tree,
    comparisonScope:maintained?'SEMANTIC_MAINTAINED':semantic?'SEMANTIC_EDITORIAL':story?'STORY_EDITORIAL':captureOnly?'CAPTURE_ONLY':'SOURCE_AND_CAPTURE',
    ...(maintained?{dependencyLockBlob:MAINTAINED_LOCK_BLOB}:{}),
    environment:{platform:process.platform,release:os.release(),node:process.version,cpu:os.cpus()[0]?.model,logicalCpus:os.cpus().length,
      totalRam:os.totalmem(),ffmpeg:execFileSync('ffmpeg',['-version'],{encoding:'utf8'}).split('\n')[0]},
    settings:{profile:'QUICK',fps:60,resolution:'1080x1920',quality:.84,presentation:'cinematic',musicPolicy:'subtle',musicStyle:'auto',
      processPolicy:'cold per render; alternate AB/BA; optional resource sampling disabled',baselineCapture:'jpeg',baselineCanvasBackend:'auto',capture:options.capture,canvasBackend:options.canvasBackend},
    status:'INCOMPLETE',workloads:[]};
  const file=path.join(options.out,'matched-benchmark.json');
  const save=()=>fs.writeFileSync(file,JSON.stringify(report,null,2)+'\n');
  save();
  try{
    for(const fixture of (story?STORY_FIXTURES:FIXTURES).filter(f=>!options.mode||fixtureKey(f)===options.mode)){
      const references={};
      const pairs=story&&!FIXTURES.some(f=>fixtureKey(f)===fixtureKey(fixture))?1:options.runs;
      const workload={...fixture,runs:[]};report.workloads.push(workload);
      for(let i=0;i<pairs;i++){
        for(const variant of (i%2?['after','before']:['before','after'])){
          const folder=path.join(options.out,fixtureKey(fixture),String(i+1)+'-'+variant);
          const result=runOne(variant==='before'?options.base:current,variant==='before'?base:after,fixture,folder,variant,options);
          if(references[variant])assertComparable(references[variant],result.e);else references[variant]=result.e;
          if(references.before&&references.after)(story?assertStoryComparable:assertComparable)(references.before,references.after,semantic);
          workload.runs.push(result.record);save();
        }
      }
      const before=workload.runs.filter(r=>r.variant==='before').map(r=>r.wallMs);
      const afterMs=workload.runs.filter(r=>r.variant==='after').map(r=>r.wallMs);
      workload.beforeMs=before;workload.afterMs=afterMs;workload.medianBeforeMs=median(before);workload.medianAfterMs=median(afterMs);
      if(story){
        workload.observedWallTimeRatio=workload.medianBeforeMs/workload.medianAfterMs;
        workload.medianBeforeMsPerFrame=median(workload.runs.filter(r=>r.variant==='before').map(r=>r.wallMs/r.frames));
        workload.medianAfterMsPerFrame=median(workload.runs.filter(r=>r.variant==='after').map(r=>r.wallMs/r.frames));
      }else workload.observedSpeedup=workload.medianBeforeMs/workload.medianAfterMs;
      save();
    }
    if(JSON.stringify(identity(options.base))!==JSON.stringify(base)||JSON.stringify(identity(current))!==JSON.stringify(after))throw Error('Source changed during benchmark');
    report.status=options.runs>=3?'MATCHED_TIMINGS_PENDING_VISUAL_REVIEW':'SMOKE_TIMINGS_ONLY';save();return report;
  }catch(error){report.error=String(error.message);save();throw error;}
}
if(require.main===module){try{benchmark(parseArgs(process.argv.slice(2)));}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={parseArgs,assertComparable,assertStoryComparable,validateEvidence,median,benchmark,FIXTURES,STORY_FIXTURES,STORY_BASELINE,STORY_BASE_TREE,SEMANTIC_BASELINE,SEMANTIC_BASE_TREE,MAINTAINED_BASELINE,MAINTAINED_BASE_TREE,MAINTAINED_LOCK_BLOB,fixtureKey};
