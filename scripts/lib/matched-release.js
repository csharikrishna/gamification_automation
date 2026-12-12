'use strict';
// Direct PR #9 comparison proof for the existing release packager. All original
// benchmark media is checked before staging; the portable archive retains every
// run's evidence/log plus the selected before/after footage and comparisons.
const fs=require('node:fs'),path=require('node:path');
const {sha256,portableName}=require('./marble-release-evidence');
const {FIXTURES,validateEvidence,assertComparable,median}=require('../benchmark-marble-render');
const {compare}=require('../compare-marble-lab');
const BASELINE='0e07a54f11c23c3a52d327a9c7800ae840c63bfa';
const need=(ok,message)=>{if(!ok)throw Error('Matched release evidence: '+message);};
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
function checkedFile(root,relative,digest){
  need(typeof relative==='string','missing relative artifact path');
  const parts=relative.split('/');
  need(parts.every(portableName),'unsafe artifact path');
  let file=root;
  for(let i=0;i<parts.length;i++){
    file=path.join(file,parts[i]);const st=fs.lstatSync(file);
    need(i===parts.length-1?st.isFile()&&st.size>0:st.isDirectory(),'invalid artifact type '+relative);
  }
  if(digest!==undefined)need(hash(digest)&&sha256(file)===digest,'hash mismatch '+relative);
  return file;
}
function inspectReport(report,entries,source,readRun){
  const s=report?.settings;
  need(report?.schemaVersion===1&&report.status==='MATCHED_TIMINGS_PENDING_VISUAL_REVIEW'&&
    report.comparisonScope==='SOURCE_AND_CAPTURE'&&report.beforeRevision===BASELINE&&
    /^[a-f0-9]{40}$/.test(report.beforeTree||'')&&report.afterRevision===source.commit&&report.afterTree===source.tree&&
    report.environment&&typeof report.environment==='object'&&typeof report.environment.node==='string'&&typeof report.environment.ffmpeg==='string',
    'missing matched PR #9 source or environment proof');
  need(s?.profile==='QUICK'&&s.fps===60&&s.resolution==='1080x1920'&&s.quality===.84&&
    s.presentation==='cinematic'&&s.musicPolicy==='subtle'&&s.musicStyle==='auto'&&s.baselineCapture==='jpeg'&&s.baselineCanvasBackend==='auto'&&
    ['jpeg','rgba'].includes(s.capture)&&['auto','software'].includes(s.canvasBackend),'invalid matched capture settings');
  need(Array.isArray(report.workloads)&&report.workloads.length===FIXTURES.length,'three flagship workloads required');
  const matches=[];
  for(const fixture of FIXTURES){
    const candidates=report.workloads.filter(w=>w.mode===fixture.mode&&w.seed===fixture.seed&&w.hook===fixture.hook);
    const entry=entries.find(e=>e.mode===fixture.mode&&e.experience==='arena'&&e.seed===fixture.seed);
    need(candidates.length===1&&entry,'missing matched flagship '+fixture.mode);
    const w=candidates[0],runs=w.runs;
    need(Array.isArray(runs)&&runs.length>=6&&runs.length<=10&&runs.length%2===0,'require 3–5 alternating pairs');
    let reference=null,selected=null;const before=[],after=[];
    for(let i=0;i<runs.length;i++){
      const r=runs[i],pair=Math.floor(i/2),variant=(pair%2===0)===(i%2===0)?'before':'after';
      need(r.variant===variant&&Number.isFinite(r.wallMs)&&r.wallMs>0&&hash(r.sha256),'invalid run order/timing');
      const e=readRun(r,fixture,pair+1);
      validateEvidence(e,fixture,variant==='before'?{commit:report.beforeRevision,tree:report.beforeTree}:{commit:source.commit,tree:source.tree});
      need(r.sha256===e.validation.sha256&&r.frames===e.frameCount&&r.encoder===e.performance.encoder&&
        r.totalMs===e.performance.totalMs&&r.renderMs===e.performance.renderMs&&JSON.stringify(r.performance)===JSON.stringify(e.performance),'run/evidence mismatch');
      const c=e.performance.captureSettings;
      if(variant==='after')need(c?.capture===s.capture&&c.canvasBackend===s.canvasBackend&&c.jpegQuality===(s.capture==='jpeg'?.84:null),'candidate capture mismatch');
      else if(c)need(c.capture==='jpeg'&&c.canvasBackend==='auto'&&c.jpegQuality===.84,'baseline capture mismatch');
      if(reference)assertComparable(reference,e);else reference=e;
      (variant==='before'?before:after).push(r.wallMs);
      if(variant==='after'&&r.sha256===entry.sha256&&!selected)selected={after:r,before:runs[i%2===0?i+1:i-1]};
    }
    need(JSON.stringify(w.beforeMs)===JSON.stringify(before)&&JSON.stringify(w.afterMs)===JSON.stringify(after)&&
      w.medianBeforeMs===median(before)&&w.medianAfterMs===median(after)&&
      w.observedSpeedup===median(before)/median(after),'timing summary does not match runs');
    need(selected,'final flagship must reuse an actual matched candidate render');
    matches.push({fixture,entry,...selected});
  }
  return matches;
}
function stageMatchedRelease(directory,staged,entries,source){
  const report=JSON.parse(fs.readFileSync(checkedFile(directory,'matched-benchmark.json'),'utf8'));
  const originals=new Map();
  const matches=inspectReport(report,entries,source,(r,f,pair)=>{
    const prefix=f.mode+'/'+pair+'-'+r.variant+'/';
    const files={};
    for(const [kind,digest] of [['video','sha256'],['evidence','evidenceSha256'],['log','logSha256']]){
      need(typeof r[kind]==='string'&&r[kind].startsWith(prefix)&&portableName(r[kind].slice(prefix.length)),'run path differs from benchmark pair');
      files[kind]=checkedFile(directory,r[kind],r[digest]);
    }
    const e=JSON.parse(fs.readFileSync(files.evidence,'utf8'));
    need(path.basename(files.video)===e.validation?.filePath&&/\nExit 0\s*$/.test(fs.readFileSync(files.log,'utf8')),'invalid run video identity or exit log');
    originals.set(r,files);return e;
  });
  // Flatten only sidecars and logs, not every repeated MP4. The original run
  // directory retains all measured videos, independently checked above.
  for(const w of report.workloads)for(let i=0;i<w.runs.length;i++){
    const r=w.runs[i],files=originals.get(r),prefix='matched-'+w.mode+'-'+(i+1);
    for(const [kind,ext] of [['evidence','.json'],['log','.log']]){
      const name=prefix+ext;
      fs.copyFileSync(files[kind],path.join(staged,'benchmarks',name),fs.constants.COPYFILE_EXCL);
      r[kind]=name;
    }
    r.originalVideo=r.video;delete r.video;
  }
  report.comparisons=matches.map(({fixture,entry,before,after})=>{
    const beforeVideo=fixture.mode+'-pr9.mp4',comparisonFile=fixture.mode+'-pr9-comparison.mp4';
    const b=path.join(staged,'before_after',beforeVideo);
    fs.copyFileSync(originals.get(before).video,b,fs.constants.COPYFILE_EXCL);
    const output=compare(b,path.join(staged,entry.video),path.join(staged,'before_after',comparisonFile));
    return {mode:fixture.mode,seed:fixture.seed,beforeEvidence:before.evidence,afterEvidence:after.evidence,
      beforeVideo,beforeSha256:before.sha256,afterSha256:entry.sha256,comparisonFile,comparisonSha256:sha256(output)};
  });
  fs.writeFileSync(path.join(staged,'benchmarks','matched-release.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
}
function validateMatchedRelease(root,entries,source){
  const report=JSON.parse(fs.readFileSync(checkedFile(root,'benchmarks/matched-release.json'),'utf8'));
  const matches=inspectReport(report,entries,source,r=>{
    need(portableName(r.evidence)&&portableName(r.log)&&typeof r.originalVideo==='string','invalid retained run paths');
    const e=JSON.parse(fs.readFileSync(checkedFile(root,'benchmarks/'+r.evidence,r.evidenceSha256),'utf8'));
    need(r.originalVideo.split('/').every(portableName)&&path.posix.basename(r.originalVideo)===e.validation?.filePath&&
      /\nExit 0\s*$/.test(fs.readFileSync(checkedFile(root,'benchmarks/'+r.log,r.logSha256),'utf8')),'invalid retained run identity or exit log');
    return e;
  });
  need(Array.isArray(report.comparisons)&&report.comparisons.length===matches.length,'missing direct comparison media');
  for(const {fixture,entry,before,after} of matches){
    const c=report.comparisons.filter(c=>c.mode===fixture.mode&&c.seed===fixture.seed);
    need(c.length===1,'duplicate/missing direct comparison');
    const p=c[0];
    need(p.beforeEvidence===before.evidence&&p.afterEvidence===after.evidence&&p.beforeSha256===before.sha256&&p.afterSha256===entry.sha256&&
      p.beforeVideo===fixture.mode+'-pr9.mp4'&&p.comparisonFile===fixture.mode+'-pr9-comparison.mp4','comparison pair identity mismatch');
    checkedFile(root,'before_after/'+p.beforeVideo,p.beforeSha256);
    checkedFile(root,'before_after/'+p.comparisonFile,p.comparisonSha256);
    checkedFile(root,entry.video,entry.sha256);
  }
  return matches.length;
}
module.exports={BASELINE,inspectReport,stageMatchedRelease,validateMatchedRelease};
