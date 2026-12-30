'use strict';
// Omnipost handoff, receipts and statistics, keyed by the permanent video ID.
//
//   npm run omnipost -- handoff [--limit 10] [--platforms youtube,instagram] [--outbox output/omnipost-outbox]
//                               [--schedule-from 2027-01-05T12:30:00+05:30 --every-hours 12] [--timezone Asia/Kolkata]
//                               [--campaign <id>] [--send]
//       Approved videos only. Runs the release checks, writes one outbox folder per video
//       and, with --send, uploads and schedules it through the Omnipost API.
//   npm run omnipost -- sync                     read platform post IDs for scheduled posts (API)
//   npm run omnipost -- receipts <file.json|csv> record posts: video_id, platform, platform_post_id, url, posted_at
//   npm run omnipost -- stats <file.json|csv> [--source name] [--captured-at ISO]
//       snapshot rows by video_id (or platform + platform_post_id): views, avg_view_duration_s,
//       avg_percentage_viewed, stayed_to_watch_pct, likes, comments, shares, subscribers_gained, impressions
//   npm run omnipost -- stats --youtube-csv <YouTube Studio export> [--captured-at ISO]
//   npm run omnipost -- stats --from-omnipost [--refresh]
//
// The API needs OMNIPOST_API_URL, OMNIPOST_API_KEY and OMNIPOST_WORKSPACE_ID in .env.
const fs=require('node:fs');
const path=require('node:path');
const {loadEnv}=require('../core/utilities/env');
const {VideoRegister}=require('../core/production/video-register');
const {preflight}=require('../core/publishing/release-checks');
const {buildHandoff,writeOutbox,OmnipostClient,platformPostFrom,metricsFromAnalytics,HANDOFF_PLATFORMS}=require('../core/publishing/omnipost');
const {YouTubeCSVImporter}=require('../core/analytics/youtube-csv-importer');

