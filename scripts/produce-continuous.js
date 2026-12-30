'use strict';
// Unattended, resumable production: mixed batches of up to 90 videos, one
// after another, for as long as it runs.
//
//   npm run produce:continuous [-- --chunk 10 --daily-limit 30 --game-daily-limit 12
//                                  --min-free-gb 15 --out output/continuous --weights auto --once]
//
// Each chunk is an ordinary mixed batch in its own folder
// (<out>/<UTC date-time>-<commit>), so every video gets a permanent ID, a
// register entry and the same duplicate checks. On restart the newest
// unfinished chunk for the current commit resumes; a new commit starts a new
// chunk instead of failing. Before each chunk:
//   - disk: waits while free space is below --min-free-gb
//   - daily limit: at most --daily-limit videos per UTC day across the register
//   - genre limit: a game that reached --game-daily-limit today gets weight 0
//   - performance: with --weights auto, formats that keep viewers are made more often
// After a chunk, the per-round intermediate renders of finished videos are
// deleted (the delivered <ID>.mp4, cover, captions and evidence stay) unless --keep-rounds.
// SIGINT/SIGTERM finish the current round, save progress and stop.
const fs=require('node:fs');
const path=require('node:path');
const {loadEnv}=require('../core/utilities/env');
const {VideoRegister}=require('../core/production/video-register');
const {sourceIdentity}=require('../core/production/source-identity');
const {acquireLock,releaseLock}=require('../core/production/process-lock');
const {performanceWeights,formatKey}=require('../core/analytics/genre-weights');
const {formats}=require('./lib/mixed-duration-plan');
const batch=require('./batch-mixed');

