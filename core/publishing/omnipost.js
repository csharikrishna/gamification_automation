'use strict';
// Omnipost handoff. Two transports share one manifest:
//
//   outbox  a folder per video: <ID>.mp4, <ID>.jpg, <ID>.srt, handoff.json, SHA256SUMS.
//           Always available; Omnipost (or a person) picks it up.
//   api     Omnipost's documented agent API (docs/API_CONTRACT.md and
//           integration-kit/omnipost.js in the Omnipost repository):
//             POST /api/v2/media/stage          multipart upload, returns the media URL
//             POST /api/v2/agent/execute        tool schedule_distribution / get_publishing_status /
//                                               get_distribution_analytics
//           Headers: Authorization: Bearer <OMNIPOST_API_KEY>, x-api-key, x-workspace-id.
//
// One schedule call per platform, each with idempotencyKey <videoId>:<platform>,
// so a retry never posts twice and every receipt maps to one platform post.
// The video ID and genre travel as Omnipost labels, which its analytics can
// group by (groupBy=burstpointVideoId).
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');

const SCHEMA='burstpoint.omnipost.handoff/v1';
const HANDOFF_PLATFORMS=Object.freeze(['youtube','instagram']);
const sha=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const idempotencyKey=(videoId,platform)=>videoId+':'+platform;

function labelsFor(video){
  const g=video.genre||{};
  return {burstpointVideoId:video.videoId,concept:g.key,topic:g.game,format:g.format,series:g.mode,hook:g.hookStyle,
    generator:'burstpoint',game:g.game,mode:g.mode,durationProfile:g.durationProfile,durationBand:g.durationBand,rounds:g.rounds,
    musicStyle:g.musicStyle,finishType:g.finishType,productionPath:g.path};
}
function postsFor(video,platforms){
  const kit=video.kit,yt=kit.youtube,ig=kit.instagram;
  return platforms.map(platform=>{
    if(!HANDOFF_PLATFORMS.includes(platform))throw new Error('No handoff text for platform '+platform);
    const base={platform,idempotencyKey:idempotencyKey(video.videoId,platform)};
    if(platform==='youtube')return {...base,title:yt.title,description:yt.description,caption:yt.description,tags:yt.tags||[],hashtags:yt.hashtags||[],
      categoryId:yt.categoryId,madeForKids:yt.madeForKids===true,containsSyntheticMedia:yt.containsSyntheticMedia===true,pinnedCommentSuggestion:yt.pinnedComment||null};
    return {...base,title:kit.hook||yt.title,caption:ig.caption,hashtags:ig.hashtags||[],firstCommentSuggestion:ig.firstComment||null};
  });
}
// video: a releasable register row (approved). Throws on anything else.
function buildHandoff(video,{platforms=HANDOFF_PLATFORMS,scheduledAt=null,timezone=null,campaignId=null,now=new Date()}={}){
  if(video.audioReview?.status!=='LISTENED_APPROVED')throw new Error('Handoff refused: audio not approved for '+video.videoId);
  const f=video.files,at=n=>path.join(f.dir,n);
  const media={video:{file:f.video,sha256:video.fileSha256,bytes:fs.statSync(at(f.video)).size,mimeType:'video/mp4',durationSeconds:video.durationSeconds}};
  if(f.cover)media.cover={file:f.cover,sha256:sha(at(f.cover)),mimeType:'image/jpeg'};
  if(f.captions)media.captions={file:f.captions,sha256:sha(at(f.captions)),mimeType:'application/x-subrip'};
  return {schema:SCHEMA,videoId:video.videoId,createdAt:now.toISOString(),media,labels:labelsFor(video),genre:video.genre,
    contentFingerprint:video.contentFingerprint,posts:postsFor(video,platforms),scheduledAt,timezone,campaignId,
    review:{audio:video.audioReview.status,reviewer:video.audioReview.reviewer,reviewedAt:new Date(video.audioReview.reviewedAt).toISOString()}};
}
// Writes the package atomically: a temporary folder renamed into place.
function writeOutbox(video,manifest,outbox){
  const final=path.join(outbox,video.videoId);
  if(fs.existsSync(path.join(final,'handoff.json')))return {dir:final,existing:true};
  fs.mkdirSync(outbox,{recursive:true});
  const tmp=fs.mkdtempSync(path.join(outbox,'.'+video.videoId+'-'));
  try{
    const sums=[];
    for(const m of Object.values(manifest.media)){
      const src=path.join(video.files.dir,m.file),dst=path.join(tmp,m.file);
      try{fs.linkSync(src,dst);}catch{fs.copyFileSync(src,dst);}
      if(sha(dst)!==m.sha256)throw new Error('Outbox copy differs for '+m.file);
      sums.push(m.sha256+'  '+m.file);
    }
    fs.writeFileSync(path.join(tmp,'handoff.json'),JSON.stringify(manifest,null,2)+'\n');
    fs.writeFileSync(path.join(tmp,'SHA256SUMS'),sums.join('\n')+'\n');
    if(fs.existsSync(final))fs.rmSync(final,{recursive:true,force:true});
    fs.renameSync(tmp,final);
    return {dir:final,existing:false};
  }catch(e){fs.rmSync(tmp,{recursive:true,force:true});throw e;}
}

