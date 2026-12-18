'use strict';
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {GameRegistry}=require('../../core/engine/registry');
const {selectMusicStyle}=require('../../core/audio/music-direction');
const {HOOKS,select,storyOptions}=require('../../core/narrative/shorts-script');
const hashJSON=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const FPS=60;
const BANDS=Object.freeze({QUICK:{min:10,max:22,deadline:18},STANDARD:{min:22,max:40,deadline:30},EXTENDED:{min:42,max:60,deadline:55}});
const MIX=['QUICK','STANDARD','EXTENDED','STANDARD','QUICK'];
const MARBLE=['multiplication_vs_speed','last_marble_standing','comeback_machine','giant_vs_swarm','gravity_vs_chaos','impossible_gate','split_vs_shield','factory_run','one_life_challenge'];
const TEMPLATES=Object.freeze({
  multi_race:'underdog_slow_composed',multi_race_premium:'underdog_slow_composed',
  mob_multiplier_rush:'mob_rush_vs_showdown',mega_plinko:'plinko_sample',sumo_arena:'sumo_sample',
  brick_breaker:'brick_sample',marble_run:'marble_run_sample',canvas_tetris:'tetris_sprint_10lines',suika_game:'suika_melon_sprint',knife_hit:'knife_target_sprint'
});
const VARIANTS=Object.freeze({
  multi_race:['underdog_slow_composed','underdog_x3_vs_plus2','scenario_standard_photofinish','scenario_standard_underdog_comeback'],
  multi_race_premium:['underdog_slow_composed','underdog_x3_vs_plus2','scenario_standard_photofinish'],
  canvas_tetris:['tetris_sprint_10lines','tetris_garbage_panic','tetris_high_gravity_rush'],
  knife_hit:['knife_target_sprint','knife_boss_reversal','knife_hazard_panic']
});
const MAX_WINDOWS=9;
function formats(){
  const manifests=GameRegistry.list(), out=[];
  // Interleave Marble Lab formats and other registered games. Expose status;
  // prototype/dev games are not promoted to certified by this batch planner.
  const generic=manifests.filter(m=>TEMPLATES[m.id]);
  for(let i=0;i<Math.max(generic.length,MARBLE.length);i++){
    if(generic[i])out.push({game:generic[i].id,label:generic[i].displayName,gameStatus:generic[i].status,experience:null});
    if(MARBLE[i])out.push({game:'marble_lab',label:'Marble Lab · '+MARBLE[i].replaceAll('_',' '),gameStatus:GameRegistry.get('marble_lab').status,experience:MARBLE[i]});
  }
  return out;
}
function schedule({count,seed,candidates,profile='MIXED',game=null}){
  if(!Number.isInteger(count)||count<1||count>90||!Number.isInteger(candidates)||candidates<1||candidates>20||
    !Number.isInteger(seed)||seed<0||seed+count*candidates*MAX_WINDOWS-1>0xffffffff||
    !(profile==='MIXED'||Object.hasOwn(BANDS,profile)))throw Error('Invalid mixed batch bounds');
  const choices=game?formats().filter(f=>f.game===game||f.experience===game):formats();
  if(!choices.length)throw Error('Unknown mixed batch game or experience');
  const offset=seed%choices.length;
  return Array.from({length:count},(_,i)=>{
    const row=choices[(offset+i)%choices.length];
    return {...row,index:i,profile:profile==='MIXED'?MIX[(i%choices.length+Math.floor(i/choices.length))%MIX.length]:profile,
      firstSeed:seed+i*candidates*MAX_WINDOWS,candidates,status:'pending'};
  });
}
function gameConfig(job,seed,profile){
  const choices=VARIANTS[job.game]||[TEMPLATES[job.game]];
  const cfg=JSON.parse(fs.readFileSync(path.join(__dirname,'../../configs',choices[seed%choices.length]+'.json'),'utf8'));
  const deadline=BANDS[profile].deadline;
  Object.assign(cfg,{id:job.game+'_'+seed,gameType:job.game,seed,fps:FPS,durationSeconds:deadline,theme:'dark_arcade',
    title:job.label.toUpperCase(),subtitle:select(HOOKS[job.game],seed)});
  delete cfg.durationProfile;delete cfg.metadata;delete cfg.expectedWinner;
  // Use the documented existing scenario knobs rather than changing physics.
  // Solo challenges gain a harder target for longer profiles, not a fake victory.
  if(job.game==='canvas_tetris')cfg.targetLines=profile==='EXTENDED'?8:profile==='STANDARD'?4:2;
  if(job.game==='suika_game'){cfg.targetTier=profile==='EXTENDED'?'watermelon':profile==='STANDARD'?'melon':'pineapple';cfg.pace=3;cfg.handicapFruits=6+(seed%3);}
  // Vary actually supported start conditions per seed across the batch.
  if(job.game==='mega_plinko')cfg.ballCount=180+(seed%5)*15;
  if(job.game==='brick_breaker')cfg.ballCount=180+(seed%5)*20;
  if(job.game==='marble_run')cfg.marbleCount=6+(seed%3);
  if(job.game==='sumo_arena')cfg.competitorCount=16+(seed%3)*8;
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
    story:storyOptions({game:job.game,events:shown.events,result:r,duration,finishTime:r.finishTime,seed}),
    audioStyle:selectMusicStyle('immersive',job.game,seed),firstAction:times[1],longestGap:gap};
}
module.exports={FPS,BANDS,MARBLE,MAX_WINDOWS,TEMPLATES,formats,schedule,gameConfig,simulate,genericCandidate,hashJSON};
