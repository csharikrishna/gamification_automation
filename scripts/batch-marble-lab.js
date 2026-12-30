'use strict';
// Local, bounded, resumable Marble Lab production. AI only chooses allowed creative directions.
// Physics, captions, results, qualification and media validation use the canonical renderer.
const fs=require('node:fs');
const path=require('node:path');
const {loadEnv}=require('../core/utilities/env');
const {GeminiClient}=require('../core/ai-director/gemini-client');
const {CreativeMemory,marbleIdentity}=require('../core/ai-director/creative-memory');
const {budgetedClient,dailyBudget}=require('../core/ai-director/creative-director');
const {randomUUID,randomInt}=require('node:crypto');
const {publishingDirection,directionSchema,STYLES,TAGS}=require('../core/publishing/publishing-direction');
const {loadTrendSnapshot}=require('../core/publishing/trend-evidence');
const {buildMarblePostKit,postKitText,withVideoIdentity}=require('../core/publishing/post-kit');
const {VideoRegister}=require('../core/production/video-register');
const {acquireLock,releaseLock}=require('../core/production/process-lock');
const {contentFingerprint}=require('../core/production/video-identity');
const {genreFor}=require('../core/production/genre-taxonomy');
const {stampVideo,readStamp}=require('../core/production/video-stamp');
const {MediaValidator}=require('../core/production/media-validator');
const {exportPublishingEntries}=require('../core/publishing/batch-index');
const {loadPolicy}=require('../core/ai-director/content-policy');
const {sourceIdentity,hashJSON}=require('../games/marble-lab/production/render-evidence');
const {qualifyCandidates}=require('../games/marble-lab/production/candidate-selector');
const {assessMotion}=require('../core/production/creative-motion-review');
const {sha256,portableName}=require('./lib/marble-release-evidence');
const {validateOpeningSelection}=require('./lib/opening-cover');

const EXPERIENCES=Object.freeze(['multiplication_vs_speed','last_marble_standing','comeback_machine',
  'giant_vs_swarm','gravity_vs_chaos','impossible_gate','split_vs_shield','factory_run','one_life_challenge']);
