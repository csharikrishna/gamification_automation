'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process');
const {storyOptions,compileStory,validateScript,toSrt,HOOKS}=require('../core/narrative/shorts-script');
const {createScriptWriter}=require('../core/ai-director/shorts-script-writer');
const {immersiveEvents}=require('../core/audio/immersive-events');
const {encodeMastered}=require('../core/audio/immersive-master');
const {PremiumAudio}=require('../core/audio/premium-mixer');
const {MediaValidator}=require('../core/production/media-validator');
const {voiceProvider,mixVoice}=require('../core/audio/shorts-voice');
const {schedule,genericCandidate,simulate}=require('../scripts/lib/mixed-duration-plan');
const temp=t=>{const p=fs.mkdtempSync(path.join(os.tmpdir(),'shorts-story-'));t.after(()=>fs.rmSync(p,{recursive:true,force:true}));return p;};
function round(game='marble_lab',seed=9,duration=16){
  const result={winner:'BLUE',isFinished:true,finishTime:duration-1.2};
  const events=[{type:'lead',time:4.1,data:{leadChanges:0}},{type:'near_miss',time:5.2},{type:'lead',time:10.2,data:{leadChanges:1}},{type:'finish',time:result.finishTime}];
  return {seed,duration,finishTime:result.finishTime,story:storyOptions({game,experience:game==='marble_lab'?'comeback_machine':null,events,result,duration,finishTime:result.finishTime,seed})};
}
test('all retained premises exist; true event timing, no early spoiler, stable per-round offsets and choices',()=>{
  const {formats}=require('../scripts/lib/mixed-duration-plan');
  assert.deepEqual(Object.keys(HOOKS).sort(),formats(true).map(x=>x.experience||x.game).sort());
  const rounds=[round(),round('marble_lab',12,19)];const script=compileStory(rounds);
  validateScript(rounds,script);assert.deepEqual(script,compileStory(rounds));
  const events=script.cues.filter(c=>c.kind==='event');assert(events.length>=2);
  assert(events.every(c=>c.eventIndex!==0&&c.startMs>=5200));
  assert(script.cues.filter(c=>c.kind==='result').every(c=>c.startMs>=(c.round===1?14800:33800)));
  assert(script.cues.every((c,i)=>!i||c.startMs>=script.cues[i-1].endMs));
  assert(toSrt(script).includes('00:00:16,000 -->'));
  const bad=structuredClone(script);bad.cues[0].text='BLUE wins with 999 points';assert.throws(()=>validateScript(rounds,bad),/mismatch/);
  const early=structuredClone(rounds);early[0].story.slots.at(-1).startMs=1;assert.throws(()=>compileStory(early));
});
test('script distinguishes real gate mechanics and scored fruit merges rather than generic hype',()=>{
  const result={winner:'BLUE',isFinished:true,finishTime:25};
  const make=(game,events)=>storyOptions({game,events,result,duration:26.2,finishTime:25,seed:1});
  const marble=make('marble_lab',[{type:'gate',time:5,data:{newWidth:40}},{type:'gate',time:12,data:{speedBoost:1.5}},{type:'gate',time:20,data:{finishedCount:1}}]);
  assert(marble.slots[1].options[0].includes('narrow gate'));assert(marble.slots[2].options[0].includes('speed boost'));
  assert(make('suika_game',[{type:'multiplication_major',time:5,fruit:'Pear',merges:8,score:322}]).slots[1].options[0].includes('322'));
  assert(make('suika_game',[{type:'gate_chime',time:5}]).slots.every(s=>s.kind!=='event'));
});
test('AI only chooses verified wording; bad responses, outage and exhausted budget use deterministic local fallback',async()=>{
  const rounds=[round()];let calls=0;
  const valid={available:true,generateJsonWithRetry:async()=>{calls++;return {choices:[rounds[0].story.slots.map(s=>s.options.length-1)]};}};
  const writer=createScriptWriter('ai',{client:valid});let s;
  for(let i=0;i<6;i++){s=await writer.write(rounds);assert.equal(s.source,'gemini');validateScript(rounds,s);}
  assert.equal((await writer.write(rounds)).source,'procedural');assert.equal(calls,6);writer.close();
  for(const answer of [{choices:[[999]]},{choices:['BLUE wins']},{choices:[[]]},null]){
    const w=createScriptWriter('ai',{client:{available:true,generateJsonWithRetry:async()=>answer}});assert.deepEqual(await w.write(rounds),compileStory(rounds));w.close();
  }
  const fail=createScriptWriter('ai',{client:{available:true,generateJsonWithRetry:async()=>{throw Error('offline');}}});
  assert.deepEqual(await fail.write(rounds),compileStory(rounds));fail.close();
});
test('dense sound design retains loudest actual cue and original event evidence without flooding the mix',()=>{
  const input=Array.from({length:100},(_,i)=>({type:'gate',time:1+i/1000,tier:i===45?5:1}));
  const before=JSON.stringify(input);const out=immersiveEvents(input,{finishTime:3},4,0,'mega_plinko');
  assert.equal(JSON.stringify(input),before);assert.equal(out.filter(x=>x.type==='gate').length,1);assert.equal(out.find(x=>x.type==='gate').time,1.045);assert(out.some(x=>x.gold));assert(out.filter(x=>x.type==='pocket').length<=2);assert.equal(out.at(-1).type,'finish');
});
test('real PR20 Plinko seed 1236: AAC loudness and true peak pass conservative immersive mastering',t=>{
  const dir=temp(t),job=schedule({count:1,seed:1234,candidates:2,game:'mega_plinko',profile:'STANDARD'})[0];
  const r=genericCandidate(job,1236,'QUICK',{min:8,max:40});assert(r);const proof=simulate(r.config,r.frameCount);
  const wav=path.join(dir,'source.wav'),aac=path.join(dir,'master.m4a');
  new PremiumAudio(48000).generateWav(immersiveEvents(proof.events,proof.result,r.duration,0,'mega_plinko'),r.duration,wav,{music:'subtle',musicStyle:r.audioStyle,musicSeed:r.seed});
  encodeMastered({style:'levelled',input:['-i',wav],output:aac,encode:af=>execFileSync('ffmpeg',['-nostdin','-v','error','-y','-i',wav,'-af',af,'-c:a','aac','-b:a','160k',aac],{timeout:60000})});
  const log=require('node:child_process').spawnSync('ffmpeg',['-hide_banner','-i',aac,'-af','ebur128=peak=true','-f','null','-'],{encoding:'utf8',timeout:60000});
  assert.equal(log.status,0);const m=MediaValidator.parseLoudness(log.stderr);console.log('Plinko regression',m);assert(m.loudnessLufs>=-19&&m.loudnessLufs<=-10&&m.truePeakDbtp<=-1);
});
test('optional local speech stem uses actual duration; preserves decoded video and validates final audio',async t=>{
  const dir=temp(t),input=path.join(dir,'video.mp4'),output=path.join(dir,'voiced.mp4');
  assert.throws(()=>voiceProvider('piper',{}),/absolute/);
  execFileSync('ffmpeg',['-nostdin','-v','error','-y','-f','lavfi','-i','testsrc2=size=1080x1920:rate=60','-f','lavfi','-i','sine=frequency=300:sample_rate=48000','-af','volume=2','-ac','2','-t','3','-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p','-c:a','aac',input],{timeout:120000});
  const script={cues:[{startMs:200,endMs:1700,text:'A test cue.'},{startMs:2100,endMs:3000,text:'Short window.'}]};
  const proof=mixVoice({input,output,dir:path.join(dir,'voice'),script,duration:3,provider:{identity:{mode:'piper',test:true},synthesize(text,wav){
    execFileSync('ffmpeg',['-v','error','-y','-f','lavfi','-i','sine=frequency=700:sample_rate=48000','-t','0.8',wav]);
  }}});
  assert.equal(proof.spoken.length,1);assert.equal(proof.skipped.length,1);
  const {assertMedia,mediaSpec}=require('../scripts/lib/mixed-episode');const v=await MediaValidator.validateVideoFile(output,mediaSpec(180,false));assertMedia(v,180);
  const hashes=f=>execFileSync('ffmpeg',['-nostdin','-v','error','-i',f,'-map','0:v:0','-f','framemd5','-'],{encoding:'utf8',timeout:120000}).split('\n').filter(x=>x&&!x.startsWith('#')).map(x=>x.split(',').at(-1).trim());
  assert.deepEqual(hashes(output),hashes(input));
});

