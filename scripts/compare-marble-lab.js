'use strict';
// Review-only split screen. Labels live in a separate header band, not over gameplay.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

function comparisonFilter() {
  const panel = (input,label,output) =>
    '['+input+':v]setpts=PTS-STARTPTS,fps=60,scale=540:960:force_original_aspect_ratio=decrease,'+
    'pad=540:960:(ow-iw)/2:(oh-ih)/2:color=0x101827,setsar=1,'+
    'pad=540:1024:0:64:color=0x101827,drawtext=text='+label+
    ':fontsize=28:fontcolor=white:x=(w-tw)/2:y=(64-th)/2['+output+']';
  return panel(0,'BEFORE','a')+';'+panel(1,'AFTER','b')+';[a][b]hstack=inputs=2:shortest=0[out]';
}
function compare(before, after, output) {
  if (![before,after,output].every(x=>typeof x==='string'&&x.length>0))
    throw new Error('Usage: node scripts/compare-marble-lab.js BEFORE.mp4 AFTER.mp4 OUTPUT.mp4');
  const dest=path.resolve(output);
  if(path.extname(dest).toLowerCase()!=='.mp4'||fs.existsSync(dest))
    throw new Error('Output must be a new MP4');
  for(const file of [before,after]) if(!fs.statSync(file).isFile()) throw new Error('Missing input '+file);
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  const tmpDir=fs.mkdtempSync(path.join(path.dirname(dest),'.comparison-'));
  const tmp=path.join(tmpDir,'comparison.mp4');
  try {
    const result=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-nostdin','-n',
      '-i',path.resolve(before),'-i',path.resolve(after),'-filter_complex',comparisonFilter(),
      '-map','[out]','-map','1:a:0?','-c:v','libx264','-preset','fast','-crf','18',
      '-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',tmp],
      {stdio:'inherit',timeout:600000});
    if(result.status!==0||result.error||!fs.existsSync(tmp)) throw new Error('FFmpeg comparison failed: '+(result.error?.message||result.status));
    // Exclusive copy avoids silently overwriting a concurrent output.
    fs.copyFileSync(tmp,dest,fs.constants.COPYFILE_EXCL);
    return dest;
  } finally {fs.rmSync(tmpDir,{recursive:true,force:true});}
}
if(require.main===module){
  try{console.log(compare(...process.argv.slice(2)));}
  catch(error){console.error(error.message);process.exitCode=1;}
}
module.exports={compare,comparisonFilter};