function parse(argv){
  const [command,...rest]=argv,o={command,args:[],flags:{}};
  for(let i=0;i<rest.length;i++){
    const a=rest[i];
    if(!a.startsWith('--')){o.args.push(a);continue;}
    const key=a.slice(2);
    if(['send','refresh','from-omnipost'].includes(key))o.flags[key]=true;
    else{const v=rest[++i];if(v===undefined||v.startsWith('--'))throw new Error('Missing value for '+a);o.flags[key]=v;}
  }
  return o;
}
function csvRows(text){
  const rows=[];let row=[],cell='',quoted=false;
  text=String(text).replace(/^\uFEFF/,'');
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(quoted){if(c==='"'&&text[i+1]==='"'){cell+='"';i++;}else if(c==='"')quoted=false;else cell+=c;continue;}
    if(c==='"')quoted=true;else if(c===','){row.push(cell);cell='';}
    else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(x=>x!==''))rows.push(row);row=[];cell='';}
    else cell+=c;
  }
  row.push(cell);if(row.some(x=>x!==''))rows.push(row);
  if(!rows.length)return [];
  const head=rows[0].map(h=>h.trim().toLowerCase());
  return rows.slice(1).map(r=>Object.fromEntries(head.map((h,i)=>[h,(r[i]??'').trim()])));
}
function readRows(file){
  const text=fs.readFileSync(file,'utf8');
  if(/^\s*[[{]/.test(text.replace(/^\uFEFF/,''))){const j=JSON.parse(text.replace(/^\uFEFF/,''));return Array.isArray(j)?j:j.rows||j.posts||j.metrics||[];}
  return csvRows(text);
}
const pick=(r,...keys)=>{for(const k of keys){const v=r[k]??r[k.replace(/_([a-z])/g,(_,c)=>c.toUpperCase())];if(v!==undefined&&v!=='')return v;}return null;};
function slot(from,everyHours,i){
  if(!from)return null;
  const t=Date.parse(from);if(!Number.isFinite(t))throw new Error('Invalid --schedule-from');
  const h=Number(everyHours||12);if(!(h>0))throw new Error('Invalid --every-hours');
  const d=new Date(t+i*h*3600000);
  // Keep the offset written in --schedule-from so Omnipost reads the same local time.
  const m=/([+-]\d\d:\d\d|Z)$/.exec(from);const off=m?m[1]:'Z';
  if(off==='Z')return d.toISOString();
  const sign=off[0]==='-'?-1:1,mins=sign*(+off.slice(1,3)*60+ +off.slice(4,6));
  return new Date(d.getTime()+mins*60000).toISOString().slice(0,19)+off;
}

async function handoff(reg,o,{client=null,log=console.log,check:checkFn=preflight}={}){
  const platforms=(o.flags.platforms||HANDOFF_PLATFORMS.join(',')).split(',').map(s=>s.trim()).filter(Boolean);
  const outbox=path.resolve(o.flags.outbox||process.env.OMNIPOST_OUTBOX||'output/omnipost-outbox');
  const limit=Number(o.flags.limit||50);
  if(o.flags.send&&!client)client=new OmnipostClient();
  const summary={handedOff:[],held:[],failed:[]};
  const ready=reg.list({status:'approved'}).slice(0,limit);
  for(const [i,video] of ready.entries()){
    const check=checkFn(video);
    if(!check.ok){summary.held.push({videoId:video.videoId,problems:check.problems});log(video.videoId+' held: '+check.problems.join('; '));continue;}
    const manifest=buildHandoff(video,{platforms,scheduledAt:slot(o.flags['schedule-from'],o.flags['every-hours'],i),timezone:o.flags.timezone||null,campaignId:o.flags.campaign||null});
    const box=writeOutbox(video,manifest,outbox);
    reg.markHandedOff(video.videoId,{transport:client?'omnipost_api':'omnipost_outbox',note:box.dir});
    if(!client){summary.handedOff.push({videoId:video.videoId,outbox:box.dir});log(video.videoId+' → '+box.dir);continue;}
    try{
      const results=await client.send(manifest,box.dir);
      let accepted=0;
      for(const r of results){
        if(!r.scheduled&&!r.awaitingApproval){log(`${video.videoId} ${r.platform} not scheduled: ${r.code||r.error||'unknown'}`);continue;}
        reg.recordPost(video.videoId,{platform:r.platform,transport:'omnipost_api',omnipostJobId:r.jobId||(r.approvalId?'approval:'+r.approvalId:null),
          omnipostContentId:r.contentId,idempotencyKey:r.idempotencyKey});accepted++;
      }
      if(!accepted){reg.withdrawHandoff(video.videoId,'Omnipost scheduled no platform');summary.failed.push({videoId:video.videoId,results});continue;}
      summary.handedOff.push({videoId:video.videoId,outbox:box.dir,results});log(video.videoId+' scheduled on '+results.filter(r=>r.scheduled||r.awaitingApproval).map(r=>r.platform).join(', '));
    }catch(e){reg.withdrawHandoff(video.videoId,e.message);summary.failed.push({videoId:video.videoId,error:e.message});log(video.videoId+' send failed: '+e.message);}
  }
  return summary;
}
async function sync(reg,{client=new OmnipostClient(),log=console.log}={}){
  const pending=reg.pendingPosts();
  let found=0;
  for(const p of pending){
    const s=await client.status(p.omnipost_job_id);
    const post=platformPostFrom(s,p.platform);
    if(post?.done&&post.platformPostId){reg.recordPost(p.video_id,{platform:p.platform,platformPostId:post.platformPostId,url:post.url,postedAt:post.postedAt,transport:'omnipost_api',idempotencyKey:p.idempotency_key});found++;}
    else log(`${p.video_id} ${p.platform}: ${post?.state||'no state yet'}`);
  }
  return {checked:pending.length,posted:found};
}
function receipts(reg,file){
  const out={recorded:0,errors:[]};
  for(const r of readRows(file)){
    try{
      const id=reg.resolve(String(pick(r,'video_id','videoid','id')||''));
      if(!id)throw new Error('unknown video '+pick(r,'video_id','videoid','id'));
      const platform=String(pick(r,'platform')||'').toLowerCase();
      reg.recordPost(id,{platform,platformPostId:pick(r,'platform_post_id','post_id'),url:pick(r,'url'),postedAt:pick(r,'posted_at'),
        transport:'receipt',idempotencyKey:pick(r,'idempotency_key')||id+':'+platform});
      out.recorded++;
    }catch(e){out.errors.push(e.message);}
  }
  return out;
}
function stats(reg,o,{client=null}={}){
  const capturedAt=o.flags['captured-at']||new Date().toISOString();
  const out={recorded:0,duplicates:0,unmatched:[],errors:[]};
  const put=(videoId,platform,platformPostId,values,source)=>{
    try{if(reg.recordMetrics({videoId,platform,platformPostId,capturedAt:values.capturedAt||capturedAt,source,...values}))out.recorded++;else out.duplicates++;}
    catch(e){out.errors.push(videoId+': '+e.message);}
  };
  if(o.flags['youtube-csv']){
    // YouTube Studio rows carry the YouTube video ID; the register maps it to ours.
    for(const r of new YouTubeCSVImporter().importFile(o.flags['youtube-csv'])){
      const id=reg.videoForPost('youtube',r.videoId);
      if(!id){out.unmatched.push(r.videoId);continue;}
      const m=r.metrics;
      put(id,'youtube',r.videoId,{views:m.views,avgViewDurationSec:m.avgViewDurationSec,avgPercentageViewed:m.avgPercentageViewed*100,
        stayedToWatchPct:m.stayedToWatch*100,likes:m.likes,comments:m.comments,shares:m.shares,subscribersGained:m.subscribersGained,impressions:m.shownInFeed},'youtube_studio_csv');
    }
    return out;
  }
  if(o.flags['from-omnipost'])return (async()=>{
    const res=await (client||new OmnipostClient()).analytics({refresh:o.flags.refresh===true});
    for(const g of metricsFromAnalytics(res)){
      if(!reg.get(g.videoId)){out.unmatched.push(g.videoId);continue;}
      if(g.metric!=='views'){out.errors.push(g.videoId+': Omnipost returned '+g.metric+', not views');continue;}
      put(g.videoId,'other',null,{views:g.total},'omnipost_analytics_all_platforms');
    }
    return out;
  })();
  if(!o.args[0])throw new Error('stats needs a file, --youtube-csv or --from-omnipost');
  for(const r of readRows(o.args[0])){
    const platform=String(pick(r,'platform')||'').toLowerCase(),postId=pick(r,'platform_post_id','post_id');
    const id=reg.resolve(String(pick(r,'video_id','videoid')||''))||(platform&&postId?reg.videoForPost(platform,postId):null);
    if(!id){out.unmatched.push(pick(r,'video_id','videoid')||postId);continue;}
    const num=k=>{const v=pick(r,k);return v===null?null:Number(String(v).replace(/[%,]/g,''));};
    put(id,platform||'other',postId,{capturedAt:pick(r,'captured_at'),views:num('views'),avgViewDurationSec:num('avg_view_duration_s'),
      avgPercentageViewed:num('avg_percentage_viewed'),stayedToWatchPct:num('stayed_to_watch_pct'),likes:num('likes'),comments:num('comments'),
      shares:num('shares'),subscribersGained:num('subscribers_gained'),impressions:num('impressions')},o.flags.source||'import');
  }
  return out;
}
async function main(argv=process.argv.slice(2),deps={}){
  const o=parse(argv),reg=deps.register||new VideoRegister();
  try{
    switch(o.command){
      case 'handoff':return await handoff(reg,o,deps);
      case 'sync':return await sync(reg,deps);
      case 'receipts':if(!o.args[0])throw new Error('receipts needs a file');return receipts(reg,o.args[0]);
      case 'stats':return await stats(reg,o,deps);
      default:throw new Error('Commands: handoff, sync, receipts, stats');
    }
  }finally{if(!deps.register)reg.close();}
}
if(require.main===module){loadEnv();main().then(r=>console.log(JSON.stringify(r,null,2))).catch(e=>{console.error(e.message);process.exitCode=1;});}
module.exports={main,parse,csvRows,slot,handoff,receipts,stats,sync};