const FINAL=['completed','rejected'];
function parseArgs(argv){
  const env=process.env;
  const o={chunk:Number(env.CONTINUOUS_CHUNK||10),dailyLimit:Number(env.CONTINUOUS_DAILY_LIMIT||30),gameDailyLimit:Number(env.CONTINUOUS_GAME_DAILY_LIMIT||12),
    minFreeGb:Number(env.CONTINUOUS_MIN_FREE_GB||15),out:path.resolve(env.CONTINUOUS_OUT||'output/continuous'),weights:env.CONTINUOUS_WEIGHTS||'auto',
    profile:'MIXED',candidates:12,once:false,keepRounds:false,maxChunks:Infinity,script:'local',voice:'none'};
  const num={'--chunk':'chunk','--daily-limit':'dailyLimit','--game-daily-limit':'gameDailyLimit','--min-free-gb':'minFreeGb','--candidates':'candidates','--max-chunks':'maxChunks'};
  for(let i=0;i<argv.length;i++){
    const a=argv[i];
    if(a==='--once')o.once=true;else if(a==='--keep-rounds')o.keepRounds=true;
    else if(num[a])o[num[a]]=Number(argv[++i]);
    else if(['--out','--weights','--profile','--script','--voice'].includes(a)){const v=argv[++i];o[a.slice(2)]=a==='--out'?path.resolve(v):a==='--profile'?String(v).toUpperCase():v;}
    else throw new Error('Unknown option '+a);
  }
  if(!(Number.isInteger(o.chunk)&&o.chunk>=1&&o.chunk<=90)||!(Number.isInteger(o.dailyLimit)&&o.dailyLimit>=1)||!(Number.isInteger(o.gameDailyLimit)&&o.gameDailyLimit>=1)||
    !(o.minFreeGb>=0)||!['auto','none'].includes(o.weights)||!(o.maxChunks>=1))throw new Error('Invalid continuous production options');
  return o;
}
const startOfUtcDay=ms=>{const d=new Date(ms);return Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate());};
function freeGb(dir,statfs=fs.statfsSync){fs.mkdirSync(dir,{recursive:true});const s=statfs(dir);return s.bavail*s.bsize/1024**3;}
// The newest chunk for this commit that still has work left.
function resumable(out,commit){
  if(!fs.existsSync(out))return null;
  for(const name of fs.readdirSync(out).filter(n=>/^\d{8}-\d{6}-[0-9a-f]{7}$/.test(n)).sort().reverse()){
    const file=path.join(out,name,'mixed_batch.json');
    if(!fs.existsSync(file))continue;
    const state=JSON.parse(fs.readFileSync(file,'utf8'));
    if(state.source?.commit!==commit)continue;
    if(state.jobs.some(j=>!FINAL.includes(j.status)))return {dir:path.join(out,name),state};
  }
  return null;
}
// Intermediate per-round renders of finished videos. The delivered files stay.
function pruneRounds(dir,state){
  let removed=0;
  for(const j of state.jobs.filter(j=>j.status==='completed')){
    const slot=path.join(dir,String(j.index+1).padStart(3,'0'));
    if(!fs.existsSync(slot))continue;
    for(const name of fs.readdirSync(slot))
      if(/^(?:round-\d+|replacement-\d+|preflight-.*)$/.test(name)||/\.incomplete-/.test(name)){fs.rmSync(path.join(slot,name),{recursive:true,force:true});removed++;}
  }
  return removed;
}
// Today's per-game limit becomes weight 0; performance weights apply on top.
function chunkWeights(register,o,dayStart){
  const keys=[...new Set(formats(true).map(f=>formatKey(f.game,f.experience)))];
  const perf=o.weights==='auto'?performanceWeights(register,keys):{status:'uniform_no_data',weights:{}};
  const weights={},capped=[];
  for(const k of keys){
    const game=k.split(':')[0];
    if(register.countSince(dayStart,{game})>=o.gameDailyLimit){weights[k]=0;if(!capped.includes(game))capped.push(game);}
    else weights[k]=perf.weights[k]??1;
  }
  const rotation=formats().map(f=>formatKey(f.game,f.experience));
  if(rotation.every(k=>weights[k]===0))return {weights:null,capped,allCapped:true,performance:perf.status};
  return {weights:Object.values(weights).every(w=>w===1)?null:weights,capped,allCapped:false,performance:perf.status};
}
async function runContinuous(o,deps={}){
  const log=deps.log||(m=>console.log(`[${new Date().toISOString()}] ${m}`));
  const sleep=deps.sleep||(ms=>new Promise(r=>setTimeout(r,ms)));
  const now=deps.now||(()=>Date.now());
  const run=deps.runBatch||batch.runBatch;
  const register=deps.register||new VideoRegister({dir:deps.dataDir});
  fs.mkdirSync(o.out,{recursive:true});
  const lock=path.join(o.out,'.continuous.lock');acquireLock(lock);
  let stopping=false,chunks=0,idleChunks=0;
  const stop=()=>{stopping=true;};
  process.on('SIGINT',stop);process.on('SIGTERM',stop);
  const heartbeat=(stage,extra={})=>{try{fs.writeFileSync(path.join(o.out,'heartbeat.json'),JSON.stringify({at:new Date(now()).toISOString(),pid:process.pid,stage,...extra},null,2));}catch{}};
  // Waits in short steps so a stop request is never held up.
  const wait=async ms=>{for(let t=0;t<ms&&!stopping;t+=1000)await sleep(Math.min(1000,ms-t));};
  try{
    while(!stopping&&chunks<o.maxChunks){
      const source=(deps.sourceIdentity||sourceIdentity)(path.resolve(__dirname,'..'));
      if(source.dirty)throw new Error('Continuous production requires a clean committed source revision');
      const free=freeGb(o.out,deps.statfs);
      if(free<o.minFreeGb){log(`Free space ${free.toFixed(1)} GB is below ${o.minFreeGb} GB; waiting.`);heartbeat('low_disk',{freeGb:free});if(o.once)break;await wait(600000);continue;}
      const t=now(),dayStart=startOfUtcDay(t),today=register.countSince(dayStart);
      let target=resumable(o.out,source.commit),opts,extra={};
      if(!target){
        if(today>=o.dailyLimit){log(`Daily limit reached (${today}/${o.dailyLimit}); waiting for the next UTC day.`);heartbeat('daily_limit',{today});if(o.once)break;await wait(dayStart+86400000-t+5000);continue;}
        const w=chunkWeights(register,o,dayStart);
        if(w.allCapped){log('Every game reached its daily limit; waiting for the next UTC day.');heartbeat('genre_limit',{capped:w.capped});if(o.once)break;await wait(dayStart+86400000-t+5000);continue;}
        const d=new Date(t).toISOString(),name=d.slice(0,10).replaceAll('-','')+'-'+d.slice(11,19).replaceAll(':','')+'-'+source.commit.slice(0,7);
        const count=Math.min(o.chunk,o.dailyLimit-today);
        opts=batch.parseArgs(['--count',String(count),'--candidates',String(o.candidates),'--profile',o.profile,'--out',path.join(o.out,name),'--script',o.script,'--voice',o.voice]);
        extra={weights:w.weights};
        log(`New chunk ${name}: ${count} videos${w.capped.length?' · at daily limit: '+w.capped.join(', '):''}${w.weights?' · weighted':''} (performance ${w.performance})`);
      }else{
        const s=target.state.settings;
        opts=batch.parseArgs(['--count',String(s.count),'--candidates',String(s.candidates),'--seed',String(s.seed),'--profile',s.profile,'--out',target.dir,
          '--script',s.script,'--voice',s.voice?.mode||'none',...(s.game?['--game',s.game]:[])]);
        log('Resuming chunk '+path.basename(target.dir));
      }
      heartbeat('producing',{chunk:path.basename(opts.out),today});
      let state;
      try{state=await run(opts,{...(deps.batchDeps||{}),register,...extra});}
      catch(e){
        idleChunks++;log('Chunk failed: '+e.message);heartbeat('error',{error:String(e.message).slice(0,300)});
        if(idleChunks>=3)throw new Error('Three chunks in a row made no videos; stopping for inspection. Last error: '+e.message);
        await wait(Math.min(1800000,60000*2**idleChunks));continue;
      }
      chunks++;
      const done=state.jobs.filter(j=>j.status==='completed').length;
      if(!o.keepRounds){const n=pruneRounds(opts.out,state);if(n)log(`Removed ${n} intermediate round folders`);}
      const counts={};for(const j of state.jobs)counts[j.status]=(counts[j.status]||0)+1;
      log(`Chunk ${path.basename(opts.out)}: ${JSON.stringify(counts)}`);
      if(state.jobs.every(j=>FINAL.includes(j.status)))idleChunks=done?0:idleChunks+1;
      else if(!stopping)idleChunks++;
      if(idleChunks>=3)throw new Error('Three chunks in a row made no videos; stopping for inspection.');
      if(o.once)break;
    }
    heartbeat('stopped',{chunks});
    return {chunks};
  }finally{
    process.removeListener('SIGINT',stop);process.removeListener('SIGTERM',stop);
    try{if(!deps.register)register.close();}finally{releaseLock(lock);}
  }
}
if(require.main===module){loadEnv();runContinuous(parseArgs(process.argv.slice(2))).then(r=>console.log(JSON.stringify(r))).catch(e=>{console.error(e.message);process.exitCode=1;});}
module.exports={parseArgs,runContinuous,resumable,pruneRounds,chunkWeights,freeGb};
