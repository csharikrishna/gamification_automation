'use strict';
// Writes the permanent video ID into the MP4 container without re-encoding,
// and reads it back. The stamp survives copying and renaming. Platforms
// re-encode uploads and may drop container tags, so the stored platform post
// ID (and the reference line in the description) remain the join after upload.
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {isVideoId}=require('./video-identity');

const TAG_PREFIX='burstpoint-video-id:';
function stampVideo(input,output,videoId,{ffmpeg='ffmpeg'}={}){
  if(!isVideoId(videoId))throw new Error('Invalid video ID '+videoId);
  if(path.resolve(input)===path.resolve(output))throw new Error('Stamping writes a new file; it never edits the input in place');
  const tmp=output+'.'+process.pid+'.stamping.mp4';
  try{
    // Copy every stream bit for bit. -map 0 keeps all streams; only container metadata changes.
    execFileSync(ffmpeg,['-nostdin','-v','error','-y','-i',input,'-map','0','-c','copy','-map_metadata','0',
      '-metadata','comment='+TAG_PREFIX+videoId,'-metadata','episode_id='+videoId,'-movflags','+faststart',tmp],
      {timeout:300000,maxBuffer:8*1024*1024});
    fs.renameSync(tmp,output);
  }finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
  const read=readStamp(output);
  if(read!==videoId)throw new Error('Video ID stamp did not read back from '+path.basename(output));
  return output;
}
function readStamp(file,{ffprobe='ffprobe'}={}){
  const out=execFileSync(ffprobe,['-v','error','-show_entries','format_tags=comment','-of','json',file],{timeout:60000,maxBuffer:1024*1024}).toString();
  const comment=JSON.parse(out).format?.tags?.comment||'';
  return comment.startsWith(TAG_PREFIX)&&isVideoId(comment.slice(TAG_PREFIX.length))?comment.slice(TAG_PREFIX.length):null;
}
module.exports={stampVideo,readStamp,TAG_PREFIX};
