'use strict';
// Checks run on a finished video immediately before it is queued for posting.
// They re-verify what is about to leave the machine, not what was true at
// render time: the file is still the registered file, the ID is still inside
// it, the cover is a real JPEG, the captions fit the video and the post text
// fits each platform's limits with no template leftovers.
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {readStamp}=require('../production/video-stamp');

const LIMITS=Object.freeze({youtubeTitle:100,youtubeDescription:5000,youtubeTags:500,instagramCaption:2200,instagramHashtags:30});
const LEFTOVER=/\bundefined\b|\bnull\b|\bNaN\b|\[object Object\]|\{\{|\}\}|\$\{/;
const sha=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex');
function srtCues(text){
  const cues=[];
  for(const block of String(text).replace(/\r/g,'').trim().split(/\n\n+/)){
    const m=/(\d\d):(\d\d):(\d\d),(\d{3}) --> (\d\d):(\d\d):(\d\d),(\d{3})/.exec(block);
    if(!m)return null;
    const t=(h,mi,s,ms)=>(+h)*3600+(+mi)*60+(+s)+(+ms)/1000;
    cues.push({start:t(m[1],m[2],m[3],m[4]),end:t(m[5],m[6],m[7],m[8]),text:block.split('\n').slice(2).join(' ').trim()});
  }
  return cues;
}
function jpegSize(file){
  const b=fs.readFileSync(file);
  if(b.length<4||b[0]!==0xff||b[1]!==0xd8)return null;
  for(let i=2;i+9<b.length;){
    if(b[i]!==0xff){i++;continue;}
    const marker=b[i+1],len=b.readUInt16BE(i+2);
    if(marker>=0xc0&&marker<=0xcf&&![0xc4,0xc8,0xcc].includes(marker))return {height:b.readUInt16BE(i+5),width:b.readUInt16BE(i+7)};
    i+=2+len;
  }
  return null;
}
// video: a register row. Returns {ok, problems}.
function preflight(video,{readId=readStamp}={}){
  const problems=[],kit=video.kit,files=video.files||{};
  const at=name=>name&&files.dir?path.join(files.dir,name):null;
  const videoFile=at(files.video);
  if(!videoFile||!fs.existsSync(videoFile))problems.push('video file missing');
  else{
    if(sha(videoFile)!==video.fileSha256)problems.push('video file differs from the registered file');
    if(video.stamped&&readId(videoFile)!==video.videoId)problems.push('video ID stamp missing or wrong');
  }
  const cover=at(files.cover);
  if(files.cover){
    if(!fs.existsSync(cover))problems.push('cover missing');
    else{const size=jpegSize(cover);if(!size)problems.push('cover is not a JPEG');else if(size.width<320||size.height<320)problems.push('cover is too small');}
  }
  const captions=at(files.captions);
  if(files.captions){
    if(!fs.existsSync(captions))problems.push('captions missing');
    else{
      const cues=srtCues(fs.readFileSync(captions,'utf8'));
      if(!cues||!cues.length)problems.push('captions are not valid SRT');
      else if(cues.some(c=>!(c.end>c.start)||c.end>video.durationSeconds+.25||!c.text))problems.push('a caption is empty or outside the video');
    }
  }
  if(!kit)problems.push('post kit missing');
  else{
    const yt=kit.youtube||{},ig=kit.instagram||{};
    if(!yt.title||yt.title.length>LIMITS.youtubeTitle)problems.push('YouTube title missing or too long');
    if(!yt.description||yt.description.length>LIMITS.youtubeDescription)problems.push('YouTube description missing or too long');
    if((yt.tags||[]).join(',').length>LIMITS.youtubeTags)problems.push('YouTube tags too long');
    if(!ig.caption||ig.caption.length>LIMITS.instagramCaption)problems.push('Instagram caption missing or too long');
    if((ig.caption||'').split(/\s+/).filter(w=>w.startsWith('#')).length>LIMITS.instagramHashtags)problems.push('too many Instagram hashtags');
    for(const [name,text] of [['YouTube title',yt.title],['YouTube description',yt.description],['Instagram caption',ig.caption],['pinned comment',yt.pinnedComment]])
      if(text&&LEFTOVER.test(text))problems.push(name+' contains template leftovers');
    if(kit.videoId!==video.videoId)problems.push('post kit belongs to another video');
    if(!String(yt.description||'').includes('Ref '+video.videoId))problems.push('YouTube description lacks the Ref line');
  }
  if(!Number.isFinite(video.truePeakDbtp)||video.truePeakDbtp>-1)problems.push('true peak missing or above -1 dBTP');
  if(!Number.isFinite(video.integratedLufs)||video.integratedLufs<-19||video.integratedLufs>-10)problems.push('loudness missing or outside -19..-10 LUFS');
  return {ok:problems.length===0,problems};
}
module.exports={preflight,srtCues,jpegSize,LIMITS};
