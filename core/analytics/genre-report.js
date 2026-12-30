'use strict';
// Genre performance from the video register: for every genre label, how the
// videos with each value perform on views and retention. Uses each post's
// latest metrics snapshot only; never invents a number for an unmeasured video.
const {DIMENSIONS}=require('../production/genre-taxonomy');

const MIN_SAMPLES=3;
const median=a=>{if(!a.length)return null;const s=[...a].sort((x,y)=>x-y),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2;};
const mean=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
// Views-weighted mean of a per-platform rate, ignoring platforms without it.
function weighted(rows,key){
  const r=rows.filter(m=>Number.isFinite(m[key]));if(!r.length)return null;
  const w=r.reduce((n,m)=>n+(m.views||0),0);
  return w>0?r.reduce((n,m)=>n+m[key]*(m.views||0),0)/w:mean(r.map(m=>m[key]));
}
// One measured row per video, summed across its platforms.
function measuredVideos(register){
  const byVideo=new Map();
  for(const m of register.latestMetrics()){if(!byVideo.has(m.video_id))byVideo.set(m.video_id,[]);byVideo.get(m.video_id).push(m);}
  const out=[];
  for(const [videoId,rows] of byVideo){
    const v=register.get(videoId);if(!v?.genre)continue;
    const views=rows.reduce((n,m)=>n+(m.views||0),0);
    out.push({videoId,genre:v.genre,platforms:rows.map(m=>m.platform),views:rows.some(m=>Number.isFinite(m.views))?views:null,
      avgPercentageViewed:weighted(rows,'avg_percentage_viewed'),stayedToWatchPct:weighted(rows,'stayed_to_watch_pct'),
      avgViewDurationSec:weighted(rows,'avg_view_duration_s'),likes:rows.reduce((n,m)=>n+(m.likes||0),0),capturedAt:rows.map(m=>m.captured_at).sort().at(-1)});
  }
  return out;
}
// Verdict against the median of all compared videos, the same rule Omnipost uses.
function verdict(n,value,baseline){
  if(n<MIN_SAMPLES||!Number.isFinite(value)||!Number.isFinite(baseline)||baseline<=0)return 'keep_testing';
  const r=value/baseline;return r>=1.5?'do_more':r<=.5?'rethink':'keep';
}
function genreReport(register,{now=new Date()}={}){
  const videos=measuredVideos(register);
  const all=register.list({limit:1e6}).filter(v=>v.genre&&!['abandoned','minted'].includes(v.status));
  const base={views:median(videos.map(v=>v.views).filter(Number.isFinite)),avgPercentageViewed:median(videos.map(v=>v.avgPercentageViewed).filter(Number.isFinite))};
  const dimensions={};
  for(const d of DIMENSIONS){
    const groups=new Map();
    for(const v of all){const k=String(v.genre[d]);if(!groups.has(k))groups.set(k,{value:k,made:0,videos:[]});groups.get(k).made++;}
    for(const v of videos)groups.get(String(v.genre[d]))?.videos.push(v);
    dimensions[d]=[...groups.values()].map(g=>{
      const views=g.videos.map(v=>v.views).filter(Number.isFinite),pct=g.videos.map(v=>v.avgPercentageViewed).filter(Number.isFinite);
      const row={value:g.value,made:g.made,measured:g.videos.length,totalViews:views.reduce((a,b)=>a+b,0),medianViews:median(views),
        medianAvgPercentageViewed:median(pct),meanStayedToWatchPct:mean(g.videos.map(v=>v.stayedToWatchPct).filter(Number.isFinite)),
        meanAvgViewDurationSec:mean(g.videos.map(v=>v.avgViewDurationSec).filter(Number.isFinite))};
      row.viewsVerdict=verdict(views.length,row.medianViews,base.views);
      row.retentionVerdict=verdict(pct.length,row.medianAvgPercentageViewed,base.avgPercentageViewed);
      return row;
    }).sort((a,b)=>(b.medianViews??-1)-(a.medianViews??-1)||b.made-a.made||a.value.localeCompare(b.value));
  }
  return {schema:'burstpoint.genre-report/v1',generatedAt:now.toISOString(),madeVideos:all.length,measuredVideos:videos.length,minSamples:MIN_SAMPLES,
    status:videos.length===0?'no_metrics':videos.length<MIN_SAMPLES?'insufficient_data':'ok',baseline:base,dimensions,videos};
}
module.exports={genreReport,measuredVideos,verdict,median,MIN_SAMPLES};
