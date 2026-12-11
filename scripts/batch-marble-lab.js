'use strict';
// Local, bounded, resumable Marble Lab production. AI only chooses allowed creative directions.
// Physics, captions, results, qualification and media validation use the canonical renderer.
const fs=require('node:fs');
const path=require('node:path');
const {loadEnv}=require('../core/utilities/env');
const {GeminiClient}=require('../core/ai-director/gemini-client');
const {sourceIdentity,hashJSON}=require('../games/marble-lab/production/render-evidence');
const {qualifyCandidates}=require('../games/marble-lab/production/candidate-selector');
const {sha256,portableName}=require('./lib/marble-release-evidence');

const EXPERIENCES=Object.freeze(['multiplication_vs_speed','last_marble_standing','comeback_machine',
  'giant_vs_swarm','gravity_vs_chaos','impossible_gate','split_vs_shield','factory_run','one_life_challenge']);
const HOOKS=['simple_competition','unexpected_mechanics','direct_prediction'];
function parseArgs(argv){
  const o={count:3,seed:10000,candidates:6,out:path.resolve('output/marble-lab-batch'),ai:false,planOnly:false};
  for(let i=0;i<argv.length;i++){
    const a=argv[i];
    if(a==='--ai')o.ai=true;
    else if(a==='--plan-only')o.planOnly=true;
    else if(['--count','--seed','--candidates','--out'].includes(a)&&argv[i+1]&&!argv[i+1].startsWith('--')){
      const v=argv[++i];o[a.slice(2)]=a==='--out'?path.resolve(v):Number(v);
    }else throw new Error('Unknown or incomplete batch option '+a);
  }
  if(!Number.isInteger(o.count)||o.count<1||o.count>60||!Number.isInteger(o.candidates)||o.candidates<1||o.candidates>20||
    !Number.isInteger(o.seed)||o.seed<0||o.seed+o.count*o.candidates-1>0xffffffff)throw new Error('Invalid batch bounds (count 1–60, candidates 1–20, uint32 seeds)');
  return o;
}
function directions(count){
  return Array.from({length:count},(_,i)=>({experience:EXPERIENCES[i%EXPERIENCES.length],
    hook:HOOKS[Math.floor(i/EXPERIENCES.length)%HOOKS.length]}));
}
function applyDirection(rows,value){
  if(!Array.isArray(value?.order)||value.order.length!==rows.length)return null;
  const seen=new Set(),out=[];
  for(const item of value.order){
    if(!Number.isInteger(item?.index)||item.index<0||item.index>=rows.length||seen.has(item.index)||!HOOKS.includes(item.hook))return null;
    seen.add(item.index);out.push({...rows[item.index],hook:item.hook});
  }
  return out;
}
async function planDirections(o,client){
  const base=directions(o.count);
  if(!o.ai||!client?.available)return {rows:base,source:'procedural',usage:null};
  try{
    const result=await client.generateJsonWithRetry(
      'Choose a varied, understandable order for these existing marble competition formats. Return each index exactly once. Choose a hook style from '+HOOKS.join(', ')+
      '. Do not choose winners, scores, physics or text. Formats: '+JSON.stringify(base.map((r,index)=>({index,...r}))),
      {temperature:.5,maxOutputTokens:4096,schema:{type:'OBJECT',properties:{order:{type:'ARRAY',items:{type:'OBJECT',
        properties:{index:{type:'INTEGER'},hook:{type:'STRING',enum:HOOKS}},required:['index','hook']}}},required:['order']}},2);
    const rows=applyDirection(base,result);
    if(rows)return {rows,source:'gemini',model:client.model,usage:client.usage};
  }catch(error){console.warn('Gemini direction unavailable; using deterministic order.');}
  return {rows:base,source:'procedural',usage:client.usage};
}
function save(file,value){
  const tmp=file+'.'+process.pid+'.tmp';
  try{fs.writeFileSync(tmp,JSON.stringify(value,null,2)+'\n',{flag:'wx'});fs.renameSync(tmp,file);}
  finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
}
function verifyCompleted(root,job,source){
  if(!portableName(job.video)||!portableName(job.evidence)||!Number.isInteger(job.seed)||job.seed<job.firstSeed||job.seed>=job.firstSeed+job.candidates)
    throw new Error('Invalid completed batch entry');
  const folder=path.join(root,job.directory);
  const evidencePath=path.join(folder,job.evidence),videoPath=path.join(folder,job.video);
  if(!fs.lstatSync(evidencePath).isFile()||!fs.lstatSync(videoPath).isFile())throw new Error('Invalid batch artifact type');
  const evidence=JSON.parse(fs.readFileSync(evidencePath,'utf8'));
  const mode=job.experience==='factory_run'?'multiplication_vs_speed':job.experience;
  if(evidence.source?.commit!==source.commit||evidence.source?.tree!==source.tree||evidence.source?.dirty!==false||
      evidence.seed!==job.seed||evidence.mode!==mode||(evidence.experience||'arena')!==(job.experience==='factory_run'?'factory_run':'arena')||
      evidence.conceptSpec?.openingHook?.style!==job.hook||evidence.conceptSpec?.seed!==job.seed||
      !Array.isArray(evidence.events)||hashJSON(evidence.events)!==evidence.eventHash||evidence.eventHash!==evidence.browserEventHash||
      !Array.isArray(evidence.competitionTrace)||hashJSON(evidence.competitionTrace)!==evidence.traceHash||evidence.traceHash!==evidence.browserTraceHash||
      !evidence.result?.isFinished||!evidence.result.winnerId||evidence.result.isDraw||
      evidence.qualityReport?.passed!==true||evidence.qualityReport?.issues?.length!==0||evidence.validation?.valid!==true||evidence.validation?.bitstreamVerified!==true||
      evidence.validation?.width!==1080||evidence.validation?.height!==1920||evidence.fps!==60||
      evidence.validation?.exactFrameCount!==evidence.frameCount||evidence.frameTransport?.finished!==true||evidence.frameTransport?.failed||
      evidence.frameTransport?.acceptedCount!==evidence.frameCount||evidence.validation?.blackFrameScan?.verified!==true||
      evidence.validation.blackFrameScan.intervals.length||!evidence.validation?.hasAudio||
      !Number.isFinite(evidence.validation.truePeakDbtp)||evidence.validation.truePeakDbtp>-1||
      evidence.validation.sha256!==job.sha256||sha256(videoPath)!==job.sha256)
    throw new Error('Completed video evidence mismatch: '+job.directory);
}
async function runBatch(o,deps={}){
  const source=(deps.sourceIdentity||sourceIdentity)(path.resolve(__dirname,'..'));
  if(source.dirty)throw new Error('Batch requires a clean source revision');
  fs.mkdirSync(o.out,{recursive:true});
  const lock=path.join(o.out,'.batch.lock');
  const fd=fs.openSync(lock,'wx');fs.writeSync(fd,String(process.pid));
  const file=path.join(o.out,'batch.json');
  let browser=null,rendered=0;
  try{
    const {runMarbleLabRender,parseArgs:renderArgs}=deps.renderer||require('./render-marble-lab');
    const browserApi=deps.browserApi||require('../core/production/render-manager');
    const qualify=deps.qualify||qualifyCandidates;
    const settings={count:o.count,seed:o.seed,candidates:o.candidates,ai:o.ai};
    let state;
    if(fs.existsSync(file)){
      state=JSON.parse(fs.readFileSync(file,'utf8'));
      if(state.schemaVersion!==1||JSON.stringify(state.settings)!==JSON.stringify(settings)||
        JSON.stringify(state.source)!==JSON.stringify(source)||!Array.isArray(state.jobs)||state.jobs.length!==o.count)
        throw new Error('Batch settings or source differ; use a new output directory');
    }else{
      const direction=await planDirections(o,deps.client||(o.ai?new GeminiClient():null));
      state={schemaVersion:1,settings,source,direction:direction.source,model:direction.model||null,usage:direction.usage,
        jobs:direction.rows.map((r,i)=>({...r,index:i,firstSeed:o.seed+i*o.candidates,candidates:o.candidates,status:'pending'}))};
      save(file,state);
    }
    for(let i=0;i<state.jobs.length;i++){
      const job=state.jobs[i];
      if(job.index!==i||job.firstSeed!==o.seed+i*o.candidates||job.candidates!==o.candidates||
        !EXPERIENCES.includes(job.experience)||!HOOKS.includes(job.hook)||!['pending','qualified','rejected','completed','failed'].includes(job.status))
        throw new Error('Invalid batch job '+i);
      const prefix=String(i+1).padStart(3,'0');
      if(job.status==='completed'){
        if(typeof job.directory!=='string'||!new RegExp('^'+prefix+'-attempt-[1-9][0-9]*$').test(job.directory))throw new Error('Invalid job directory');
        verifyCompleted(o.out,job,source);continue;
      }
      const mode=job.experience==='factory_run'?'multiplication_vs_speed':job.experience;
      const experience=job.experience==='factory_run'?'factory_run':'arena';
      const base=renderArgs(['--mode',mode,'--experience',experience,'--profile','QUICK','--hook-style',job.hook]);
      if(job.status==='pending'){
        const out=path.join(o.out,prefix+'-qualification');
        fs.mkdirSync(out,{recursive:true});
        const report=await qualify({...base,out,seed:job.firstSeed,count:o.candidates},runMarbleLabRender);
        save(path.join(out,'qualification.json'),report);
        job.seed=report.recommendedSeed;
        job.status=job.seed===null?'rejected':'qualified';save(file,state);
      }
      if(o.planOnly||job.status==='rejected')continue;
      if(!Number.isInteger(job.seed)||job.seed<job.firstSeed||job.seed>=job.firstSeed+o.candidates)throw new Error('Invalid qualified seed');
      // Recover a complete orphaned render if the process stopped before the final manifest write.
      const attempts=fs.readdirSync(o.out).filter(name=>new RegExp('^'+prefix+'-attempt-[1-9][0-9]*$').test(name));
      let recovered=false;
      for(const directory of attempts){
        try{
          const folder=path.join(o.out,directory);
          const sidecars=fs.readdirSync(folder).filter(name=>name.endsWith('_evidence.json'));
          if(sidecars.length!==1)continue;
          const evidence=JSON.parse(fs.readFileSync(path.join(folder,sidecars[0]),'utf8'));
          const candidate={...job,directory,evidence:sidecars[0],video:evidence.validation.filePath,sha256:evidence.validation.sha256};
          verifyCompleted(o.out,candidate,source);
          recovered=true;Object.assign(job,candidate,{status:'completed'});delete job.error;
          break;
        }catch(error){/* retain the incomplete attempt for diagnosis; use a fresh directory */}
      }
      if(recovered){save(file,state);continue;}
      if(!browser||!browser.connected||rendered>=6){
        await browserApi.closeRenderBrowser(browser);browser=await browserApi.createRenderBrowser();rendered=0;
      }
      let attempt=1;
      while(fs.existsSync(path.join(o.out,prefix+'-attempt-'+attempt)))attempt++;
      job.directory=prefix+'-attempt-'+attempt;
      try{
        const result=await runMarbleLabRender({...base,seed:job.seed,out:path.join(o.out,job.directory),strictQuality:true,browser});
        job.video=path.basename(result.mp4Path);job.evidence=path.basename(result.evidencePath);job.sha256=result.validation.sha256;
        verifyCompleted(o.out,job,source);job.status='completed';delete job.error;rendered++;save(file,state);
      }catch(error){
        job.status='failed';job.error=String(error.message||error).slice(0,500);save(file,state);
        await browserApi.closeRenderBrowser(browser);browser=null;rendered=0;
      }
    }
    return state;
  }finally{
    try{if(browser)await (deps.browserApi||require('../core/production/render-manager')).closeRenderBrowser(browser);}
    finally{fs.closeSync(fd);fs.unlinkSync(lock);}
  }
}
async function main(){
  loadEnv();
  const o=parseArgs(process.argv.slice(2));const state=await runBatch(o);
  const counts={};for(const j of state.jobs)counts[j.status]=(counts[j.status]||0)+1;
  console.log(JSON.stringify({batch:path.join(o.out,'batch.json'),direction:state.direction,usage:state.usage,counts},null,2));
  if(state.jobs.some(j=>j.status==='failed'||j.status==='rejected'))process.exitCode=2;
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={parseArgs,directions,applyDirection,planDirections,runBatch};
