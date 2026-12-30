'use strict';
// One fixed set of genre labels for every video, so "which kind of video keeps
// viewers" is a single GROUP BY. Every label has a closed vocabulary; an
// unknown value is an error, never a silent new category.
const {GAME_CODES,MODE_CODES}=require('./video-identity');

const SCHEMA='burstpoint.genre/v1';
// How the video is framed for the viewer.
const FORMATS=Object.freeze({marble_lab:'head_to_head',multi_race:'head_to_head',mob_multiplier_rush:'head_to_head',
  brick_breaker:'solo_challenge',suika_game:'solo_challenge',mega_plinko:'solo_challenge'});
// What ends the video. Marble Lab takes it from the planned rules; the other
// games have one finish rule each.
const GAME_FINISH=Object.freeze({brick_breaker:'wall_demolition',suika_game:'target_score',mega_plinko:'pocket_target',
  multi_race:'first_to_finish',mob_multiplier_rush:'army_clash'});
const MARBLE_FINISH=Object.freeze({most_laps:'target_laps',barrier_damage:'target_damage',last_standing:'last_standing',
  first_to_finish:'first_to_finish',highest_count:'highest_count',score_threshold:'score_threshold'});
// unrecorded: a Marble Lab video planned before rounds carried their win condition.
const FINISH_TYPES=Object.freeze([...new Set([...Object.values(GAME_FINISH),...Object.values(MARBLE_FINISH),'unrecorded'])]);
const DURATION_PROFILES=Object.freeze(['QUICK','STANDARD','EXTENDED','FIXED']);
const HOOK_STYLES=Object.freeze(['simple_competition','unexpected_mechanics','direct_prediction','scripted','none']);
const PATHS=Object.freeze(['mixed_batch','marble_batch','production_worker','legacy_import']);

function durationBand(seconds){
  if(!Number.isFinite(seconds)||seconds<=0)throw new Error('Invalid genre duration');
  return seconds<22?'s10_22':seconds<=40?'s22_40':seconds<=60?'s42_60':'s60_plus';
}
function finishTypeFor(game,winCondition){
  if(game==='marble_lab'){
    if(winCondition==null)return 'unrecorded';
    const t=MARBLE_FINISH[winCondition];
    if(!t)throw new Error('Unknown Marble Lab win condition '+winCondition);
    return t;
  }
  const t=GAME_FINISH[game];
  if(!t)throw new Error('Unknown finish type for game '+game);
  return t;
}
function genreFor({game,mode=null,durationProfile,durationSeconds,roundCount=1,hookStyle='none',musicStyle,winCondition=null,path}){
  if(!GAME_CODES[game])throw new Error('Unknown genre game '+game);
  if(game==='marble_lab'&&!MODE_CODES[mode])throw new Error('Unknown genre mode '+mode);
  if(!DURATION_PROFILES.includes(durationProfile))throw new Error('Unknown duration profile '+durationProfile);
  if(!HOOK_STYLES.includes(hookStyle))throw new Error('Unknown hook style '+hookStyle);
  if(!PATHS.includes(path))throw new Error('Unknown production path '+path);
  if(!Number.isInteger(roundCount)||roundCount<1)throw new Error('Invalid round count');
  if(typeof musicStyle!=='string'||!/^[a-z0-9_+-]{1,64}$/.test(musicStyle))throw new Error('Invalid music style');
  const resolvedMode=game==='marble_lab'?mode:'standard';
  const finishType=finishTypeFor(game,winCondition);
  return {schema:SCHEMA,game,mode:resolvedMode,format:FORMATS[game],durationProfile,durationBand:durationBand(durationSeconds),
    roundCount,rounds:roundCount>1?'multi':'single',hookStyle,musicStyle,finishType,path,
    key:[game,resolvedMode,durationProfile,finishType].join('/')};
}
// Columns the register stores and the dashboard groups by.
const DIMENSIONS=Object.freeze(['game','mode','format','durationProfile','durationBand','rounds','hookStyle','musicStyle','finishType','path','key']);
module.exports={SCHEMA,DIMENSIONS,FORMATS,FINISH_TYPES,DURATION_PROFILES,HOOK_STYLES,PATHS,genreFor,durationBand,finishTypeFor};
