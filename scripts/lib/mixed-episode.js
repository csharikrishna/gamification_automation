'use strict';
const fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {GameRegistry}=require('../../core/engine/registry');
const {MediaValidator}=require('../../core/production/media-validator');
const {assessMotion}=require('../../core/production/creative-motion-review');
const {selectMusicStyle}=require('../../core/audio/music-direction');
const {storyOptions}=require('../../core/narrative/shorts-script');
const {TimelineExporter}=require('../../core/production/timeline-exporter');
const {FPS,BANDS,MAX_WINDOWS,genericCandidate,hashJSON}=require('./mixed-duration-plan');
const {makeCover}=require('./episode-cover');
const {sha256}=require('./marble-release-evidence');
const HOOKS=['simple_competition','unexpected_mechanics','direct_prediction'];
const STYLE='immersive';
const within=(seconds,band)=>seconds>=band.min-1e-8&&seconds<=band.max+1e-8;
const atomic=(file,data)=>{const tmp=file+'.'+process.pid+'.tmp';try{fs.writeFileSync(tmp,JSON.stringify(data,null,2)+'\n',{flag:'wx'});fs.renameSync(tmp,file);}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}};
function marbleStory(job,e,timeline,duration,finishTime,seed){
  return storyOptions({game:job.game,experience:job.experience,config:e.conceptSpec,
    events:TimelineExporter.remapEventsToVideoTime(timeline,e.events),
    trace:TimelineExporter.remapEventsToVideoTime(timeline,e.competitionTrace),
    result:e.result,duration,finishTime,seed});
}
const hookStyleFor=(job,seed)=>HOOKS[(job.index+seed)%HOOKS.length];
function marbleOptions(job,seed,profile,out){
  return {mode:job.experience==='factory_run'?'multiplication_vs_speed':job.experience,
    experience:job.experience==='factory_run'?'factory_run':'arena',seed,profile,fps:FPS,
    hookStyle:hookStyleFor(job,seed),musicStyle:STYLE,music:'subtle',out,
    // Shorts race to a stated target where the mode has one, not a hidden clock.
    finishRule:'target'};
}
async function candidate(job,seed,profile,bounds,root){
  if(job.game!=='marble_lab')return genericCandidate(job,seed,profile,bounds);
  const dir=fs.mkdtempSync(path.join(root,'preflight-'));
  try{
    const opts=marbleOptions(job,seed,profile,dir);
    const plan=await require('../render-marble-lab').runMarbleLabRender({...opts,dryRun:true});
    const c=GameRegistry.getProductionModule('marble_lab','candidate-selector').candidateRecord(seed,plan);
    const frameCount=Math.ceil(plan.outputDuration*FPS),duration=frameCount/FPS;
    if(!c.passed||!within(duration,bounds))return null;
    return {kind:'marble',seed,profile,frameCount,duration,finishTime:plan.timeline.finishVideoTime,
      conceptHash:hashJSON(plan.conceptSpec),eventHash:hashJSON(plan.events),resultHash:hashJSON(plan.result),
      traceHash:hashJSON(plan.competitionTrace),fullResult:plan.result,winCondition:plan.conceptSpec.rules?.winCondition??null,
      story:marbleStory(job,plan,plan.timeline,duration,plan.timeline.finishVideoTime,seed),
      audioStyle:selectMusicStyle(STYLE,job.experience,seed),heuristicScore:c.heuristicScore};
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
// Compare real alternatives before rendering. A second attempt should change
// the setup. Prefer suspense and action throughout, never a particular winner.
function storyScore(round,prior){
  const r=round.fullResult;
  const different=prior.length&&prior.at(-1).config?.ballCount!==round.config?.ballCount;
  let score=(different?10:0)-(round.longestGap||0);
  if(r.totalBricks){
    // A lone survivor and a full clear are equally good. Change the margin
    // on a rematch when two setups otherwise offer similar action.
    const left=r.totalBricks-r.bricksDemolished;
    score+=Math.max(0,6-Math.max(0,left-1));
    if(prior.at(-1)?.fullResult.bricksDemolished===r.bricksDemolished)score-=2;
  }
  if(r.mergesCount)score+=Math.min(4,r.mergesCount/round.duration*3);
  if(r.stats?.collectedBalls)score+=r.stats.collectedBalls/r.stats.totalBalls;
  return score;
}
// Every episode has disjoint seed windows, including fallback rounds. No
// unbounded seed search, no quality threshold changes, no fixed-frame padding.
async function planEpisode(job,root,find=candidate){
  const band=BANDS[job.profile],rounds=[],errors=[];
  let total=0,tested=0;
  for(let window=0;window<MAX_WINDOWS;window++){
    const remaining=band.max-total;
    if(remaining<8)break;
    let profile=window===0||job.profile==='QUICK'?job.profile:'QUICK';
    // A long episode can contain two genuinely different standard matches.
    // If one does not qualify, the next bounded window uses shorter rounds.
    if(window===1&&job.profile==='EXTENDED')profile='STANDARD';
    const bounds=window===0||job.profile==='QUICK'?band:{min:8,max:remaining};
    const options=[];
    // Vary the first candidate without changing the disjoint seed ranges.
    const rotation=Math.floor(job.index/8)%job.candidates;
    for(let k=0;k<job.candidates;k++){
      const seed=job.firstSeed+window*job.candidates+(k+rotation)%job.candidates;
      if(job.holds?.some(h=>h.seeds.includes(seed)))continue;
      tested++;
      try{const c=await find(job,seed,profile,bounds,root);
        if(c&&c.seed===seed&&c.profile===profile&&within(c.duration,bounds)){
          options.push(c);
          // The race and lab have their own expensive replay and quality checks.
          if(!['brick_breaker','suika_game','mega_plinko'].includes(job.game)||options.length===3)break;
        }}
      catch(e){if(errors.length<12)errors.push({seed,message:String(e.message||e).slice(0,220)});}
    }
    const selected=options.sort((a,b)=>storyScore(b,rounds)-storyScore(a,rounds))[0];
    if(!selected)continue;
    rounds.push(selected);total+=selected.duration;
    if(within(total,band))return {rounds,totalFrames:rounds.reduce((n,r)=>n+r.frameCount,0),tested,errors};
    if(rounds.length>=5)break;
  }
  return {rounds:[],tested,errors,rejected:'No distinct qualified round combination in the requested duration band'};
}
function mediaSpec(frames,motion=true){return {resolution:'1080x1920',fps:FPS,videoCodec:'h264',audioCodec:'aac',
  requireAudio:true,requireLoudness:true,requireTruePeak:true,rejectBlackFrames:true,scanLowMotion:motion,
  targetDuration:frames/FPS,durationTolerance:.15,minFrames:frames};}
function assertMedia(v,frames){
  if(v?.valid!==true||v.validationPass!=='combined_av'||v.bitstreamVerified!==true||v.exactFrameCount!==frames||v.width!==1080||v.height!==1920||v.fps!==FPS||
    v.videoCodec!=='h264'||v.audioCodec!=='aac'||!v.hasAudio||v.blackFrameScan?.verified!==true||v.blackFrameScan.intervals.length||
    !Number.isFinite(v.truePeakDbtp)||v.truePeakDbtp>-1||!Number.isFinite(v.loudnessLufs)||v.loudnessLufs<-19||v.loudnessLufs>-10||
    Math.abs(v.durationSeconds-frames/FPS)>.15)throw Error('Mixed episode media contract failed: '+JSON.stringify({frames:v?.exactFrameCount,expected:frames,fps:v?.fps,lufs:v?.loudnessLufs,peak:v?.truePeakDbtp,duration:v?.durationSeconds,black:v?.blackFrameScan?.intervals}));
}
function saveRound(dir,plan,evidence,video,cover,source){
  const record={source,coverFrameSeconds:evidence.coverFrameSeconds,planHash:hashJSON(plan),video:path.basename(video),cover:path.basename(cover),
    coverHash:sha256(cover),validation:{...evidence.validation,filePath:path.basename(video)},proof:evidence.proof};
  atomic(path.join(dir,'round.json'),record);return record;
}
function assertRound(dir,plan,source){
  const recordPath=path.join(dir,'round.json');
  if(!fs.existsSync(recordPath))return null;
  {
    const r=JSON.parse(fs.readFileSync(recordPath,'utf8'));
    if(hashJSON(r.source)!==hashJSON(source)||r.planHash!==hashJSON(plan)||r.proof?.eventHash!==plan.eventHash||
      r.proof.resultHash!==plan.resultHash||r.proof.audioStyle!==plan.audioStyle||
      (plan.kind==='marble'&&(r.proof.traceHash!==plan.traceHash||r.proof.conceptHash!==plan.conceptHash)))throw Error('Round plan/source/proof mismatch');
    assertMedia(r.validation,plan.frameCount);
    if(!Number.isFinite(r.coverFrameSeconds)||r.coverFrameSeconds<0||r.coverFrameSeconds>=plan.finishTime)
      throw Error('Round cover time mismatch');
    for(const [name,digest] of [[r.video,r.validation.sha256],[r.cover,r.coverHash]]){
      if(typeof name!=='string'||path.basename(name)!==name||!fs.lstatSync(path.join(dir,name)).isFile()||sha256(path.join(dir,name))!==digest)throw Error('Round checksum mismatch');
    }
    return r;
  }
}
async function renderRound(job,plan,dir,browser,source,api={}){
  fs.mkdirSync(dir,{recursive:true});
  if(plan.kind==='marble'){
    const opts=marbleOptions(job,plan.seed,plan.profile,dir);
    const r=await (api.marble||require('../render-marble-lab').runMarbleLabRender)({...opts,strictQuality:true,browser,episode:plan.episode});
    const e=JSON.parse(fs.readFileSync(r.evidencePath,'utf8'));
    if(hashJSON(e.source)!==hashJSON(source)||hashJSON(e.conceptSpec)!==plan.conceptHash||e.eventHash!==plan.eventHash||
      e.browserEventHash!==plan.eventHash||hashJSON(e.events)!==plan.eventHash||hashJSON(e.result)!==plan.resultHash||
      e.traceHash!==plan.traceHash||e.browserTraceHash!==plan.traceHash||hashJSON(e.competitionTrace)!==plan.traceHash||
      e.audioDirection?.style!==plan.audioStyle||e.qualityReport?.profile!==plan.profile||!e.qualityReport?.passed||e.qualityReport.issues.length||
      e.frameTransport?.acceptedCount!==plan.frameCount||!e.frameTransport.finished)throw Error('Marble replay/evidence mismatch');
    if(hashJSON(marbleStory(job,e,r.timeline,plan.duration,plan.finishTime,plan.seed))!==hashJSON(plan.story))throw Error('Marble story replay mismatch');
    assertMedia(e.validation,plan.frameCount);
    if(assessMotion(e).status!=='PASS_MOTION_SCREEN')throw Error('Marble creative motion hold');
    const original=path.join(dir,e.cover.file),cover=path.join(dir,'poster.jpg');
    if(sha256(r.mp4Path)!==e.validation.sha256||sha256(original)!==e.cover.sha256)throw Error('Marble artifact checksum mismatch');
    const coverFrameSeconds=await makeCover({browser,video:r.mp4Path,cover,job,plan,marble:{path:original,frameIndex:e.cover.frameIndex}});
    return saveRound(dir,plan,{coverFrameSeconds,validation:e.validation,proof:{eventHash:e.eventHash,resultHash:hashJSON(e.result),traceHash:e.traceHash,
      conceptHash:hashJSON(e.conceptSpec),audioStyle:e.audioDirection.style}},r.mp4Path,cover,source);
  }
  const video=path.join(dir,'video.mp4'),cover=path.join(dir,'cover.jpg');
  const manifest=GameRegistry.get(job.game),render=manifest.render||{};
  const r=await (api.generic||require('../../core/production/render-manager').renderVideo)({config:plan.config,output:video,clipDurationSeconds:plan.duration,
    fps:FPS,quality:render.jpegQuality||.92,crf:render.crf,preset:render.preset,theme:plan.config.theme,browser,handleSignals:false,
    episode:plan.episode,musicStyle:STYLE,expectedReplay:{eventHash:plan.eventHash,resultHash:plan.resultHash}});
  if(hashJSON(r.result.events)!==plan.eventHash||hashJSON(r.result.authoritativeResult)!==plan.resultHash||
    r.telemetry.totalFrames!==plan.frameCount||r.telemetry.frameTransport?.acceptedCount!==plan.frameCount||
    r.telemetry.audioDirection?.style!==plan.audioStyle)throw Error('Generic render proof mismatch');
  if(hashJSON(storyOptions({game:job.game,config:plan.config,events:r.result.events,result:plan.fullResult,duration:plan.duration,finishTime:plan.finishTime,seed:plan.seed}))!==hashJSON(plan.story))throw Error('Generic story replay mismatch');
  const validation=await MediaValidator.validateVideoFile(video,mediaSpec(plan.frameCount));assertMedia(validation,plan.frameCount);
  if(assessMotion({validation,frameCount:plan.frameCount,fps:FPS,timeline:{finishVideoTime:plan.finishTime}}).status!=='PASS_MOTION_SCREEN')
    throw Error('Gameplay low-motion hold');
  const coverFrameSeconds=await makeCover({browser,video,cover,job,plan});
  return saveRound(dir,plan,{coverFrameSeconds,validation,proof:{eventHash:hashJSON(r.result.events),resultHash:hashJSON(r.result.authoritativeResult),
    audioStyle:r.telemetry.audioDirection.style}},video,cover,source);
}
async function assemble(dir,rounds,frames,game=null){
  const output=path.join(dir,'episode.mp4'),cover=path.join(dir,'cover.jpg');
  const first=rounds[0];fs.copyFileSync(first.cover,cover);
  if(rounds.length===1){
    // Avoid a second full encode or duplicate disk consumption where possible.
    try{fs.linkSync(first.video,output);}catch{fs.copyFileSync(first.video,output);}
  }else{
    // All inputs are individually verified 1080x1920/60fps H.264/AAC. Concat
    // the encoded video; re-encode audio only to normalize container boundaries.
    // Relative paths are generated by us, never parsed from an external file.
    // Each round's AAC track ends up to one priming frame past its video, and
    // concat adds those overruns together, so the audio is padded/trimmed to
    // the exact video length.
    const list=path.join(dir,'concat.txt');
    fs.writeFileSync(list,rounds.map(r=>"file '"+path.relative(dir,r.video).replaceAll('\\','/')+"'\nduration "+(r.frames/FPS).toFixed(9)).join('\n')+'\n');
    const input=['-f','concat','-safe','1','-i',list],master=require('../../core/audio/immersive-master');
    // Each round is already mastered individually to -14 LUFS; re-running
    // dynamic loudnorm here double-compresses and causes AAC 160k true-peak
    // overshoot on dense mixes (e.g. Mob Multiplier Rush). Use the linear
    // gain + 192 kHz oversampled limiter for the final boundary re-encode.
    master.encodeMastered({style:'linear',input,output,encode:af=>execFileSync('ffmpeg',['-nostdin','-v','error','-y',...input,'-map','0:v:0','-map','0:a:0',
      '-c:v','copy','-af',af+',apad,atrim=duration='+(frames/FPS).toFixed(6),'-c:a','aac','-b:a','160k','-ar','48000','-movflags','+faststart',output],{timeout:300000,maxBuffer:8*1024*1024})});
  }
  const validation=await MediaValidator.validateVideoFile(output,mediaSpec(frames,false));assertMedia(validation,frames);
  return {video:output,cover,coverHash:sha256(cover),validation:{...validation,filePath:path.basename(output)}};
}
module.exports={atomic,planEpisode,candidate,assertMedia,mediaSpec,assertRound,renderRound,assemble,marbleOptions,hookStyleFor,within};
