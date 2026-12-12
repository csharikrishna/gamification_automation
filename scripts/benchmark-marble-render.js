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
const git=(root,...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
function identity(root){
  if(git(root,'status','--porcelain','--untracked-files=normal'))throw Error('Benchmark checkout must be clean: '+root);
  return {commit:git(root,'rev-parse','HEAD'),tree:git(root,'rev-parse','HEAD^{tree}'),dirty:false};
}
function parseArgs(args){
  const opts={base:null,out:null,runs:3,capture:'jpeg',canvasBackend:'auto',mode:null};
  for(let i=0;i<args.length;i++){
    const a=args[i],v=args[++i];
    if(!v||v.startsWith('--'))throw Error('Missing benchmark value: '+a);
    if(a==='--base')opts.base=path.resolve(v);
    else if(a==='--out')opts.out=path.resolve(v);
    else if(a==='--runs')opts.runs=Number(v);
    else if(a==='--capture')opts.capture=v;
    else if(a==='--canvas-backend')opts.canvasBackend=v;
    else if(a==='--mode')opts.mode=v;
    else throw Error('Unknown benchmark option: '+a);
  }
  if(!opts.base||!opts.out||!Number.isInteger(opts.runs)||opts.runs<1||opts.runs>5||
    !['jpeg','rgba'].includes(opts.capture)||!['auto','software'].includes(opts.canvasBackend)||
    (opts.mode&&!FIXTURES.some(f=>f.mode===opts.mode)))throw Error('Invalid benchmark options');
  return opts;
}
function validateEvidence(e,fixture,source){
  const v=e.validation,quality=e.qualityReport;
  if(!e.source||e.source.commit!==source.commit||e.source.tree!==source.tree||e.source.dirty!==false||
    e.mode!==fixture.mode||e.seed!==fixture.seed||e.experience!=='arena'||quality?.profile!=='QUICK'||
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
function median(values){const a=[...values].sort((a,b)=>a-b);return (a[(a.length-1)>>1]+a[a.length>>1])/2;}
function runOne(root,source,fixture,folder,variant,options){
  fs.mkdirSync(folder,{recursive:true});
  const args=['scripts/render-marble-lab.js','--mode',fixture.mode,'--seed',String(fixture.seed),'--profile','QUICK','--experience','arena',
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
  const capture=e.performance.captureSettings;
  if(variant==='after'&&(!capture||capture.capture!==options.capture||capture.canvasBackend!==options.canvasBackend||capture.jpegQuality!==(options.capture==='jpeg'?.84:null)))throw Error('Capture settings mismatch');
  if(variant==='before'&&capture&&(capture.capture!=='jpeg'||capture.canvasBackend!=='auto'||capture.jpegQuality!==.84))throw Error('Baseline capture settings mismatch');
  return {e,record:{variant,wallMs,totalMs:e.performance.totalMs,renderMs:e.performance.renderMs,frames:e.frameCount,encoder:e.performance.encoder,
    performance:e.performance,video:path.relative(options.out,video).replaceAll(path.sep,'/'),sha256:e.validation.sha256,
    evidence:path.relative(options.out,evidencePath).replaceAll(path.sep,'/'),evidenceSha256:sha256(evidencePath),log:path.relative(options.out,log).replaceAll(path.sep,'/'),logSha256:sha256(log)}};
}
function benchmark(options){
  const current=path.resolve(__dirname,'..'),base=identity(options.base),after=identity(current);
  const captureOnly=base.tree===after.tree;
  if(captureOnly&&options.capture==='jpeg'&&options.canvasBackend==='auto')throw Error('Identical source and capture settings; no comparison to perform');
  if(fs.existsSync(options.out))throw Error('Benchmark output must be new');
  fs.mkdirSync(options.out,{recursive:true});
  const report={schemaVersion:1,beforeRevision:base.commit,afterRevision:after.commit,beforeTree:base.tree,afterTree:after.tree,
    comparisonScope:captureOnly?'CAPTURE_ONLY':'SOURCE_AND_CAPTURE',
    environment:{platform:process.platform,release:os.release(),node:process.version,cpu:os.cpus()[0]?.model,logicalCpus:os.cpus().length,
      totalRam:os.totalmem(),ffmpeg:execFileSync('ffmpeg',['-version'],{encoding:'utf8'}).split('\n')[0]},
    settings:{profile:'QUICK',fps:60,resolution:'1080x1920',quality:.84,presentation:'cinematic',musicPolicy:'subtle',musicStyle:'auto',
      processPolicy:'cold per render; alternate AB/BA; optional resource sampling disabled',baselineCapture:'jpeg',baselineCanvasBackend:'auto',capture:options.capture,canvasBackend:options.canvasBackend},
    status:'INCOMPLETE',workloads:[]};
  const file=path.join(options.out,'matched-benchmark.json');
  const save=()=>fs.writeFileSync(file,JSON.stringify(report,null,2)+'\n');
  save();
  try{
    for(const fixture of FIXTURES.filter(f=>!options.mode||f.mode===options.mode)){
      let reference=null;
      const workload={...fixture,runs:[]};report.workloads.push(workload);
      for(let i=0;i<options.runs;i++){
        for(const variant of (i%2?['after','before']:['before','after'])){
          const folder=path.join(options.out,fixture.mode,String(i+1)+'-'+variant);
          const result=runOne(variant==='before'?options.base:current,variant==='before'?base:after,fixture,folder,variant,options);
          if(reference)assertComparable(reference,result.e);else reference=result.e;
          workload.runs.push(result.record);save();
        }
      }
      const before=workload.runs.filter(r=>r.variant==='before').map(r=>r.wallMs);
      const afterMs=workload.runs.filter(r=>r.variant==='after').map(r=>r.wallMs);
      workload.beforeMs=before;workload.afterMs=afterMs;workload.medianBeforeMs=median(before);workload.medianAfterMs=median(afterMs);
      workload.observedSpeedup=workload.medianBeforeMs/workload.medianAfterMs;save();
    }
    if(JSON.stringify(identity(options.base))!==JSON.stringify(base)||JSON.stringify(identity(current))!==JSON.stringify(after))throw Error('Source changed during benchmark');
    report.status=options.runs>=3?'MATCHED_TIMINGS_PENDING_VISUAL_REVIEW':'SMOKE_TIMINGS_ONLY';save();return report;
  }catch(error){report.error=String(error.message);save();throw error;}
}
if(require.main===module){try{benchmark(parseArgs(process.argv.slice(2)));}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={parseArgs,assertComparable,validateEvidence,median,benchmark,FIXTURES};
