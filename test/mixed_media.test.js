'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process');
const {assemble}=require('../scripts/lib/mixed-episode');
test('physical vertical H.264 multi-round stream copy retains exact decoded frames and AAC',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mixed-media-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const rounds=[];
  for(const [i,frames] of [61,73].entries()){
    const d=path.join(dir,'round-'+i);fs.mkdirSync(d);const video=path.join(d,'video.mp4'),cover=path.join(d,'cover.jpg');
    execFileSync('ffmpeg',['-nostdin','-v','error','-y','-f','lavfi','-i','testsrc2=size=1080x1920:rate=60',
      '-f','lavfi','-i','sine=frequency='+(350+i*150)+':sample_rate=48000','-af','volume=3','-ac','2',
      '-t',(frames/60).toFixed(9),'-frames:v',String(frames),'-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p','-c:a','aac','-b:a','160k','-shortest',video],{timeout:120000});
    execFileSync('ffmpeg',['-nostdin','-v','error','-y','-i',video,'-frames:v','1',cover],{timeout:30000});rounds.push({video,cover,frames});
  }
  const r=await assemble(dir,rounds,134);
  assert.equal(r.validation.exactFrameCount,134);assert.equal(r.validation.fps,60);assert.equal(r.validation.validationPass,'combined_av');
  // Decoded frame checksums, not a visual similarity estimate.
  const hashes=f=>execFileSync('ffmpeg',['-nostdin','-v','error','-i',f,'-map','0:v:0','-f','framemd5','-'],{encoding:'utf8',timeout:120000}).split('\n').filter(x=>x&&!x.startsWith('#')).map(x=>x.split(',').at(-1).trim());
  assert.deepEqual(hashes(r.video),rounds.flatMap(x=>hashes(x.video)));
});
