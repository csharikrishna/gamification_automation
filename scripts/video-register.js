'use strict';
// The permanent video register, from the command line.
//
//   npm run video -- list [--status awaiting_review] [--limit 50]
//   npm run video -- show <video-id or legacy id>
//   npm run video -- pending                       videos waiting for a person to listen
//   npm run video -- review <id> --approve --listened --reviewer "Name" [--note "..."]
//   npm run video -- review <id> --reject --reviewer "Name" [--listened] --note "why"
//   npm run video -- stats
//   npm run video -- backfill <folder> [--stamp]   register videos made before IDs existed
//
// review is the only way a video becomes releasable. Run it only after
// listening to the whole video with its final audio.
const fs=require('node:fs');
const path=require('node:path');
const {loadEnv}=require('../core/utilities/env');
const {VideoRegister}=require('../core/production/video-register');
const {contentFingerprint,isVideoId}=require('../core/production/video-identity');
const {genreFor}=require('../core/production/genre-taxonomy');
const {stampVideo}=require('../core/production/video-stamp');
const {withVideoIdentity}=require('../core/publishing/post-kit');
const {createHash}=require('node:crypto');

function parse(argv){
  const [command,...rest]=argv,o={command,args:[],flags:{}};
  for(let i=0;i<rest.length;i++){
    const a=rest[i];
    if(!a.startsWith('--')){o.args.push(a);continue;}
    const key=a.slice(2);
    if(['approve','reject','listened','stamp','json'].includes(key))o.flags[key]=true;
    else{const v=rest[++i];if(v===undefined||v.startsWith('--'))throw new Error('Missing value for '+a);o.flags[key]=v;}
  }
  return o;
}
const sha=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const where=v=>v.files?.dir&&v.files.video?path.join(v.files.dir,v.files.video):'(location not recorded)';
function line(v){return [v.videoId,v.status.padEnd(15),(v.genre?.key||v.game).padEnd(48),v.audioReview.status].join('  ');}

// Videos made before IDs existed: read every *_index.json under a folder and
// register each entry under a new permanent ID, with its old ID as an alias.
function backfill(reg,root,{stamp=false}={}){
  const found=[];
  const walk=d=>{for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);
    if(e.isDirectory()&&!e.name.startsWith('.'))walk(p);else if(e.isFile()&&e.name.endsWith('_index.json'))found.push(p);}};
  walk(path.resolve(root));
  const out={registered:0,skipped:0,known:0,errors:[]};
  for(const indexFile of found){
    let index;try{index=JSON.parse(fs.readFileSync(indexFile,'utf8'));}catch(e){out.errors.push(indexFile+': '+e.message);continue;}
    for(const e of index.entries||[]){
      try{
        if(isVideoId(e.id)||reg.resolve(e.id)){out.known++;continue;}
        const kitFile=path.join(path.dirname(indexFile),e.files?.metadata||'');
        const kit=fs.existsSync(kitFile)&&e.files?.metadata?JSON.parse(fs.readFileSync(kitFile,'utf8')):null;
        const video=path.join(path.dirname(indexFile),e.files?.video||'');
        if(!kit||!e.files?.video||!fs.existsSync(video)){out.skipped++;continue;}
        const ci=kit.creativeIdentity||{};
        const game=kit.game==='multiplying_ball_race'?'multi_race':kit.game;
        const mode=game==='marble_lab'?(ci.experience&&ci.experience!=='arena'?ci.experience:ci.mode):null;
        const seeds=Array.isArray(ci.seeds)?ci.seeds:Number.isInteger(ci.seed)?[ci.seed]:[];
        const genre=genreFor({game,mode,durationProfile:kit.durationProfile||'FIXED',durationSeconds:kit.durationSeconds,roundCount:kit.roundCount||1,
          hookStyle:['simple_competition','unexpected_mechanics','direct_prediction'].includes(ci.openingHook)?ci.openingHook:'none',
          musicStyle:String(kit.audio?.style||'auto').replace(/[^a-z0-9_+-]/g,'_').slice(0,64)||'auto',winCondition:null,path:'legacy_import'});
        const id=reg.mint({game,mode,path:'legacy_import',sourceCommit:ci.sourceCommit||null});
        reg.addAlias(e.id,id);
        const fingerprint=contentFingerprint({game,mode,rounds:(seeds.length?seeds:[-1]).map((s,i)=>({seed:s,
          setupHash:createHash('sha256').update(JSON.stringify([kit.hook,kit.teams,i])).digest('hex'),
          resultHash:createHash('sha256').update(JSON.stringify(kit.result?.rounds?.[i]??kit.result??null)).digest('hex')}))});
        try{reg.plan(id,{fingerprint,seeds,genre,hook:kit.hook||null,claimSeeds:seeds.length>0});}
        catch(err){if(err.code==='DUPLICATE_CONTENT'||err.code==='DUPLICATE_SEED'){reg.abandon(id,'legacy duplicate: '+err.message);out.skipped++;continue;}throw err;}
        let file=video,stamped=false;
        if(stamp){file=path.join(path.dirname(video),id+'.mp4');stampVideo(video,file,id);stamped=true;}
        const merged=withVideoIdentity(kit,{videoId:id,genre,contentFingerprint:fingerprint});merged.legacyId=e.id;
        reg.finalize(id,{dir:path.dirname(file),files:{video:path.basename(file),metadata:path.basename(kitFile)},fileSha256:sha(file),kit:merged,
          durationSeconds:kit.durationSeconds,integratedLufs:kit.audio?.integratedLufs??null,truePeakDbtp:kit.audio?.truePeakDbtp??null,stamped});
        out.registered++;
      }catch(err){out.errors.push((e.id||'?')+': '+err.message);}
    }
  }
  return out;
}
function main(argv=process.argv.slice(2),{register}={}){
  const o=parse(argv);
  const reg=register||new VideoRegister();
  try{
    switch(o.command){
      case 'list':{for(const v of reg.list({status:o.flags.status||null,limit:Number(o.flags.limit||1000)}))console.log(line(v));return;}
      case 'pending':{const rows=reg.list({status:'awaiting_review'});
        if(!rows.length)return console.log('No videos are waiting for review.');
        for(const v of rows)console.log(line(v)+'\n    '+where(v));
        console.log('\nListen to each file in full, then run: npm run video -- review <id> --approve --listened --reviewer "Your name"');return;}
      case 'show':{const v=reg.get(o.args[0]||'');if(!v)throw new Error('Unknown video '+o.args[0]);
        console.log(JSON.stringify({...v,kit:undefined,file:where(v),posts:reg.posts(v.videoId),events:reg.events(v.videoId)},null,2));return;}
      case 'review':{
        const id=reg.resolve(o.args[0]||'');if(!id)throw new Error('Unknown video '+o.args[0]);
        if(!!o.flags.approve===!!o.flags.reject)throw new Error('Pass exactly one of --approve or --reject');
        const v=reg.review(id,{decision:o.flags.approve?'approved':'rejected',reviewer:o.flags.reviewer,listened:o.flags.listened===true,note:o.flags.note||null});
        console.log(line(v));return;}
      case 'stats':{console.log(JSON.stringify(reg.stats(),null,2));return;}
      case 'backfill':{if(!o.args[0])throw new Error('backfill needs a folder');console.log(JSON.stringify(backfill(reg,o.args[0],{stamp:o.flags.stamp===true}),null,2));return;}
      default:throw new Error('Commands: list, pending, show, review, stats, backfill');
    }
  }finally{if(!register)reg.close();}
}
if(require.main===module){loadEnv();try{main();}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={main,parse,backfill};