class OmnipostClient{
  constructor({apiUrl=process.env.OMNIPOST_API_URL,apiKey=process.env.OMNIPOST_API_KEY,workspaceId=process.env.OMNIPOST_WORKSPACE_ID,fetchImpl=globalThis.fetch,timeoutMs=60000}={}){
    if(!apiUrl||!apiKey||!workspaceId)throw new Error('Omnipost API needs OMNIPOST_API_URL, OMNIPOST_API_KEY and OMNIPOST_WORKSPACE_ID');
    const url=new URL(apiUrl);
    if(url.protocol!=='https:'&&!['localhost','127.0.0.1','::1'].includes(url.hostname))throw new Error('Omnipost API must use https');
    this.apiUrl=apiUrl.replace(/\/+$/,'');this.apiKey=apiKey;this.workspaceId=workspaceId;this.fetch=fetchImpl;this.timeoutMs=timeoutMs;
  }
  static configured(env=process.env){return !!(env.OMNIPOST_API_URL&&env.OMNIPOST_API_KEY&&env.OMNIPOST_WORKSPACE_ID);}
  headers(json=true){return {...(json?{'Content-Type':'application/json'}:{}),Authorization:'Bearer '+this.apiKey,'x-api-key':this.apiKey,'x-workspace-id':this.workspaceId};}
  async execute(tool,args){
    const res=await this.fetch(this.apiUrl+'/api/v2/agent/execute',{method:'POST',headers:this.headers(),
      body:JSON.stringify({tool,arguments:args,workspaceId:this.workspaceId}),signal:AbortSignal.timeout(this.timeoutMs)});
    const json=await res.json().catch(()=>({}));
    if(!res.ok||json.success===false)throw new Error(`Omnipost ${tool} failed (${res.status}): ${json.error?.message||json.error||json.message||'no detail'}`);
    return json.result!==undefined?json.result:(json.data||json);
  }
  async stageMedia(file,title){
    const form=new FormData();
    const blob=await fs.openAsBlob(file,{type:file.endsWith('.jpg')?'image/jpeg':'video/mp4'});
    form.append('file',blob,path.basename(file));form.append('title',title);form.append('workspaceId',this.workspaceId);
    const res=await this.fetch(this.apiUrl+'/api/v2/media/stage',{method:'POST',headers:this.headers(false),body:form,signal:AbortSignal.timeout(Math.max(this.timeoutMs,300000))});
    const json=await res.json().catch(()=>({}));
    if(!res.ok)throw new Error(`Omnipost media upload failed (${res.status})`);
    const url=json.media?.url||json.url||json.publicMediaUrl||json.public_media_url||json.post?.mediaUrl||json.path;
    if(!url)throw new Error('Omnipost media upload returned no media URL');
    return url;
  }
  // Stages the files once, then schedules each platform under its own idempotency key.
  async send(manifest,dir){
    const mediaUrl=await this.stageMedia(path.join(dir,manifest.media.video.file),manifest.videoId);
    const thumbnailUrl=manifest.media.cover?await this.stageMedia(path.join(dir,manifest.media.cover.file),manifest.videoId+' cover'):null;
    const results=[];
    for(const post of manifest.posts){
      const args={platforms:[post.platform],title:post.title,caption:post.caption,mediaUrl,labels:manifest.labels,idempotencyKey:post.idempotencyKey,
        ...(post.platform==='youtube'?{description:post.description,tags:post.tags,madeForKids:post.madeForKids,...(thumbnailUrl?{thumbnailUrl}:{})}:{}),
        ...(post.hashtags?.length?{hashtags:post.hashtags}:{}),...(manifest.scheduledAt?{scheduledTime:manifest.scheduledAt}:{}),
        ...(manifest.timezone?{timezone:manifest.timezone}:{}),...(manifest.campaignId?{campaignId:manifest.campaignId}:{})};
      const r=await this.execute('schedule_distribution',args);
      results.push({platform:post.platform,idempotencyKey:post.idempotencyKey,scheduled:r.scheduled===true,awaitingApproval:r.awaitingApproval===true,
        jobId:r.jobId||null,contentId:r.contentId||null,approvalId:r.approvalId||null,code:r.code||null,error:r.error||null});
    }
    return results;
  }
  status(jobId){return this.execute('get_publishing_status',{jobId});}
  analytics({platform=null,refresh=false}={}){return this.execute('get_distribution_analytics',{groupBy:'burstpointVideoId',metric:'views',...(platform?{platform}:{}),...(refresh?{refresh:true}:{})});}
}
// Omnipost's job status gives each platform's state in job.platformStates. The
// platform post ID field is read from the common names; a status without one
// leaves the post recorded with its Omnipost job ID until a later sync.
function platformPostFrom(status,platform){
  const job=status?.job||status||{},state=job.platformStates?.[platform]||(job.results||[]).find(r=>r?.platform===platform)||null;
  if(!state)return null;
  const done=['completed','published','success','posted'].includes(String(state.state||state.status||'').toLowerCase());
  const id=state.platformPostId||state.platform_post_id||state.postId||state.post_id||state.externalId||state.external_id||state.videoId||state.mediaId||state.id||null;
  const url=state.url||state.postUrl||state.permalink||null;
  return {done,platformPostId:id?String(id):null,url,postedAt:state.publishedAt||state.completedAt||state.postedAt||null,state:state.state||state.status||null};
}
// contentBreakdown groups from get_distribution_analytics groupBy=burstpointVideoId.
function metricsFromAnalytics(result){
  const groups=result?.contentBreakdown?.groups||result?.contentBreakdown||[];
  return (Array.isArray(groups)?groups:[]).map(g=>({videoId:String(g.label??g.value??g.key??g.group??''),posts:g.posts??null,measuredPosts:g.measuredPosts??null,
    total:Number(g.total),metric:result?.contentBreakdown?.metric||result?.metric||'views'})).filter(g=>/^BP-/.test(g.videoId)&&Number.isFinite(g.total));
}
module.exports={SCHEMA,HANDOFF_PLATFORMS,buildHandoff,writeOutbox,OmnipostClient,platformPostFrom,metricsFromAnalytics,labelsFor,idempotencyKey};
