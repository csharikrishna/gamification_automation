'use strict';
// Permanent video identity, shared by every production path.
//
//   BP-20261230-143015-ML-GVS-7Q3K9X
//   │  │        │      │  │   └ 6 random Crockford base32 characters (no I, L, O, U)
//   │  │        │      │  └ mode code (STD for games with one mode)
//   │  │        │      └ game code
//   │  │        └ UTC time the ID was minted (HHMMSS)
//   │  └ UTC date the ID was minted (YYYYMMDD)
//   └ Burstpoint
//
// IDs sort by mint time as plain strings, are readable in a file list, and are
// minted once per piece of content. The register enforces uniqueness.
// This module does not touch simulation state; random bytes come from node:crypto.
const {randomBytes,createHash}=require('node:crypto');

const GAME_CODES=Object.freeze({marble_lab:'ML',brick_breaker:'BB',suika_game:'SG',multi_race:'MR',mega_plinko:'MP',mob_multiplier_rush:'MM'});
const MODE_CODES=Object.freeze({
  giant_vs_swarm:'GVS',gravity_vs_chaos:'GVC',multiplication_vs_speed:'MVS',comeback_machine:'CBM',
  last_marble_standing:'LMS',impossible_gate:'IGT',split_vs_shield:'SVS',factory_run:'FRN',one_life_challenge:'OLC'
});
const CROCKFORD='0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const ID_PATTERN=/^BP-(\d{8})-(\d{6})-([A-Z]{2})-([A-Z]{3})-([0-9A-HJKMNP-TV-Z]{6})$/;
const FINGERPRINT_PATTERN=/^bpfp1:[0-9a-f]{64}$/;

function gameCode(game){
  const code=GAME_CODES[game];
  if(!code)throw new Error('No video ID code for game '+game);
  return code;
}
// Single-mode games use STD. Marble Lab modes have fixed codes so that a new
// mode fails loudly instead of silently sharing a code with another mode.
function modeCode(game,mode){
  if(game!=='marble_lab')return 'STD';
  const code=MODE_CODES[mode];
  if(!code)throw new Error('No video ID code for Marble Lab mode '+mode);
  return code;
}
function suffix(random=randomBytes){
  const bytes=random(6);
  let out='';
  for(let i=0;i<6;i++)out+=CROCKFORD[bytes[i]&31];
  return out;
}
function mintVideoId({game,mode=null,now=new Date(),random=randomBytes}={}){
  if(!(now instanceof Date)||!Number.isFinite(now.getTime()))throw new Error('Invalid video ID time');
  const iso=now.toISOString();
  const date=iso.slice(0,10).replaceAll('-',''),time=iso.slice(11,19).replaceAll(':','');
  return ['BP',date,time,gameCode(game),modeCode(game,mode),suffix(random)].join('-');
}
function isVideoId(value){return typeof value==='string'&&ID_PATTERN.test(value);}
function parseVideoId(id){
  const m=ID_PATTERN.exec(String(id));
  if(!m)throw new Error('Invalid video ID '+id);
  const [,date,time,gc,mc,rand]=m;
  const mintedAt=`${date.slice(0,4)}-${date.slice(4,6)}-${date.slice(6)}T${time.slice(0,2)}:${time.slice(2,4)}:${time.slice(4)}Z`;
  if(!Number.isFinite(Date.parse(mintedAt)))throw new Error('Invalid video ID time '+id);
  const game=Object.keys(GAME_CODES).find(k=>GAME_CODES[k]===gc)||null;
  const mode=mc==='STD'?null:Object.keys(MODE_CODES).find(k=>MODE_CODES[k]===mc)||null;
  return {id,mintedAt,gameCode:gc,modeCode:mc,game,mode,suffix:rand};
}
const sha=v=>createHash('sha256').update(typeof v==='string'?v:JSON.stringify(v)).digest('hex');
// What the viewer actually sees, independent of the ID, the commit and the
// output file bytes: the game, the mode and each round's setup and outcome.
// Two renders of the same rounds share a fingerprint; a different seed or a
// different result never does.
function contentFingerprint({game,mode=null,rounds}){
  if(!GAME_CODES[game]||!Array.isArray(rounds)||!rounds.length)throw new Error('Invalid content fingerprint input');
  const parts=rounds.map(r=>{
    if(!Number.isInteger(r?.seed)||typeof r.resultHash!=='string'||!r.resultHash)throw new Error('Invalid fingerprint round');
    return [r.seed,r.setupHash||null,r.resultHash];
  });
  return 'bpfp1:'+sha(['burstpoint-content-v1',game,mode||null,parts]);
}
module.exports={GAME_CODES,MODE_CODES,ID_PATTERN,FINGERPRINT_PATTERN,mintVideoId,isVideoId,parseVideoId,contentFingerprint,gameCode,modeCode};
