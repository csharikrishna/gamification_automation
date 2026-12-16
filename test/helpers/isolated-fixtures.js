'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');

// Never reuse developer media, credentials, production queues or persistent data.
function sandbox(prefix){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'burstpoint-'+prefix+'-'));
  const cleanup=()=>{fs.rmSync(dir,{recursive:true,force:true});process.removeListener('exit',cleanup);};
  process.once('exit',cleanup);
  return {dir,cleanup};
}
function clearPublishingCredentials(){
  // These test scripts run in separate Node processes; the parent environment is unchanged.
  for(const key of ['YOUTUBE_CLIENT_ID','YOUTUBE_CLIENT_SECRET','YOUTUBE_REFRESH_TOKEN',
    'TRUSTED_APPROVAL_TOKEN','TRUSTED_APPROVAL_TOKENS','HUMAN_APPROVAL_TOKEN','REVIEWER_NAME'])delete process.env[key];
}
function forbidLiveTransport(publisher){
  const fail=async()=>{throw new Error('Tests must not use live YouTube transport');};
  publisher._refreshAccessToken=fail;
  publisher._uploadVideoResumable=fail;
  return publisher;
}
function ffmpeg(args){
  const res=spawnSync('ffmpeg',['-nostdin','-v','error',...args],{encoding:'utf8',timeout:60000,maxBuffer:4*1024*1024});
  assert.strictEqual(res.status,0,res.stderr||String(res.error||'FFmpeg failed'));
}
function media(dir,name,{seconds=3,pattern='testsrc2=size=320x240:rate=30',audio=true}={}){
  const file=path.join(dir,name);
  ffmpeg(['-y','-f','lavfi','-i',pattern,
    ...(audio?['-f','lavfi','-i','sine=frequency=440:sample_rate=48000']:[]),
    '-t',String(seconds),'-c:v','libx264','-b:v','600k','-pix_fmt','yuv420p',
    ...(audio?['-c:a','aac']:['-an']),file]);
  assert(fs.statSync(file).size>0,'Generated media is empty');
  return file;
}
module.exports={sandbox,clearPublishingCredentials,forbidLiveTransport,ffmpeg,media};
