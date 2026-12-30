'use strict';
// Production weights from real results: formats (game, or game + Marble Lab
// mode) whose videos keep viewers get made more often.
//
//   - Uniform until a format has MIN_SAMPLES measured videos; no data, no change.
//   - Score = half relative median views, half relative median average percentage
//     viewed, each against the median of all measured videos.
//   - Clamped to [0.5, 2] and never below the exploration floor, so every
//     format keeps being tested and can recover.
// A weight of 0 is only ever set by a production limit, never by performance.
const {measuredVideos,median,MIN_SAMPLES}=require('./genre-report');

const FLOOR=.5,CEILING=2;
const formatKey=(game,mode)=>game==='marble_lab'&&mode&&mode!=='standard'?game+':'+mode:game;
function performanceWeights(register,formats,{minSamples=MIN_SAMPLES}={}){
  const videos=measuredVideos(register);
  const baseViews=median(videos.map(v=>v.views).filter(Number.isFinite));
  const basePct=median(videos.map(v=>v.avgPercentageViewed).filter(Number.isFinite));
  const weights={},evidence={};
  for(const key of formats){
    const mine=videos.filter(v=>formatKey(v.genre.game,v.genre.mode)===key);
    const views=median(mine.map(v=>v.views).filter(Number.isFinite)),pct=median(mine.map(v=>v.avgPercentageViewed).filter(Number.isFinite));
    const parts=[];
    if(Number.isFinite(views)&&baseViews>0)parts.push(views/baseViews);
    if(Number.isFinite(pct)&&basePct>0)parts.push(pct/basePct);
    let w=1;
    if(mine.length>=minSamples&&parts.length)w=Math.min(CEILING,Math.max(FLOOR,parts.reduce((a,b)=>a+b,0)/parts.length));
    weights[key]=Math.round(w*1000)/1000;
    evidence[key]={measured:mine.length,medianViews:views,medianAvgPercentageViewed:pct};
  }
  return {weights,evidence,baseline:{views:baseViews,avgPercentageViewed:basePct},minSamples,
    status:Object.values(evidence).some(e=>e.measured>=minSamples)?'weighted':'uniform_no_data'};
}
// Deterministic smooth weighted round-robin. With equal weights it yields
// 0,1,2,…,n-1 repeating, so the unweighted rotation is unchanged.
function weightedSequence(weights,count,offset=0){
  const n=weights.length;
  if(!n||weights.some(w=>!(w>=0))||!weights.some(w=>w>0))throw new Error('Invalid production weights');
  const order=Array.from({length:n},(_,i)=>(offset+i)%n),current=new Array(n).fill(0),total=weights.reduce((a,b)=>a+b,0),out=[];
  for(let k=0;k<count;k++){
    let best=-1;
    for(const i of order){if(weights[i]<=0)continue;current[i]+=weights[i];if(best<0||current[i]>current[best])best=i;}
    current[best]-=total;out.push(best);
  }
  return out;
}
module.exports={performanceWeights,weightedSequence,formatKey,FLOOR,CEILING};
