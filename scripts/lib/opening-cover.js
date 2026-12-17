'use strict';
// Bounded composition analysis on decoded opening frames. The score is an
// interpretable image proxy, not marble detection or predicted retention.
const {execFileSync}=require('node:child_process');
const W=135,H=240;
const clamp=x=>Math.max(0,Math.min(1,x));
const round=x=>Number(x.toFixed(6));
function rgb(hex){
  if(typeof hex!=='string'||!/^#[0-9a-f]{6}$/i.test(hex))return null;
  return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
}
function openingFrames(fps,frameCount,finishVideoTime){
  if(!Number.isFinite(fps)||fps<=0||!Number.isInteger(frameCount)||frameCount<1||
      !Number.isFinite(finishVideoTime)||finishVideoTime<=0)throw Error('Invalid opening bounds');
  return [...new Set([0,.2,.45,.7,.95,1.15].map(t=>Math.floor(t*fps))
    .filter(n=>n<frameCount&&n/fps<finishVideoTime))];
}
function scoreFrame(bytes,colors,w=W,h=H){
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<16||h<16||bytes?.length!==w*h*3)throw Error('Invalid opening RGB frame');
  const palette=Array.isArray(colors)?colors.map(rgb):[];
  const valid=palette.length===2&&palette.every(Boolean);
  let n=0,edges=0,contrast=0,occupied=0,centered=0;
  const team=[0,0];
  // Gameplay safe area only: ignore text and platform-reserved space.
  const x0=Math.ceil(w*.035),x1=Math.floor(w*.87),y0=Math.ceil(h*.185),y1=Math.floor(h*.84);
  for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
    const i=(y*w+x)*3,r=bytes[i],g=bytes[i+1],b=bytes[i+2];
    const hi=Math.max(r,g,b),lo=Math.min(r,g,b),sat=hi-lo;
    n++;contrast+=sat/255;
    if(x>x0){edges+=(Math.abs(r-bytes[i-3])+Math.abs(g-bytes[i-2])+Math.abs(b-bytes[i-1]))/765;}
    if(!valid||hi<70||sat<45)continue;
    // Chromaticity comparison tolerates material lighting. Arena tint can
    // still contribute; this is intentionally a composition proxy.
    const sum=r+g+b||1;
    const distances=palette.map(c=>{const s=c[0]+c[1]+c[2]||1;return Math.abs(r/sum-c[0]/s)+Math.abs(g/sum-c[1]/s)+Math.abs(b/sum-c[2]/s);});
    const j=distances[0]<=distances[1]?0:1;
    if(distances[j]>.20||Math.abs(distances[0]-distances[1])<.035)continue;
    team[j]++;occupied++;
    centered+=1-Math.min(1,Math.abs((x-x0)/(x1-x0)-.5)*1.5+Math.abs((y-y0)/(y1-y0)-.5)*.7);
  }
  const balance=occupied?2*Math.min(...team)/occupied:0;
  const visibility=clamp(occupied/Math.max(1,n*.035));
  const focus=occupied?centered/occupied:0;
  const detail=clamp(edges/Math.max(1,n*.09));
  const color=clamp(contrast/Math.max(1,n*.22));
  return {score:round(.32*visibility+.24*balance+.19*focus+.15*detail+.10*color),
    visibility:round(visibility),balance:round(balance),focus:round(focus),detail:round(detail),color:round(color)};
}
function bestOpeningCandidate(candidates,fps){
  return candidates.slice().sort((a,b)=>b.score-a.score||Math.abs(a.frameIndex/fps-.45)-Math.abs(b.frameIndex/fps-.45)||a.frameIndex-b.frameIndex)[0];
}
function validateOpeningSelection(cover,{fps,frameCount,finishVideoTime}){
  const expected=openingFrames(fps,frameCount,finishVideoTime), candidates=cover?.candidates;
  if(cover?.selectionPolicy!=='bounded_opening_composition_v1'||!Array.isArray(candidates)||
    candidates.length!==expected.length||candidates.some((c,i)=>!c||c.frameIndex!==expected[i]||
      ['score','visibility','balance','focus','detail','color'].some(k=>!Number.isFinite(c[k])||c[k]<0||c[k]>1)||
      Math.abs(c.score-(.32*c.visibility+.24*c.balance+.19*c.focus+.15*c.detail+.10*c.color))>2e-6)||
    bestOpeningCandidate(candidates,fps)?.frameIndex!==cover.frameIndex||cover.videoTime!==cover.frameIndex/fps)
    throw Error('Missing or invalid bounded opening selection evidence');
  return true;
}
function chooseOpeningCover(video,{fps,frameCount,finishVideoTime,colors}){
  const indices=openingFrames(fps,frameCount,finishVideoTime);
  if(!indices.length)throw Error('No pre-finish opening frame');
  const expression=indices.map(n=>'eq(n\\,'+n+')').join('+');
  const raw=execFileSync('ffmpeg',['-v','error','-nostdin','-i',video,'-map','0:v:0','-an','-vf',
    'select='+expression+',scale='+W+':'+H+':flags=area','-fps_mode','passthrough','-frames:v',String(indices.length),
    '-pix_fmt','rgb24','-f','rawvideo','pipe:1'],{maxBuffer:W*H*3*indices.length+65536,timeout:30000});
  const size=W*H*3;
  if(raw.length!==size*indices.length)throw Error('Opening candidate decode count mismatch');
  const candidates=indices.map((frameIndex,i)=>({frameIndex,...scoreFrame(raw.subarray(i*size,(i+1)*size),colors)}));
  // Stable tie-break avoids changing cover solely from floating point ordering.
  const best=bestOpeningCandidate(candidates,fps);
  return {frameIndex:best.frameIndex,policy:'bounded_opening_composition_v1',candidates};
}
module.exports={openingFrames,scoreFrame,chooseOpeningCover,validateOpeningSelection};
