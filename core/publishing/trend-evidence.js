'use strict';
// Optional, quota-bounded discovery of *observed* relevant hashtags on recent popular search results.
// This is neither a platform-wide trend ranking nor Instagram trend evidence.
const fs=require('node:fs'),path=require('node:path');
const {TAGS}=require('./publishing-direction');
const QUERY='marble race physics simulation';
const DAY=86400000;
function observations(items){
  const tags=new Map();
  for(const item of (Array.isArray(items)?items:[]).slice(0,50)){
    const id=item.id?.videoId, text=String(item.snippet?.title||'')+' '+String(item.snippet?.description||'');
    if(!/^[A-Za-z0-9_-]{11}$/.test(id||'')||!/marble|physics|ball race/i.test(text))continue;
    for(const match of text.matchAll(/#([a-z0-9_]{2,40})\b/gi)){
      const tag=match[1].toLowerCase();if(!TAGS.includes(tag))continue;
      if(!tags.has(tag))tags.set(tag,new Set());tags.get(tag).add(id);
    }
  }
  return [...tags].map(([tag,ids])=>({tag,videoIds:[...ids].sort()}))
    .filter(t=>t.videoIds.length>=2).sort((a,b)=>b.videoIds.length-a.videoIds.length||a.tag.localeCompare(b.tag));
}
function validSnapshot(value,region,now){
  if(!value||value.region!==region||value.source!=='youtube_data_api_recent_search'||!Number.isFinite(Date.parse(value.observedAt))||
    Date.parse(value.observedAt)>now||now-Date.parse(value.observedAt)>=DAY||!Array.isArray(value.tags))return null;
  const tags=value.tags.filter(t=>TAGS.includes(t.tag)&&Array.isArray(t.videoIds)&&new Set(t.videoIds).size>=2&&t.videoIds.every(id=>/^[A-Za-z0-9_-]{11}$/.test(id)));
  return {...value,tags};
}
async function loadTrendSnapshot({dataDir=process.env.DATA_DIR||path.resolve(__dirname,'../../data'),
  key=process.env.YOUTUBE_TRENDS_API_KEY,region=process.env.TREND_REGION||'IN',now=Date.now(),request=fetch}={}){
  if(!/^[A-Z]{2}$/.test(region))throw new Error('Invalid TREND_REGION');
  const file=path.join(dataDir,'youtube-trends-'+region+'.json');
  try{const cached=validSnapshot(JSON.parse(fs.readFileSync(file,'utf8')),region,now);if(cached)return cached;}catch{}
  if(!key)return null;
  fs.mkdirSync(dataDir,{recursive:true});
  const lock=path.join(dataDir,'youtube-trends-'+region+'.lock');
  let fd;try{fd=fs.openSync(lock,'wx');}catch(e){if(e.code==='EEXIST')return null;throw e;}
  const save=value=>{
    const tmp=file+'.'+process.pid+'.tmp';
    try{fs.writeFileSync(tmp,JSON.stringify(value,null,2)+'\n');fs.renameSync(tmp,file);}
    finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
  };
  try{
    // Recheck after acquiring the cross-process refresh lock.
    try{const cached=validSnapshot(JSON.parse(fs.readFileSync(file,'utf8')),region,now);if(cached)return cached;}catch{}
    const base={source:'youtube_data_api_recent_search',region,observedAt:new Date(now).toISOString(),query:QUERY,tags:[]};
    // Persist an empty attempt before network I/O. Crash or quota failure cannot cause a retry storm.
    save(base);
    const params=new URLSearchParams({part:'snippet',type:'video',q:QUERY,order:'viewCount',regionCode:region,
      publishedAfter:new Date(now-7*DAY).toISOString(),maxResults:'50',safeSearch:'strict',videoDuration:'short'});
    const response=await request('https://youtube.googleapis.com/youtube/v3/search?'+params.toString(),
      {headers:{'x-goog-api-key':key},signal:AbortSignal.timeout(12000)});
    if(!response.ok)return base;
    // Bound provider response size without logging the key or raw provider data.
    let length=0;const parts=[];
    for await(const chunk of response.body){length+=chunk.length;if(length>1024*1024)throw new Error('Trend response too large');parts.push(chunk);}
    const value={...base,tags:observations(JSON.parse(Buffer.concat(parts).toString('utf8')).items)};
    save(value);return value;
  }catch{return null;}
  finally{fs.closeSync(fd);fs.unlinkSync(lock);}
}
module.exports={observations,validSnapshot,loadTrendSnapshot};