const HOOKS=['simple_competition','unexpected_mechanics','direct_prediction'];
const GOALS=['underdog_win','close_finish','any'];
function parseArgs(argv){
  const o={count:3,seed:null,candidates:6,out:path.resolve('output/marble-lab-batch'),ai:false,planOnly:false,profile:'QUICK',musicStyle:'auto'};
  for(let i=0;i<argv.length;i++){
    const a=argv[i];
    if(a==='--ai')o.ai=true;
    else if(a==='--plan-only')o.planOnly=true;
    else if((a==='--profile'||a==='--music-style')&&argv[i+1]&&!argv[i+1].startsWith('--')){const v=argv[++i];if(a==='--profile')o.profile=v.toUpperCase();else o.musicStyle=v;}
    else if(['--count','--seed','--candidates','--out'].includes(a)&&argv[i+1]&&!argv[i+1].startsWith('--')){
      const v=argv[++i];o[a.slice(2)]=a==='--out'?path.resolve(v):Number(v);
    }else throw new Error('Unknown or incomplete batch option '+a);
  }
  if(!Number.isInteger(o.count)||o.count<1||o.count>90||!Number.isInteger(o.candidates)||o.candidates<1||o.candidates>20||
    (o.seed!==null&&(!Number.isInteger(o.seed)||o.seed<0||o.seed+o.count*o.candidates-1>0xffffffff)))throw new Error('Invalid batch bounds (count 1–90, candidates 1–20, uint32 seeds)');
  if(!['QUICK','STANDARD','EXTENDED','MIXED'].includes(o.profile)||!require('../core/audio/music-direction').STYLES.includes(o.musicStyle))throw Error('Unknown batch duration or music style');
  return o;
}
function directions(count,memory){
  const usage=new Map((memory?.categoryCounts('marble')||[]).map(x=>[x.category,x.n]));
  const modes=[...EXPERIENCES].sort((a,b)=>(usage.get(a)||0)-(usage.get(b)||0));
  return Array.from({length:count},(_,i)=>({experience:modes[i%modes.length],
    hook:HOOKS[(i+Math.floor(i/modes.length))%HOOKS.length],goal:GOALS[i%GOALS.length],publishing:publishingDirection({},modes[i%modes.length],STYLES[i%STYLES.length])}));
}
function applyDirection(rows,value){
  if(!Array.isArray(value?.order)||value.order.length!==rows.length)return null;
  const seen=new Set(),out=[];
  for(const item of value.order){
    if(!Number.isInteger(item?.index)||item.index<0||item.index>=rows.length||seen.has(item.index)||!HOOKS.includes(item.hook))return null;
    if(item.goal!==undefined&&!GOALS.includes(item.goal))return null;
    seen.add(item.index);out.push({...rows[item.index],hook:item.hook,goal:item.goal||rows[item.index].goal,publishing:publishingDirection(item,rows[item.index].experience,rows[item.index].publishing.captionStyle)});
  }
  return out;
}
async function planDirections(o,client,memory,trend=null){
  const base=directions(o.count,memory);
  if(!o.ai||!client?.available||(memory&&memory.apiRemaining(dailyBudget())===0))return {rows:base,source:'procedural',usage:null};
  try{
    const result=await client.generateJsonWithRetry(
      'Act as a playful physics Shorts creative director. Use a varied order of these existing formats. Return each index exactly once. Choose a hook style from '+HOOKS.join(', ')+
      ' and an optional search preference from '+GOALS.join(', ')+'. An underdog_win is a preference for a genuinely simulated upset, not a command to change the result. Prefer unusual challenges and clear stakes. Write captionHook as a short playful audience question, e.g. Which side are you backing? No numbers, facts, names, claims or spoilers. Choose a captionStyle from '+STYLES.join(', ')+' and relevant hashtags from '+TAGS.join(', ')+'. Recent observed YouTube tags (not platform-wide trends): '+JSON.stringify(trend?.tags?.map(t=>t.tag)||[]) +'. Do not supply winners, scores, physics or unsupported claims. Recent ideas: '+JSON.stringify(memory?.recent('marble',20)||[])+' Formats: '+JSON.stringify(base.map((r,index)=>({index,...r}))),
      {temperature:.5,maxOutputTokens:4096,schema:{type:'OBJECT',properties:{order:{type:'ARRAY',items:{type:'OBJECT',
        properties:{index:{type:'INTEGER'},hook:{type:'STRING',enum:HOOKS},goal:{type:'STRING',enum:GOALS},...directionSchema()},required:['index','hook','goal','captionStyle','hashtags']}}},required:['order']}},2);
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
  if(!fs.lstatSync(folder).isDirectory())throw new Error('Invalid batch artifact directory');
  const evidencePath=path.join(folder,job.evidence),videoPath=path.join(folder,job.video);
  if(!fs.lstatSync(evidencePath).isFile()||!fs.lstatSync(videoPath).isFile())throw new Error('Invalid batch artifact type');
  const evidence=JSON.parse(fs.readFileSync(evidencePath,'utf8'));
  const mode=job.experience==='factory_run'?'multiplication_vs_speed':job.experience;
  if(job.musicStyle&&evidence.audioDirection?.style!==require('../core/audio/music-direction').selectMusicStyle(job.musicStyle,job.experience,job.seed))throw Error('Completed music direction mismatch');
  if(evidence.source?.commit!==source.commit||evidence.source?.tree!==source.tree||evidence.source?.dirty!==false||
      evidence.seed!==job.seed||evidence.mode!==mode||(evidence.experience||'arena')!==(job.experience==='factory_run'?'factory_run':'arena')||
      evidence.conceptSpec?.openingHook?.style!==job.hook||evidence.conceptSpec?.seed!==job.seed||
      !Array.isArray(evidence.events)||hashJSON(evidence.events)!==evidence.eventHash||evidence.eventHash!==evidence.browserEventHash||
      !Array.isArray(evidence.competitionTrace)||hashJSON(evidence.competitionTrace)!==evidence.traceHash||evidence.traceHash!==evidence.browserTraceHash||
      !evidence.result?.isFinished||!evidence.result.winnerId||evidence.result.isDraw||
      evidence.qualityReport?.profile!==(job.profile||'QUICK')||evidence.qualityReport?.passed!==true||evidence.qualityReport?.issues?.length!==0||evidence.validation?.valid!==true||evidence.validation?.bitstreamVerified!==true||
      evidence.validation?.width!==1080||evidence.validation?.height!==1920||evidence.fps!==60||evidence.validation?.fps!==60||
      evidence.validation?.videoCodec!=='h264'||evidence.validation?.audioCodec!=='aac'||!Number.isFinite(evidence.validation?.loudnessLufs)||
      evidence.validation?.filePath!==job.video||!Number.isInteger(evidence.frameCount)||evidence.frameCount<1||
      evidence.validation?.exactFrameCount!==evidence.frameCount||evidence.frameTransport?.finished!==true||evidence.frameTransport?.failed||
      evidence.frameTransport?.acceptedCount!==evidence.frameCount||evidence.validation?.blackFrameScan?.verified!==true||
      evidence.validation.blackFrameScan.intervals.length||!evidence.validation?.hasAudio||
      !Number.isFinite(evidence.validation.truePeakDbtp)||evidence.validation.truePeakDbtp>-1||
      evidence.validation.sha256!==job.sha256||sha256(videoPath)!==job.sha256)
    throw new Error('Completed video evidence mismatch: '+job.directory);
  if(evidence.timeline?.coverPolicy==='live_opening_no_spoiler'||evidence.cover){
    const cover=evidence.cover;
    if(!cover||!portableName(cover.file)||!cover.file.endsWith('_cover.jpg')||
      evidence.timeline?.coverFrameVideoSeconds!==cover.videoTime||
      !fs.lstatSync(path.join(folder,cover.file)).isFile()||sha256(path.join(folder,cover.file))!==cover.sha256)
      throw Error('Completed opening cover mismatch: '+job.directory);
    validateOpeningSelection(cover,{fps:evidence.fps,frameCount:evidence.frameCount,finishVideoTime:evidence.timeline.finishVideoTime});
    if(job.cover!=null&&job.cover!==cover.file)throw Error('Stored opening cover identity mismatch');
  }else if(job.cover!=null)throw Error('Unexpected stored opening cover');
  return evidence;
}
// Sort only qualified candidates. A preference never overrides the preflight.
function creativeCandidates(report,goal){
  const bonus=c=>{
    if(goal==='underdog_win'){
      const teams=c.conceptSpec.competitors;
      const winner=teams.find(t=>t.id===c.winnerId),other=teams.find(t=>t.id!==c.winnerId);
      return winner&&other&&winner.initialCount<other.initialCount?1000:0;
    }
    if(goal==='close_finish')return Number.isFinite(c.metrics?.marginRatio)?20*(1-Math.min(1,Math.max(0,c.metrics.marginRatio))):0;
    return 0;
  };
  return (report.candidates||[]).filter(c=>c.passed===true&&c.conceptSpec?.competitors?.length===2)
    .sort((a,b)=>(b.heuristicScore+bonus(b))-(a.heuristicScore+bonus(a))||a.seed-b.seed);
}
// What the register stores about one rendered Marble Lab video.
function marbleContent(job,evidence){
  const c=evidence.conceptSpec;
  return {fingerprint:contentFingerprint({game:'marble_lab',mode:job.experience,rounds:[{seed:job.seed,setupHash:hashJSON(c),resultHash:hashJSON(evidence.result)}]}),
    seeds:[job.seed],hook:c.openingHook?.headline??null,
    genre:genreFor({game:'marble_lab',mode:job.experience,durationProfile:job.profile||'QUICK',durationSeconds:evidence.frameCount/evidence.fps,roundCount:1,
      hookStyle:job.hook,musicStyle:evidence.audioDirection?.style||'auto',winCondition:c.rules?.winCondition??null,path:'marble_batch'})};
}
function reserveCandidate(memory,report,job,jobKey,direction,available=()=>true){
  const prior=memory.byJob(jobKey);
  if(prior){
    const match=creativeCandidates(report,job.goal).find(c=>c.seed===prior.payload.seed&&
      hashJSON(c.conceptSpec)===hashJSON(prior.payload));
    if(!match||!['claimed','qualified'].includes(prior.status))throw new Error('Stored creative claim differs from qualification');
    if(prior.status==='claimed')memory.transition(prior.id,'claimed','qualified',{winnerId:match.winnerId,metrics:match.metrics},match.heuristicScore);
    return {seed:prior.payload.seed,id:prior.id};
  }
  for(const c of creativeCandidates(report,job.goal)){
    if(!available(c.seed))continue;
    const concept=c.conceptSpec;
    const id=memory.add({family:'marble',source:direction,category:job.experience,title:concept.openingHook.headline,
      payload:concept,keys:marbleIdentity(concept),status:'claimed',jobKey});
    if(id!==null){memory.transition(id,'claimed','qualified',{winnerId:c.winnerId,metrics:c.metrics},c.heuristicScore);return {seed:c.seed,id};}
  }
  return null;
}
async function runBatch(o,deps={}){
  const source=(deps.sourceIdentity||sourceIdentity)(path.resolve(__dirname,'..'));
  if(source.dirty)throw new Error('Batch requires a clean source revision');
  fs.mkdirSync(o.out,{recursive:true});
  const lock=path.join(o.out,'.batch.lock');
  acquireLock(lock);
  const file=path.join(o.out,'batch.json');
  let browser=null,rendered=0,memory=null,trend=null;
  const register=deps.register||new VideoRegister({dir:deps.dataDir});
  const stamp=deps.stampVideo||stampVideo,readId=deps.readStamp||readStamp,validateVideo=deps.validateVideo||((f,s)=>MediaValidator.validateVideoFile(f,s));
  try{
    const {runMarbleLabRender,parseArgs:renderArgs}=deps.renderer||require('./render-marble-lab');
    const browserApi=deps.browserApi||require('../core/production/render-manager');
    const qualify=deps.qualify||qualifyCandidates;
    memory=new CreativeMemory(deps.dataDir);
    const trendLoader=deps.loadTrendSnapshot||loadTrendSnapshot;
    const refreshTrend=async options=>{try{return await trendLoader(options);}catch{return null;}};
    let state;
    if(fs.existsSync(file)){
      state=JSON.parse(fs.readFileSync(file,'utf8'));
      if(o.seed===null)o={...o,seed:state.settings?.seed};
      const settings={count:o.count,seed:o.seed,candidates:o.candidates,ai:o.ai,...(o.profile&&o.profile!=='QUICK'?{profile:o.profile}:{}),...(o.musicStyle&&o.musicStyle!=='auto'?{musicStyle:o.musicStyle}:{})};
      if(state.schemaVersion!==2||typeof state.batchId!=='string'||JSON.stringify(state.settings)!==JSON.stringify(settings)||
        JSON.stringify(state.source)!==JSON.stringify(source)||!Array.isArray(state.jobs)||state.jobs.length!==o.count)
        throw new Error('Batch settings or source differ; use a new output directory');
    }else{
      if(o.seed===null)o={...o,seed:randomInt(0,0x100000000-o.count*o.candidates+1)};
      const settings={count:o.count,seed:o.seed,candidates:o.candidates,ai:o.ai,...(o.profile&&o.profile!=='QUICK'?{profile:o.profile}:{}),...(o.musicStyle&&o.musicStyle!=='auto'?{musicStyle:o.musicStyle}:{})};
      const client=deps.client||(o.ai?new GeminiClient():null);
      trend=await refreshTrend({dataDir:deps.dataDir});
      const direction=await planDirections(o,client?budgetedClient(client,memory):null,memory,trend);
      state={schemaVersion:2,batchId:randomUUID(),settings,source,direction:direction.source,model:direction.model||null,usage:direction.usage,
        jobs:direction.rows.map((r,i)=>({...r,...(o.profile&&o.profile!=='QUICK'?{profile:o.profile==='MIXED'?['QUICK','STANDARD','STANDARD','EXTENDED','QUICK'][i%5]:o.profile}:{}),...(o.musicStyle&&o.musicStyle!=='auto'?{musicStyle:o.musicStyle}:{}),index:i,firstSeed:o.seed+i*o.candidates,candidates:o.candidates,status:'pending'}))};
      save(file,state);
    }
    const verifiedCompleted=new Set();
    const publishIndex=()=>!o.planOnly&&exportPublishingEntries(o.out,'marble_batch',state.jobs.filter(j=>j.status==='completed'&&j.kit&&verifiedCompleted.has(j.index)).map(j=>({
      order:j.index+1,id:j.kit.id,files:{video:j.directory+'/'+(j.delivery?.video||j.video),metadata:j.directory+'/post-kit.json',
        cover:j.delivery?.cover?j.directory+'/'+j.delivery.cover:j.cover?j.directory+'/'+j.cover:null},
      drive:null,kit:j.kit})));
    // Mint the permanent ID (saved before the content claim), stamp it into a
    // new ID-named file and validate that file. The verified render is never edited.
    const identify=async(job,evidence)=>{
      if(!job.videoId){
        job.videoId=register.mint({game:'marble_lab',mode:job.experience,path:'marble_batch',batchId:state.batchId,batchOrder:job.index+1,sourceCommit:source.commit});
        save(file,state);
      }
      const content=marbleContent(job,evidence);
      if(register.get(job.videoId)?.status==='minted')register.plan(job.videoId,content);
      const folder=path.join(o.out,job.directory),video=job.videoId+'.mp4',delivered=path.join(folder,video);
      const current=job.delivery?.directory===job.directory&&fs.existsSync(delivered)&&sha256(delivered)===job.delivery.sha256&&readId(delivered)===job.videoId;
      if(!current){
        stamp(path.join(folder,job.video),delivered,job.videoId);
        const v=await validateVideo(delivered,{resolution:'1080x1920',fps:60,videoCodec:'h264',audioCodec:'aac',requireAudio:true,requireLoudness:true,
          requireTruePeak:true,rejectBlackFrames:true,targetDuration:evidence.frameCount/evidence.fps,durationTolerance:.15,minFrames:evidence.frameCount});
        if(v?.valid!==true||v.exactFrameCount!==evidence.frameCount||!Number.isFinite(v.truePeakDbtp)||v.truePeakDbtp>-1||readId(delivered)!==job.videoId)
          throw new Error('Stamped video failed validation: '+job.videoId);
        let cover=null;
        if(job.cover){cover=job.videoId+'.jpg';fs.copyFileSync(path.join(folder,job.cover),path.join(folder,cover));}
        job.delivery={directory:job.directory,video,cover,sha256:sha256(delivered),integratedLufs:v.loudnessLufs,truePeakDbtp:v.truePeakDbtp};
        save(file,state);
      }
      return content;
    };
    const writeKit=async(job,evidence)=>{
      job.cover=evidence.cover?.file??null;
      // Jobs completed before video IDs existed keep their original kit and files.
      const content=!job.kit||job.videoId?await identify(job,evidence):null;
      if(!job.kit){
        trend=await refreshTrend({dataDir:deps.dataDir});
        job.kit=buildMarblePostKit({id:job.videoId,evidence,direction:job.publishing||{},trend,
          metadataSource:state.direction==='gemini'?'gemini_directed':'procedural',policy:loadPolicy()});
        job.kit=withVideoIdentity(job.kit,{videoId:job.videoId,genre:content.genre,contentFingerprint:content.fingerprint,
          batch:{id:state.batchId,order:job.index+1,ref:state.batchId+'-'+(job.index+1)}});
      }
      if(content)register.finalize(job.videoId,{dir:path.join(o.out,job.directory),files:{video:job.delivery.video,cover:job.delivery.cover,metadata:'post-kit.json'},fileSha256:job.delivery.sha256,
        kit:job.kit,durationSeconds:evidence.frameCount/evidence.fps,integratedLufs:job.delivery.integratedLufs,truePeakDbtp:job.delivery.truePeakDbtp,stamped:true});
      save(path.join(o.out,job.directory,'post-kit.json'),job.kit);
      fs.writeFileSync(path.join(o.out,job.directory,'post-kit.txt'),postKitText(job.kit));
    };
    // Rebuild the publishing index using only entries verified in this invocation.
    publishIndex();
    for(let i=0;i<state.jobs.length;i++){
      const job=state.jobs[i];
      if((job.profile||'QUICK')!==(o.profile==='MIXED'?['QUICK','STANDARD','STANDARD','EXTENDED','QUICK'][i%5]:o.profile||'QUICK')||(job.musicStyle||'auto')!==(o.musicStyle||'auto')||job.index!==i||job.firstSeed!==o.seed+i*o.candidates||job.candidates!==o.candidates||
        !EXPERIENCES.includes(job.experience)||!HOOKS.includes(job.hook)||!GOALS.includes(job.goal)||!['pending','qualified','rejected','completed','failed'].includes(job.status))
        throw new Error('Invalid batch job '+i);
      const prefix=String(i+1).padStart(3,'0');
      const jobKey='marble:'+state.batchId+':'+i;
      const completeMemory=()=>{
        const row=memory.byJob(jobKey);
        if(!row||row.id!==job.ideaId||row.payload.seed!==job.seed)throw new Error('Missing durable creative claim');
        if(row.status==='qualified'){
          if(!memory.transition(row.id,'qualified','completed',{video:job.video,sha256:job.sha256,qualification:row.result},row.score))throw new Error('Could not complete durable creative claim');
        }
        else if(row.status!=='completed')throw new Error('Unexpected creative claim state');
      };
      const holdMotion=(evidence)=>{
        const review=assessMotion(evidence);
        job.motionReview=review;
        if(review.status!=='HOLD_FOR_CREATIVE_REVIEW')return false;
        const claim=memory.byJob(jobKey);
        if(!claim||claim.id!==job.ideaId||hashJSON(claim.payload)!==hashJSON(evidence.conceptSpec)||claim.status!=='qualified')throw new Error('Cannot hold unclaimed or completed creative record');
        const artifact={directory:job.directory,video:job.video,evidence:job.evidence,sha256:job.sha256};
        if(!memory.transition(claim.id,'qualified','rejected',{reason:'motion review',review,artifact,qualification:claim.result},claim.score))throw new Error('Could not record creative hold');
        job.status='rejected';job.error=review.reasons.join(', ');delete job.kit;save(file,state);return true;
      };
      if(job.status==='completed'){
        if(typeof job.directory!=='string'||!new RegExp('^'+prefix+'-attempt-[1-9][0-9]*$').test(job.directory))throw new Error('Invalid job directory');
        const evidence=verifyCompleted(o.out,job,source);
        if(assessMotion(evidence).status!=='PASS_MOTION_SCREEN')throw new Error('Completed entry failed creative motion screen');
        const actual=evidence.conceptSpec;
        const row=memory.byJob(jobKey);
        if(!row||hashJSON(row.payload)!==hashJSON(actual))throw new Error('Completed concept differs from durable claim');
        if(!o.planOnly){completeMemory();await writeKit(job,evidence);save(file,state);verifiedCompleted.add(i);publishIndex();}continue;
      }
      const mode=job.experience==='factory_run'?'multiplication_vs_speed':job.experience;
      const experience=job.experience==='factory_run'?'factory_run':'arena';
      const base=renderArgs(['--mode',mode,'--experience',experience,'--profile',job.profile||'QUICK','--hook-style',job.hook,'--music-style',job.musicStyle||'auto']);
      if(job.status==='pending'){
        const out=path.join(o.out,prefix+'-qualification');
        fs.mkdirSync(out,{recursive:true});
        const report=await qualify({...base,out,seed:job.firstSeed,count:o.candidates},runMarbleLabRender);
        save(path.join(out,'qualification.json'),report);
        // Seeds used by any registered video of this mode are never reserved again.
        const selected=reserveCandidate(memory,report,job,jobKey,state.direction,seed=>register.seedAvailable('marble_lab',job.experience,seed));
        job.seed=selected?.seed??null;job.ideaId=selected?.id??null;
        job.status=selected?'qualified':'rejected';if(!selected)job.error='No novel qualified candidate';save(file,state);
      }
      if(o.planOnly||job.status==='rejected')continue;
      if(!Number.isInteger(job.seed)||job.seed<job.firstSeed||job.seed>=job.firstSeed+o.candidates)throw new Error('Invalid qualified seed');
      const claim=memory.byJob(jobKey);
      if(claim&&claim.id===job.ideaId&&claim.status==='rejected'&&claim.result?.reason==='motion review'){
        const a=claim.result.artifact;
        if(!a||typeof a.directory!=='string'||!new RegExp('^'+prefix+'-attempt-[1-9][0-9]*$').test(a.directory))throw new Error('Missing held artifact identity');
        const candidate={...job,...a};
        const evidence=verifyCompleted(o.out,candidate,source);
        if(hashJSON(claim.payload)!==hashJSON(evidence.conceptSpec)||assessMotion(evidence).status!=='HOLD_FOR_CREATIVE_REVIEW')throw new Error('Held artifact proof mismatch');
        Object.assign(job,a,{motionReview:claim.result.review,status:'rejected',error:'Motion review hold'});delete job.kit;save(file,state);continue;
      }
      if(!claim||claim.id!==job.ideaId||claim.payload.seed!==job.seed||claim.payload.openingHook?.style!==job.hook||claim.payload.mode!==mode||!['qualified','completed'].includes(claim.status))throw new Error('Missing durable creative claim');
      // Recover a complete orphaned render if the process stopped before the final manifest write.
      const attempts=fs.readdirSync(o.out).filter(name=>new RegExp('^'+prefix+'-attempt-[1-9][0-9]*$').test(name));
      let recoveredEvidence=null;
      for(const directory of attempts){
        try{
          const folder=path.join(o.out,directory);
          const sidecars=fs.readdirSync(folder).filter(name=>name.endsWith('_evidence.json'));
          if(sidecars.length!==1)continue;
          const evidence=JSON.parse(fs.readFileSync(path.join(folder,sidecars[0]),'utf8'));
          const candidate={...job,directory,evidence:sidecars[0],video:evidence.validation.filePath,sha256:evidence.validation.sha256};
          const verified=verifyCompleted(o.out,candidate,source);
          if(hashJSON(verified.conceptSpec)!==hashJSON(claim.payload))continue;
          recoveredEvidence=verified;Object.assign(job,candidate);delete job.error;
          break;
        }catch(error){/* retain the incomplete attempt for diagnosis; use a fresh directory */}
      }
      if(recoveredEvidence){
        if(holdMotion(recoveredEvidence))continue;
        await writeKit(job,recoveredEvidence);job.status='completed';save(file,state);completeMemory();verifiedCompleted.add(i);publishIndex();continue;
      }
      if(!browser||!browser.connected||rendered>=6){
        await browserApi.closeRenderBrowser(browser);browser=await browserApi.createRenderBrowser();rendered=0;
      }
      let attempt=1;
      while(fs.existsSync(path.join(o.out,prefix+'-attempt-'+attempt)))attempt++;
      job.directory=prefix+'-attempt-'+attempt;
      try{
        const result=await runMarbleLabRender({...base,seed:job.seed,out:path.join(o.out,job.directory),strictQuality:true,browser});
        job.video=path.basename(result.mp4Path);job.evidence=path.basename(result.evidencePath);job.sha256=result.validation.sha256;
        const evidence=verifyCompleted(o.out,job,source);
        const actual=evidence.conceptSpec;
        if(hashJSON(actual)!==hashJSON(claim.payload))throw new Error('Render differs from reserved creative concept');
        rendered++;
        if(holdMotion(evidence))continue;
        await writeKit(job,evidence);
        job.status='completed';delete job.error;save(file,state);completeMemory();verifiedCompleted.add(i);publishIndex();
      }catch(error){
        job.status='failed';job.error=String(error.message||error).slice(0,500);save(file,state);
        if(job.videoId&&register.get(job.videoId)?.status==='planned')register.fail(job.videoId,job.error);
        await browserApi.closeRenderBrowser(browser);browser=null;rendered=0;
      }
    }
    if(!o.planOnly)publishIndex();
    return state;
  }finally{
    try{if(browser)await (deps.browserApi||require('../core/production/render-manager')).closeRenderBrowser(browser);}
    finally{try{memory?.close();if(!deps.register)register.close();}finally{releaseLock(lock);}}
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
module.exports={parseArgs,directions,applyDirection,planDirections,creativeCandidates,reserveCandidate,runBatch,verifyCompleted,marbleContent};
