'use strict';
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {GameRegistry}=require('../../core/engine/registry');
const {selectMusicStyle}=require('../../core/audio/music-direction');
const {HOOKS,select,storyOptions}=require('../../core/narrative/shorts-script');
const {weightedSequence,formatKey}=require('../../core/analytics/genre-weights');
const hashJSON=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const FPS=60;
const BANDS=Object.freeze({QUICK:{min:10,max:22,deadline:18},STANDARD:{min:22,max:40,deadline:30},EXTENDED:{min:42,max:60,deadline:55}});
const MIX=['QUICK','STANDARD','EXTENDED','STANDARD','QUICK'];
// Each repeat cycles through all three durations. Four distinct lab matchups
// alternate with four solo/race games. Manual runs can still select specialist modes.
const ROTATION=['giant_vs_swarm','gravity_vs_chaos','multiplication_vs_speed','comeback_machine'];
const MARBLE=[...ROTATION,'last_marble_standing','impossible_gate','split_vs_shield','factory_run','one_life_challenge'];
const TEMPLATES=Object.freeze({
  multi_race:'underdog_slow_composed',mob_multiplier_rush:'mob_rush_vs_showdown',
  mega_plinko:'plinko_sample',brick_breaker:'brick_sample',suika_game:'suika_melon_sprint'
});
const RACES=['underdog_slow_composed','underdog_x3_vs_plus2','race_1v10_x3_vs_add6','race_2v2_zigzag','race_1v1_factorial_vs_x2','race_4v20_x2_vs_add12'];
const MOB_RUSH=['mob_rush_vs_showdown','mob_rush_vs_titans','mob_rush_vs_2v600','mob_rush_vs_gauntlet'];
const MAX_WINDOWS=9;
function formats(manual=false){
  const out=[];
  const games=['brick_breaker','suika_game','multi_race','mega_plinko'];
  if(manual)games.push('mob_multiplier_rush');
  const modes=manual?MARBLE:ROTATION;
  for(const [i,experience] of modes.entries()){
    const f=games[i]&&GameRegistry.get(games[i]);
    if(f)out.push({game:f.id,label:f.displayName,gameStatus:f.status,experience:null});
    out.push({game:'marble_lab',label:experience.replaceAll('_',' '),gameStatus:GameRegistry.get('marble_lab').status,experience});
  }
  return out;
}
// weights (optional): format key → weight, from performance and production
// limits, snapshotted in the batch settings. Without weights the rotation is
// the fixed round-robin.
function schedule({count,seed,candidates,profile='MIXED',game=null,weights=null}){
  if(!Number.isInteger(count)||count<1||count>90||!Number.isInteger(candidates)||candidates<1||candidates>20||
    !Number.isInteger(seed)||seed<0||seed+count*candidates*MAX_WINDOWS-1>0xffffffff||
    !(profile==='MIXED'||Object.hasOwn(BANDS,profile)))throw Error('Invalid mixed batch bounds');
  const choices=game?formats(true).filter(f=>f.game===game||f.experience===game):formats();
  if(!choices.length)throw Error('Unknown mixed batch game or experience');
  const offset=seed%choices.length;
  let pick=i=>(offset+i)%choices.length;
  if(weights){
    const w=choices.map(c=>{const v=weights[formatKey(c.game,c.experience)];return v===undefined?1:v;});
    if(!w.every(v=>Number.isFinite(v)&&v>=0)||!w.some(v=>v>0))throw Error('Invalid mixed batch weights');
    const order=weightedSequence(w,count,offset);pick=i=>order[i];
  }
  return Array.from({length:count},(_,i)=>{
    const row=choices[pick(i)];
    return {...row,index:i,profile:profile==='MIXED'?MIX[i%MIX.length]:profile,
      firstSeed:seed+i*candidates*MAX_WINDOWS,candidates,status:'pending'};
  });
}
function gameConfig(job,seed,profile){
  const choices=job.game==='multi_race'?RACES:job.game==='mob_multiplier_rush'?MOB_RUSH:[TEMPLATES[job.game]];
  // Decouple variants from the stride of 108 seeds and repeated multiples of four.
  const variant=(seed ^ (seed >>> 8) ^ (seed >>> 16)) >>> 0;
  const cfg=JSON.parse(fs.readFileSync(path.join(__dirname,'../../configs',choices[variant%choices.length]+'.json'),'utf8'));
  const deadline=BANDS[profile].deadline;
  const title=job.game==='mob_multiplier_rush'&&cfg.title?cfg.title:job.label.toUpperCase();
  Object.assign(cfg,{id:job.game+'_'+seed,gameType:job.game,seed,fps:FPS,durationSeconds:deadline,theme:'dark_arcade',
    title,subtitle:select(HOOKS[job.game],variant)});
  delete cfg.durationProfile;delete cfg.metadata;delete cfg.expectedWinner;
  // Use the documented existing scenario knobs rather than changing physics.
  // Solo challenges gain a harder target for longer profiles, not a fake victory.
  if(job.game==='suika_game'){cfg.targetTier=profile==='EXTENDED'?'watermelon':profile==='STANDARD'?'melon':'pineapple';cfg.pace=3;cfg.handicapFruits=6+(seed%3);
    cfg.targetScore={QUICK:250,STANDARD:650,EXTENDED:1300}[profile];
    cfg.theme='light_clean';
  }
  // Vary actually supported start conditions per seed across the batch.
  if(job.game==='mega_plinko')cfg.ballCount=180+(seed%5)*15;
  if(job.game==='brick_breaker'){
    // BrickBreaker triggers timeout at durationSeconds - 2.5s; give it enough
    // real time to clear all 42 bricks cleanly inside the target band.
    if(profile==='QUICK'){cfg.durationSeconds=23;cfg.ballCount=220+(seed%5)*15;}
    else if(profile==='STANDARD'){cfg.durationSeconds=40;cfg.ballCount=110+(seed%4)*15;}
    else cfg.ballCount=180+(seed%5)*20;
  }
  return cfg;
}
function simulate(config,frames,stopOnFinish=false){
  const game=GameRegistry.createGame(structuredClone(config));
  if(typeof game.setTheme==='function')game.setTheme(config.theme);
  for(let i=0;i<frames;i++){
    if(typeof game.update==='function')game.update(1/FPS);else game.step(1/FPS);
    if(stopOnFinish&&game.isFinished())break;
  }
  return {events:game.getEvents(),result:game.getResult()};
}
function genericCandidate(job,seed,profile,{min=0,max=Infinity}={}){
  const config=gameConfig(job,seed,profile),deadlineFrames=Math.round(config.durationSeconds*FPS);
  const proof=simulate(config,deadlineFrames,true),r=proof.result;
  if(!r?.isFinished||!Number.isFinite(r.finishTime)||r.finishTime<=0||r.finishTime>config.durationSeconds+.025)return null;
  // Real action and a genuine resolution; a frozen result must not fill time.
  const actions=proof.events.filter(e=>Number.isFinite(e.time)&&e.time<=r.finishTime&&e.type!=='finish');
  if(actions.length<2||actions.reduce((t,e)=>Math.min(t,e.time),Infinity)>3.5)return null;
  const frames=Math.ceil(r.finishTime*FPS-1e-7)+72,duration=frames/FPS;
  if(duration<min||duration>max||duration<8)return null;
  const shown=simulate(config,frames);
  if(!shown.result||shown.result.finishTime!==r.finishTime)return null;
  const {isFinished:a,...final}=r,{isFinished:b,...visible}=shown.result;
  if(hashJSON(final)!==hashJSON(visible))return null;
  const times=[0,...actions.map(a=>a.time).sort((a,b)=>a-b),r.finishTime];
  let gap=0;for(let i=1;i<times.length;i++)gap=Math.max(gap,times[i]-times[i-1]);
  if(gap>6)return null;
  return {kind:'generic',seed,profile,config,frameCount:frames,duration,finishTime:r.finishTime,
    fullResult:r,result:shown.result,eventHash:hashJSON(shown.events),resultHash:hashJSON(shown.result),
    story:storyOptions({game:job.game,config,events:shown.events,result:r,duration,finishTime:r.finishTime,seed}),
    audioStyle:selectMusicStyle('immersive',job.game,seed),firstAction:times[1],longestGap:gap};
}
module.exports={FPS,BANDS,MARBLE,MAX_WINDOWS,TEMPLATES,formats,schedule,gameConfig,simulate,genericCandidate,hashJSON};
