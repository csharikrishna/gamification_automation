'use strict';
// Optional local Piper-compatible executable; no downloads, shell, cloud calls
// or implicit voice conversion. Caller chooses the model and owns its license.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const {encodeMastered}=require('./immersive-master');
const number=v=>Number(v).toFixed(6);
function digest(file){
  const h=crypto.createHash('sha256'),fd=fs.openSync(file,'r'),buf=Buffer.alloc(1024*1024);
  try{let n;while((n=fs.readSync(fd,buf,0,buf.length,null))>0)h.update(buf.subarray(0,n));}finally{fs.closeSync(fd);}
  return h.digest('hex');
}
function voiceProvider(mode,env=process.env){
  if(mode==='none')return {identity:{mode:'none'}};
  if(mode!=='piper')throw Error('Invalid voice mode');
  const bin=env.MIXED_PIPER_BIN,model=env.MIXED_PIPER_MODEL;
  if(!bin||!model||![bin,model,model+'.json'].every(f=>path.isAbsolute(f)&&fs.existsSync(f)&&fs.statSync(f).isFile()))
    throw Error('Piper requires absolute MIXED_PIPER_BIN and MIXED_PIPER_MODEL paths, including model.json; no download is performed');
  const identity={mode,engineHash:digest(bin),modelHash:digest(model),configHash:digest(model+'.json')};
  return {identity,synthesize(text,wav){
    execFileSync(bin,['--model',model,'--output_file',wav],{input:text+'\n',timeout:90000,maxBuffer:1024*1024,stdio:['pipe','pipe','pipe']});
  }};
}
function durationOf(file){
  return Number(execFileSync('ffprobe',['-v','error','-show_entries','format=duration','-of','default=nw=1:nk=1',file],{encoding:'utf8',timeout:10000}).trim());
}
function mixVoice({input,output,dir,script,duration,provider,master='levelled'}){
  if(!Number.isFinite(duration)||duration<=0||duration>60.001||!Array.isArray(script?.cues)||script.cues.length>40)throw Error('Invalid voice mix plan');
  const spoken=[],skipped=[],files=[],filters=[],labels=[];
  fs.mkdirSync(dir,{recursive:true});
  for(const [i,c] of script.cues.entries()){
    const available=(c.endMs-c.startMs)/1000;
    // Keep result banners natural; captions still contain every script cue.
    if(available<1.1){skipped.push({index:i,reason:'short_window'});continue;}
    if(c.startMs<0||c.endMs>Math.round(duration*1000)+2||typeof c.text!=='string'||c.text.length>100)throw Error('Invalid voice cue');
    const wav=path.join(dir,'cue-'+i+'.wav');
    provider.synthesize(c.text,wav);
    const actual=durationOf(wav);
    if(!Number.isFinite(actual)||actual<=.1||actual>10)throw Error('Invalid synthesized voice duration');
    // Do not truncate words or rush the voice. Overlong cues remain captions.
    if(actual>available-.10){skipped.push({index:i,reason:'does_not_fit',seconds:actual});continue;}
    files.push(wav);const label='s'+i;labels.push('['+label+']');
    filters.push('['+files.length+':a]aresample=48000,aformat=channel_layouts=mono,highpass=f=90,lowpass=f=10000,loudnorm=I=-19:TP=-4:LRA=7,aresample=48000,adelay='+c.startMs+':all=1['+label+']');
    spoken.push({index:i,startMs:c.startMs,seconds:actual,wavHash:digest(wav)});
  }
  if(!spoken.length)throw Error('No synthesized cue fits the video clock; review voice model or use caption-only mode');
  filters.push(labels.join('')+'amix=inputs='+labels.length+':normalize=0:duration=longest,apad,atrim=duration='+number(duration)+',asplit=2[voice][side]');
  filters.push('[0:a]aresample=48000,apad,atrim=duration='+number(duration)+'[bed]');
  filters.push('[bed][side]sidechaincompress=threshold=0.025:ratio=5:attack=18:release=260[ducked]');
  filters.push('[ducked][voice]amix=inputs=2:duration=first:normalize=0[premaster]');
  // The voiced mix is mastered as a whole, with the episode's master style.
  const inputs=['-i',input,...files.flatMap(f=>['-i',f])],graph=filters.join(';');
  const mastering=encodeMastered({style:master,input:inputs,complex:graph,label:'premaster',output,encode:chain=>
    execFileSync('ffmpeg',['-nostdin','-v','error','-y',...inputs,'-filter_complex',graph+';[premaster]'+chain+',apad,atrim=duration='+number(duration)+'[mixed]',
      '-map','0:v:0','-map','[mixed]','-c:v','copy','-c:a','aac','-b:a','160k','-ar','48000','-movflags','+faststart',output],{timeout:300000,maxBuffer:4*1024*1024})});
  return {mode:'piper',spoken,skipped,engine:provider.identity,mastering,listeningStatus:'NOT_LISTENED'};
}
module.exports={voiceProvider,mixVoice,durationOf};
