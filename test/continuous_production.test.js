'use strict';
// Continuous production: chunking, resume, limits, disk guard, pruning and stale locks.
// The batch itself is a fake; the real mixed batch has its own tests.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {VideoRegister}=require('../core/production/video-register');
const {contentFingerprint}=require('../core/production/video-identity');
const {genreFor}=require('../core/production/genre-taxonomy');
const {acquireLock,releaseLock}=require('../core/production/process-lock');
const {parseArgs,runContinuous,resumable,pruneRounds}=require('../scripts/produce-continuous');

const commit='c'.repeat(40);
function fixture(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'continuous-'));
  const reg=new VideoRegister({dir:path.join(root,'data')});
  t.after(()=>{reg.close();fs.rmSync(root,{recursive:true,force:true});});
  let seed=0;
  const made=(game,n)=>{for(let i=0;i<n;i++){const id=reg.mint({game,mode:game==='marble_lab'?'giant_vs_swarm':null,path:'mixed_batch'});seed++;
    reg.plan(id,{fingerprint:contentFingerprint({game,mode:game==='marble_lab'?'giant_vs_swarm':null,rounds:[{seed,resultHash:'r'+seed}]}),seeds:[seed],
      genre:genreFor({game,mode:game==='marble_lab'?'giant_vs_swarm':null,durationProfile:'QUICK',durationSeconds:15,musicStyle:'immersive',winCondition:game==='marble_lab'?'barrier_damage':null,path:'mixed_batch'})});}};
  // A fake batch: writes the state file the runner reads, marks jobs as told.
  const calls=[];
  const fakeBatch=(outcome='completed')=>async(opts,deps)=>{
    calls.push({opts,weights:deps.weights??null});
    const file=path.join(opts.out,'mixed_batch.json');
    const state=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{version:1,source:{commit},settings:{count:opts.count,candidates:opts.candidates,seed:opts.seed??7,profile:opts.profile,game:opts.game,script:'local',voice:{mode:'none'}},
      jobs:Array.from({length:opts.count},(_,i)=>({index:i,status:'pending'}))};
    for(const j of state.jobs){j.status=outcome;const slot=path.join(opts.out,String(j.index+1).padStart(3,'0'));
      fs.mkdirSync(path.join(slot,'round-1','attempt-1'),{recursive:true});fs.writeFileSync(path.join(slot,'BP-x.mp4'),'final');}
    fs.mkdirSync(opts.out,{recursive:true});fs.writeFileSync(file,JSON.stringify(state));
    return state;
  };
  const deps=extra=>({register:reg,sourceIdentity:()=>({commit,dirty:false}),statfs:()=>({bavail:1e9,bsize:4096}),sleep:async()=>{},log:()=>{},...extra});
  return {root,reg,made,calls,fakeBatch,deps};
}

test('options are bounded and default to safe limits',()=>{
  const o=parseArgs([]);
  assert.equal(o.chunk,10);assert.equal(o.dailyLimit,30);assert.equal(o.weights,'auto');
  assert.throws(()=>parseArgs(['--chunk','91']));assert.throws(()=>parseArgs(['--daily-limit','0']));assert.throws(()=>parseArgs(['--bogus']));
});

test('chunks run until the daily limit, then wait for the next day',async t=>{
  const {root,made,calls,fakeBatch,deps}=fixture(t);
  made('suika_game',25);
  const o=parseArgs(['--out',path.join(root,'out'),'--chunk','10','--daily-limit','30','--once']);
  await runContinuous(o,deps({runBatch:fakeBatch()}));
  assert.equal(calls.length,1);assert.equal(calls[0].opts.count,5,'a chunk never passes the daily limit');
  assert.match(path.basename(calls[0].opts.out),/^\d{8}-\d{6}-c{7}$/);
  made('suika_game',5);
  await runContinuous(o,deps({runBatch:fakeBatch()}));
  assert.equal(calls.length,1,'at the limit nothing new starts');
});

test('a game at its daily limit gets weight 0; when every game is capped the runner waits',async t=>{
  const {root,made,calls,fakeBatch,deps}=fixture(t);
  made('brick_breaker',4);
  const o=parseArgs(['--out',path.join(root,'out'),'--game-daily-limit','4','--weights','none','--once']);
  await runContinuous(o,deps({runBatch:fakeBatch()}));
  assert.equal(calls[0].weights.brick_breaker,0);assert.equal(calls[0].weights.suika_game,1);
  for(const g of ['suika_game','multi_race','mega_plinko','marble_lab'])made(g,4);
  await runContinuous({...o,out:path.join(root,'out2')},deps({runBatch:fakeBatch()}));
  assert.equal(calls.length,1);
});

test('an unfinished chunk for this commit resumes; a new commit starts a new chunk',async t=>{
  const {root,calls,fakeBatch,deps}=fixture(t);
  const out=path.join(root,'out');
  const o=parseArgs(['--out',out,'--chunk','3','--once']);
  await runContinuous(o,deps({runBatch:fakeBatch('failed')}));
  const first=calls[0].opts.out;
  assert.equal(resumable(out,commit).dir,first);
  await runContinuous(o,deps({runBatch:fakeBatch('completed')}));
  assert.equal(calls[1].opts.out,first,'resumes the same folder');assert.equal(calls[1].opts.seed,7,'with the saved settings');
  assert.equal(resumable(out,commit),null);
  await runContinuous(o,deps({runBatch:fakeBatch(),sourceIdentity:()=>({commit:'d'.repeat(40),dirty:false})}));
  assert.notEqual(calls[2].opts.out,first);
  await assert.rejects(runContinuous(o,deps({sourceIdentity:()=>({commit,dirty:true})})),/clean/);
});

test('low disk waits, finished videos lose only intermediate rounds, repeated empty chunks stop',async t=>{
  const {root,calls,fakeBatch,deps}=fixture(t);
  const out=path.join(root,'out');
  await runContinuous(parseArgs(['--out',out,'--min-free-gb','10','--once']),deps({runBatch:fakeBatch(),statfs:()=>({bavail:1,bsize:4096})}));
  assert.equal(calls.length,0);
  await runContinuous(parseArgs(['--out',out,'--chunk','2','--once']),deps({runBatch:fakeBatch()}));
  const slot=path.join(calls[0].opts.out,'001');
  assert.deepEqual(fs.readdirSync(slot),['BP-x.mp4']);
  const kept=path.join(root,'kept');
  await runContinuous(parseArgs(['--out',kept,'--chunk','1','--once','--keep-rounds']),deps({runBatch:fakeBatch()}));
  assert(fs.readdirSync(path.join(calls[1].opts.out,'001')).includes('round-1'));
  assert.equal(pruneRounds(path.join(root,'none'),{jobs:[]}),0);
  await assert.rejects(runContinuous(parseArgs(['--out',path.join(root,'stuck'),'--chunk','1']),deps({runBatch:fakeBatch('rejected')})),/Three chunks/);
});

test('a lock left by a dead process is reclaimed; a live one is respected',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lock-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'x.lock');
  fs.writeFileSync(file,'999999');
  assert.equal(acquireLock(file,{isAlive:()=>false}).reclaimed,true);
  assert.throws(()=>acquireLock(file),/running process/);
  releaseLock(file);assert(!fs.existsSync(file));
  fs.writeFileSync(file,'12345');
  assert.throws(()=>acquireLock(file,{isAlive:()=>true}),/running process 12345/);
});