test('fruit and brick events retain their own textures and opening history is reused on resume',async()=>{
  const events=[{type:'gate_chime',time:1},{type:'multiplication_major',time:2,fruit:'Pear'}];
  const fruit=immersiveEvents(events,{finishTime:6},8,0,'suika_game');
  assert.deepEqual(fruit.map(e=>e.type),['fruit_drop','fruit_merge','finish']);
  const impacts=Array.from({length:100},(_,i)=>({type:'brick_shatter',time:1+i*.001}));
  const bricks=immersiveEvents(impacts,{finishTime:6},8,0,'brick_breaker');
  assert(bricks.filter(e=>e.type==='brick').length<=2);
  assert(bricks.some(e=>e.type==='brick'));
  const [job]=schedule({count:1,seed:1337,candidates:12,game:'suika_game',profile:'QUICK'});
  const r=genericCandidate(job,1349,'QUICK'),writer=createScriptWriter('local');
  const history=[];
  for(const _ of r.story.angle.hooks){
    const s=await writer.write([r],history);
    validateScript([r],s);
    assert(!history.includes(s.hook));
    assert.match(s.hook,/pineapple|250/);
    assert.match(s.cues.at(-1).text,/220 points.*Goal missed/);
    history.push(s.hook);
  }
  writer.close();
});

