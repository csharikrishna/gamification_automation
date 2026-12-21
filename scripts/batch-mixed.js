'use strict';
// One local run produces mixed vertical videos for offline review, never upload.
const fs=require('node:fs'),path=require('node:path');
const {randomInt,randomUUID}=require('node:crypto');
const {sourceIdentity}=require('../core/production/source-identity');
const {exportPublishingEntries}=require('../core/publishing/batch-index');
const {sha256}=require('./lib/marble-release-evidence');
const {FPS,MAX_WINDOWS,BANDS,schedule,gameConfig,hashJSON}=require('./lib/mixed-duration-plan');
const {atomic,planEpisode,assertMedia,assertRound,renderRound,assemble,within}=require('./lib/mixed-episode');
const {loadEnv}=require('../core/utilities/env');
const {selectMusicStyle}=require('../core/audio/music-direction');
const {compileStory,validateScript,toSrt}=require('../core/narrative/shorts-script');
const {createScriptWriter}=require('../core/ai-director/shorts-script-writer');
const {voiceProvider,mixVoice}=require('../core/audio/shorts-voice');
const {MediaValidator}=require('../core/production/media-validator');
const {mediaSpec}=require('./lib/mixed-episode');
function parseArgs(args=[]){
  const opts={count:75,candidates:12,seed:null,profile:'MIXED',game:null,out:path.resolve('output/mixed-batch'),planOnly:false,script:'local',voice:'none'};
  for(let i=0;i<args.length;i++){
    const a=args[i];if(a==='--plan-only'){opts.planOnly=true;continue;}
    const key=a.slice(2),v=args[++i];
    if(!a.startsWith('--')||!['count','candidates','seed','profile','game','out','script','voice'].includes(key)||!v||v.startsWith('--'))throw Error('Unknown or incomplete mixed batch option '+a);
    opts[key]=['count','candidates','seed'].includes(key)?Number(v):key==='out'?path.resolve(v):key==='profile'?v.toUpperCase():v;
  }
  schedule({...opts,seed:opts.seed??0});if(!['local','ai'].includes(opts.script)||!['none','piper'].includes(opts.voice))throw Error('Invalid script or voice mode');return opts;
}
function identity(j){return {game:j.game,label:j.label,gameStatus:j.gameStatus,experience:j.experience,index:j.index,profile:j.profile,firstSeed:j.firstSeed,candidates:j.candidates};}
function validatePlan(job,plan){
  if(!plan||!Array.isArray(plan.rounds)||plan.rounds.length<1||plan.rounds.length>5||!Number.isInteger(plan.totalFrames)||!within(plan.totalFrames/FPS,BANDS[job.profile]))throw Error('Invalid episode plan');
  let frames=0;const seeds=new Set();
  for(const r of plan.rounds){
    // Solo adapters may still be animating the outro at the last encoded
    // frame. Every other field must match the final simulation result.
    const terminal=r.kind==='generic'?{...r.result,isFinished:true}:r.fullResult;
    if(!r.fullResult||hashJSON(r.fullResult)!==(r.kind==='generic'?hashJSON(terminal):r.resultHash))
      throw Error('Authoritative result mismatch');
    if(seeds.has(r.seed)||!Number.isInteger(r.seed)||r.seed<job.firstSeed||r.seed>=job.firstSeed+job.candidates*MAX_WINDOWS||
      r.kind!==(job.game==='marble_lab'?'marble':'generic')||!Number.isInteger(r.frameCount)||r.frameCount<8*FPS||r.duration!==r.frameCount/FPS||
      r.audioStyle!==selectMusicStyle('immersive',job.experience||job.game,r.seed)||!r.fullResult||!Number.isFinite(r.finishTime)||r.finishTime<=0||r.finishTime>r.duration+.02)throw Error('Invalid episode round');
    if(r.kind==='generic'&&(!r.config||r.config.gameType!==job.game||r.config.seed!==r.seed||hashJSON(r.result)!==r.resultHash||hashJSON(r.config)!==hashJSON(gameConfig(job,r.seed,r.profile))))throw Error('Generic plan config/result mismatch');
    seeds.add(r.seed);frames+=r.frameCount;
  }
  if(frames!==plan.totalFrames)throw Error('Episode frame accounting mismatch');
  compileStory(plan.rounds);if(plan.script)validateScript(plan.rounds,plan.script);
}
// Render evidence covers the exact cues and rematch context that were visible.
function directedRound(job,k){
  const {script,rounds}=job.plan,round=rounds[k],prior=rounds[k-1]?.fullResult;
  const offset=Math.round(rounds.slice(0,k).reduce((n,r)=>n+r.frameCount,0)*1000/FPS);
  const cues=script.cues.filter(c=>c.round===k+1).map(c=>({...c,startMs:c.startMs-offset,endMs:c.endMs-offset}));
  const previous=prior?.totalBricks?prior.bricksDemolished+' of '+prior.totalBricks:null;
  const episode={game:job.game,index:k+1,count:rounds.length,bridge:k+1<rounds.length,previous,cues,rule:round.story.angle.rule,angle:round.story.angle};
  return {...round,episode};
}
function kitFor(job,source,id,validation,coverFrameSeconds){
  const story=job.plan.script||compileStory(job.plan.rounds);
  const {rounds}=job.plan, first=rounds[0],angle=first.story.angle;
  const topic=job.experience||job.game;
  const tag='#'+topic.replaceAll('_','');
  const comment=angle.questions[((first.seed>>>8)+job.index)%angle.questions.length];
  const title=story.hook.replace(/\.$/,'')+' · '+(rounds.length>1?rounds.length+' rounds':angle.name);
  let description;
  if(job.game==='brick_breaker'&&first.fullResult.totalBricks){
    const n=first.fullResult.totalBricks,shots=rounds.map(r=>r.config.ballCount);
    description=rounds.length===1?`${shots[0]} balls. A wall of ${n} bricks. How many will hold?`:
      `The wall resets to ${n} bricks each round. The ball counts are ${shots.slice(0,-1).join(', ')} and ${shots.at(-1)}. Which round clears more?`;
  }else if(job.game==='suika_game'&&first.config?.targetTier){
    description=`Match identical fruit to grow the next one. The first goal is ${first.config.targetScore} points or a ${first.config.targetTier}.`;
  }else if(job.game==='mega_plinko'&&first.config?.ballCount){
    description=`Up to ${first.config.ballCount} balls. Can ${Math.ceil(first.config.ballCount/5)} land in the gold pockets at the edges?`;
  }else{
    description=[angle.sub,angle.counts ? angle.title+' starting balls' : angle.title,angle.rule].filter(Boolean).join(' · ');
    if(!/[.?!]$/.test(description))description+='.';
  }
  if(rounds.length>1&&job.game!=='brick_breaker')description+=' '+rounds.length+' rounds, each scored separately.';
  // This kit is explicitly not an audience prediction. Never expose a fake
  // aggregate winner in a multi-round episode.
  return {id,game:job.game,hook:story.hook,teams:{left:angle.names?.[0]||'',right:angle.names?.[1]||''},durationSeconds:job.plan.totalFrames/FPS,
    durationProfile:job.profile,roundCount:job.plan.rounds.length,coverFrameSeconds,
    cover:{policy:'verified_opening_crop',videoTime:coverFrameSeconds},publishing:{captionStyle:'event-led'},
    youtube:{title:title.slice(0,91)+' #shorts',description:description+' #shorts '+tag,tags:[angle.name,topic.replaceAll('_',' '),'physics simulation'],hashtags:['#shorts',tag],pinnedComment:comment,categoryId:'24',madeForKids:false,containsSyntheticMedia:false},
    instagram:{caption:story.hook+'\n'+description+' '+tag+' #gaming',hashtags:[tag,'#gaming'],firstComment:comment},
    metadataSource:story.source,script:{source:story.source,cues:story.cues.length},realPeople:false,attention:{method:'qualified_simulation_only',actualRetention:null},
    audio:{style:[...new Set(job.plan.rounds.map(r=>r.audioStyle))].join('+'),musicPolicy:'subtle',source:'original_procedural',integratedLufs:validation.loudnessLufs,truePeakDbtp:validation.truePeakDbtp,listeningStatus:'NOT_LISTENED'},
    creativeIdentity:{sourceCommit:source.commit,game:job.game,experience:job.experience,seeds:job.plan.rounds.map(r=>r.seed),durationProfile:job.profile},
    result:{winner:job.plan.rounds.length===1?job.plan.rounds[0].fullResult.winner??null:null,rounds:job.plan.rounds.map(r=>r.fullResult)}};
}
function validateFinal(dir,j,source,voiceIdentity){
  validatePlan(j,j.plan);validateScript(j.plan.rounds,j.plan.script);
  const r=JSON.parse(fs.readFileSync(path.join(dir,'episode.json'),'utf8'));
  if(hashJSON(r.source)!==hashJSON(source)||r.planHash!==hashJSON(j.plan))throw Error('Episode plan/source mismatch');
  assertMedia(r.validation,j.plan.totalFrames);
  if(r.coverEvidence!==hashJSON([r.planHash,r.coverHash,r.coverFrameSeconds])||!Number.isFinite(r.coverFrameSeconds)||r.coverFrameSeconds<0||r.coverFrameSeconds>=j.plan.rounds[0].finishTime)
    throw Error('Episode cover time mismatch');
  if(r.voice?.mode!==voiceIdentity.mode||(voiceIdentity.mode==='piper'&&(hashJSON(r.voice.engine)!==hashJSON(voiceIdentity)||!r.voice.spoken?.length)))throw Error('Episode voice evidence mismatch');
  if(hashJSON(JSON.parse(fs.readFileSync(path.join(dir,'script.json'),'utf8')))!==hashJSON(j.plan.script)||r.scriptHash!==hashJSON(j.plan.script)||r.captionHash!==sha256(path.join(dir,'script.srt'))||fs.readFileSync(path.join(dir,'script.srt'),'utf8')!==toSrt(j.plan.script))throw Error('Episode script/caption checksum mismatch');
  if(sha256(path.join(dir,'episode.mp4'))!==r.validation.sha256||sha256(path.join(dir,'cover.jpg'))!==r.coverHash)throw Error('Episode checksum mismatch');
  return r;
}
async function runBatch(opts,deps={}){
  const source=(deps.sourceIdentity||sourceIdentity)(path.resolve(__dirname,'..'));if(source.dirty)throw Error('Mixed batch requires a clean source revision');
  fs.mkdirSync(opts.out,{recursive:true});const lock=path.join(opts.out,'.mixed-batch.lock'),fd=fs.openSync(lock,'wx');
  fs.writeFileSync(fd,String(process.pid));fs.closeSync(fd);
  const stateFile=path.join(opts.out,'mixed_batch.json');
  let browser=null,uses=0,stopping=false,writer=null;
  const onStop=()=>{stopping=true;console.log('Stop requested; finishing the current round and saving progress.');};
  const api=deps.browserApi||require('../core/production/render-manager');
  const stateSave=()=>atomic(stateFile,state);
  let state;
  try{
    process.on('SIGINT',onStop);process.on('SIGTERM',onStop);
    const provider=(deps.voiceProvider||voiceProvider)(opts.voice||'none');
    writer=(deps.createScriptWriter||createScriptWriter)(opts.script||'local');
    if(fs.existsSync(stateFile)){
      state=JSON.parse(fs.readFileSync(stateFile,'utf8'));
      if(opts.seed===null)opts={...opts,seed:state.settings?.seed};
    }else if(opts.seed===null)opts={...opts,seed:randomInt(0,0x100000000-opts.count*opts.candidates*MAX_WINDOWS+1)};
    const settings={count:opts.count,candidates:opts.candidates,seed:opts.seed,profile:opts.profile,game:opts.game,script:opts.script||'local',voice:provider.identity};
    const expected=schedule(settings);
    if(state){
      if(state.version!==1||hashJSON(state.settings)!==hashJSON(settings)||hashJSON(state.source)!==hashJSON(source)||
        !Array.isArray(state.jobs)||state.jobs.length!==expected.length||state.jobs.some((j,i)=>!['pending','qualified','rejected','completed','failed'].includes(j.status)||hashJSON(identity(j))!==hashJSON(identity(expected[i]))))throw Error('Mixed batch settings/source/slot plan changed; use a new directory');
    }else{state={version:1,id:randomUUID(),source,settings,jobs:expected};stateSave();}
    const entries=[];
    const exportIndex=()=>!opts.planOnly&&exportPublishingEntries(opts.out,'mixed_batch',entries.sort((a,b)=>a.order-b.order));
    const append=(j,dir,r)=>{
      const kit=kitFor(j,source,state.id+'-'+(j.index+1),r.validation,r.coverFrameSeconds);
      kit.audio.voice=r.voice;kit.script.captionFile='script.srt';if(r.voice.mode==='piper')kit.youtube.containsSyntheticMedia=true;
      atomic(path.join(dir,'post-kit.json'),kit);
      fs.writeFileSync(path.join(dir,'post-kit.txt'),kit.youtube.title+'\n\n'+kit.youtube.description+'\n\n'+kit.instagram.caption+'\n');
      const rel=path.relative(opts.out,dir).split(path.sep).join('/');
      entries.push({order:j.index+1,id:kit.id,files:{video:rel+'/episode.mp4',metadata:rel+'/post-kit.json',cover:rel+'/cover.jpg',captions:rel+'/script.srt',script:rel+'/script.json'},drive:null,kit});
      exportIndex();
    };
    // Validate every completed output before re-export, even during a resume.
    for(const j of state.jobs)if(j.status==='completed'){
      const dir=path.join(opts.out,String(j.index+1).padStart(3,'0'));
      const r=validateFinal(dir,j,source,provider.identity);if(!opts.planOnly)append(j,dir,r);
    }
    exportIndex();
    for(let slot=0;slot<state.jobs.length;slot++){
      const j=state.jobs[slot];
      if(stopping)break;
      if(j.status==='completed')continue;
      const dir=path.join(opts.out,String(j.index+1).padStart(3,'0'));fs.mkdirSync(dir,{recursive:true});
      if(!j.plan){
        if(j.status==='rejected')continue;
        console.log('Planning '+(j.index+1)+'/'+opts.count+': '+j.label+' '+j.profile);
        const planned=await (deps.planEpisode||planEpisode)(j,dir);
        j.search={tested:planned.tested,errors:planned.errors??[]};
        if(!planned.rounds.length){j.status='rejected';j.error=planned.rejected;console.warn('Rejected slot '+(j.index+1)+': '+j.error);stateSave();continue;}
        j.plan=planned;validatePlan(j,j.plan);const recent=state.jobs.filter(x=>x!==j&&x.plan?.script).map(x=>x.plan.script.hook);
        j.plan.script=await writer.write(planned.rounds,recent);validateScript(j.plan.rounds,j.plan.script);j.status='qualified';delete j.error;stateSave();
      }
      validatePlan(j,j.plan);validateScript(j.plan.rounds,j.plan.script);
      if(opts.planOnly)continue;
      try{
        const artifacts=[];
        for(let k=0;k<j.plan.rounds.length;k++){
          const plan=directedRound(j,k);
          const root=j.holds?.length?path.join(dir,'replacement-'+j.holds.length):dir;
          const folder=path.join(root,'round-'+(k+1));fs.mkdirSync(folder,{recursive:true});
          let record=null,found=null;
          for(const name of fs.readdirSync(folder).filter(n=>/^attempt-[1-9][0-9]*$/.test(n)).sort((a,b)=>Number(a.slice(8))-Number(b.slice(8)))){
            const attempt=path.join(folder,name);const previous=assertRound(attempt,plan,source);
            if(previous){record=previous;found=attempt;break;}
          }
          if(!record){
            if(stopping)break;
            let lastError;
            for(let retry=0;retry<2&&!record&&!stopping;retry++){
              try{
                if(!browser||!browser.connected||uses>=6){await api.closeRenderBrowser(browser);browser=await api.createRenderBrowser(null,{handleSignals:false});uses=0;}
                let n=1;while(fs.existsSync(path.join(folder,'attempt-'+n)))n++;
                found=path.join(folder,'attempt-'+n);
                console.log('Rendering '+(j.index+1)+' round '+(k+1)+' / '+j.plan.rounds.length+' attempt '+n);
                await (deps.renderRound||renderRound)(j,plan,found,browser,source);uses++;
                record=assertRound(found,plan,source);
                if(!record)throw Error('Renderer did not persist round evidence');
              }catch(e){lastError=e;console.warn('Round failed: '+String(e.message||e).slice(0,600));await api.closeRenderBrowser(browser);browser=null;uses=0;
                if(/motion hold|low-motion hold|replay|proof mismatch/i.test(e.message))break;}
            }
            if(!record){if(stopping)break;throw lastError||Error('Round failed');}
          }
          artifacts.push({video:path.join(found,record.video),cover:path.join(found,record.cover),frames:plan.frameCount,coverFrameSeconds:record.coverFrameSeconds});
        }
        if(artifacts.length!==j.plan.rounds.length){j.status='qualified';stateSave();break;}
        // Recover complete final artifact if interrupted after evidence write.
        let r;
        if(fs.existsSync(path.join(dir,'episode.json')))r=validateFinal(dir,j,source,provider.identity);
        else{
          for(const f of ['episode.mp4','cover.jpg'])if(fs.existsSync(path.join(dir,f)))fs.renameSync(path.join(dir,f),path.join(dir,f+'.incomplete-'+randomUUID()));
          const assembled=await (deps.assemble||assemble)(dir,artifacts,j.plan.totalFrames);
          let validation=assembled.validation,voice={mode:'none',listeningStatus:'NOT_LISTENED'};
          if(provider.identity.mode==='piper'){
            const output=path.join(dir,'voiced.mp4'),input=path.join(dir,'episode.mp4');
            voice=(deps.mixVoice||mixVoice)({input,output,dir:path.join(dir,'voice'),script:j.plan.script,duration:j.plan.totalFrames/FPS,provider});
            validation=await MediaValidator.validateVideoFile(output,mediaSpec(j.plan.totalFrames,false));assertMedia(validation,j.plan.totalFrames);
            // episode.mp4 may be a hard link to the original round. Unlink it
            // before rename; never modify the verified original bytes.
            fs.unlinkSync(input);fs.renameSync(output,input);validation.filePath='episode.mp4';
          }
          atomic(path.join(dir,'script.json'),j.plan.script);
          fs.writeFileSync(path.join(dir,'script.srt'),toSrt(j.plan.script));
          r={source,planHash:hashJSON(j.plan),scriptHash:hashJSON(j.plan.script),captionHash:sha256(path.join(dir,'script.srt')),voice,validation,coverFrameSeconds:artifacts[0].coverFrameSeconds,coverHash:assembled.coverHash};
          r.coverEvidence=hashJSON([r.planHash,r.coverHash,r.coverFrameSeconds]);
          atomic(path.join(dir,'episode.json'),r);r=validateFinal(dir,j,source,provider.identity);
        }
        j.status='completed';delete j.error;stateSave();append(j,dir,r);
      }catch(e){
        j.error=String(e.message||e).slice(0,600);
        await api.closeRenderBrowser(browser);browser=null;uses=0;
        // Only verified editorial holds can consume a new candidate. Never
        // discard a checksum, media, browser or replay error as a weak seed.
        if(['Gameplay low-motion hold','Marble creative motion hold'].includes(j.error)){
          j.holds??=[];
          j.holds.push({seeds:j.plan.rounds.map(r=>r.seed),reason:j.error});
          delete j.plan;
          j.status=j.holds.length<3?'pending':'rejected';
          if(j.status==='pending')slot--;
        }else j.status='failed';
        console.warn('Slot '+(j.index+1)+' '+j.status+': '+j.error);
        stateSave();
      }
    }
    const counts={};for(const j of state.jobs)counts[j.status]=(counts[j.status]||0)+1;
    atomic(path.join(opts.out,'progress.json'),{requested:opts.count,counts,completed:counts.completed||0,stopped:stopping});
    return state;
  }finally{
    process.removeListener('SIGINT',onStop);process.removeListener('SIGTERM',onStop);
    try{if(browser)await api.closeRenderBrowser(browser);}finally{try{writer?.close();}finally{fs.unlinkSync(lock);}}
  }
}
if(require.main===module){loadEnv();const opts=parseArgs(process.argv.slice(2));runBatch(opts).then(state=>{
  const failures=state.jobs.filter(j=>j.status!==(opts.planOnly?'qualified':'completed')&&!(opts.planOnly&&j.status==='completed'));
  console.log(JSON.stringify({out:opts.out,requested:opts.count,incomplete:failures.length},null,2));if(failures.length)process.exitCode=2;
}).catch(e=>{console.error(e.message);process.exitCode=1;});}
module.exports={directedRound,parseArgs,runBatch,validatePlan,kitFor};