test('first-time viewers hear the rule, who is ahead, and a grammatical winner', () => {
  const { storyOptions: story, compileStory: compile } = require('../core/narrative/shorts-script');
  const { resultLine: line } = require('../core/narrative/episode-premise');
  const config = { competitors: [{ initialCount: 1, color: '#aaff66' }, { initialCount: 73, color: '#cc55dd' }] };
  const result = { isFinished: true, winnerSide: 'right', winningScore: 482.7, losingScore: 414.2 };
  const trace = [{ time: 9, finished: false, teams: [{ score: 300.4 }, { score: 288.1 }] }];
  const s = story({ game: 'marble_lab', experience: 'giant_vs_swarm', events: [], result, duration: 14, finishTime: 12.9, seed: 7, config, trace });
  const rule = s.slots.find((x) => x.kind === 'rule');
  assert.deepEqual(rule.options, ['Most block damage wins.']);
  assert(rule.startMs > s.slots[0].endMs && rule.endMs < s.slots.find((x) => x.kind === 'event').startMs);
  const gap = s.slots.find((x) => x.eventType === 'damage_gap');
  assert(gap.options.every((o) => /Big ball|Small balls/.test(o)), gap.options.join(' | '));
  // Big ball (300.4) leads Small balls (288.1): verbs agree with each name.
  assert.deepEqual(gap.options, ['Big ball leads by only 12.', 'So close! Big ball is just ahead.', 'Small balls are right behind.']);
  assert(gap.options.every((o) => !/\d+\.\d/.test(o)));
  assert.equal(s.slots.at(-1).options[0], 'Small balls win!');
  assert.equal(line('marble_lab', { winnerSide: 'left' }, { names: ['Big ball', 'Small balls'] }), 'Big ball wins!');
  // The rule is spoken once per episode, not once per round.
  const round = { seed: 7, duration: 14, finishTime: 12.9, story: s };
  const cues = compile([round, { ...round }]).cues;
  assert.equal(cues.filter((c) => c.kind === 'rule').length, 1);
});
