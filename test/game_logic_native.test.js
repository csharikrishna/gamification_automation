'use strict';

// The production script-only shell, real Chrome Canvas, and identical seeded
// configuration used by the offline planner. This is a native smoke/parity
// gate, not a full encoded video or subjective audiovisual release review.
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const { createStudioServer, listenLocal }=require('../core/production/studio-http');
const { createRenderBrowser, prepareRenderPage, closeRenderBrowser }=require('../core/production/render-manager');
const { ConceptGenerator }=require('../core/content/concept-generator');
const { MarbleLabAdapter }=require('../games/marble-lab/game-adapter');
const { MarbleLabSimulation }=require('../games/marble-lab/engine/simulation');

const FIXTURES=[
  ['multiplication_vs_speed',1027,'arena'],
  ['giant_vs_swarm',2003,'arena'],
  ['gravity_vs_chaos',4021,'arena'],
  ['last_marble_standing',3006,'arena'],
  ['comeback_machine',5024,'arena'],
  ['impossible_gate',7011,'arena'],
  ['split_vs_shield',6002,'arena'],
  ['one_life_challenge',8004,'arena'],
  ['multiplication_vs_speed',1031,'factory_run']
];

// Deliberately self-contained: Puppeteer runs this same function in the page.
function simulate(config, factory, draw=false) {
  const game=factory ? factory(config) : window.GameManager.createGame(config);
  const dt=1/config.fps, limit=Math.ceil((config.durationSeconds+5)*config.fps);
  let ctx, sample, frameCount=0;
  if(draw){
    const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1920;
    ctx=canvas.getContext('2d',{alpha:false});
    const small=document.createElement('canvas');small.width=32;small.height=56;
    sample=small.getContext('2d',{willReadFrequently:true});
  }
  function checkFrame(){
    if(!draw)return;
    game.render(ctx,{requirePremium:true,theme:'dark_arcade',presentation:'cinematic',dt,videoTime:frameCount*dt});
    sample.drawImage(ctx.canvas,0,0,32,56);
    const pixels=sample.getImageData(0,0,32,56).data;
    let lit=0;
    for(let i=0;i<pixels.length;i+=4)if(Math.max(pixels[i],pixels[i+1],pixels[i+2])>16)lit++;
    if(lit<32*56*.02)throw Error('Blank native render sample, frame '+frameCount);
  }
  checkFrame();
  while(!game.isFinished()&&frameCount<limit){
    game.step(dt);frameCount++;
    if(frameCount===Math.floor(config.durationSeconds*config.fps/2))checkFrame();
  }
  if(!game.isFinished())throw Error('Simulation exceeded bounded frame budget');
  checkFrame();
  const result=game.getResult(), events=game.getEvents(), trace=game.engine.getCompetitionTrace();
  const terminal=JSON.stringify({result,events,trace,frameCount});
  game.step(dt);
  if(terminal!==JSON.stringify({result:game.getResult(),events:game.getEvents(),trace:game.engine.getCompetitionTrace(),frameCount})){
    throw Error('Terminal result changed after finish');
  }
  return terminal;
}

function adverseProbe(Simulation) {
  const Sim=Simulation||window.MarbleLabSimulation;
  function build(reverse){
    const s=new Sim({mode:'impossible_gate',seed:1337,rules:{arenaRevision:4,scoringVersion:2}});
    for(const b of [...s.pool.active])s.pool.release(b);
    s.obstacles=[];s.gates=[];s.hazards=[];s.arena.splitLanes=false;
    const gate={id:'narrow_gate_0',kind:'narrowing',x:540,y:800,height:12,width:100,minWidth:30,shrinkPerPass:12,passCount:0};
    const balls=['left','right'].map((teamId,i)=>s.pool.acquire({teamId,lane:'center',x:540+(i?31:-31),y:805,radius:14,vx:0,vy:300}));
    for(const b of balls){b.prevX=b.x;b.prevY=795;}
    s._checkNarrowingGate(gate,reverse?balls.reverse():balls);
    return {count:gate.passCount,width:gate.width,scores:s.teams.map(t=>t.score)};
  }
  const s=new Sim({mode:'split_vs_shield',seed:1337,rules:{arenaRevision:4,scoringVersion:2}});
  Object.assign(s.arena.safeZone,{active:true,x:540,y:1010,radius:300});
  const b=s.pool.active.find(x=>x.teamId==='right');Object.assign(b,{x:869,y:1010,radius:16,shield:3,maxShield:3,vx:500,vy:0});
  s.frameIndex=1;s._checkHazards(b);
  for(let i=0;i<5;i++){b.x=869;s._checkHazards(b);}
  s.frameIndex++;b.x=869;s._checkHazards(b);
  return {forward:build(false),reverse:build(true),shield:b.shield,eliminated:b.eliminated};
}

test('native Chrome parity and canvas smoke: nine Marble Lab workloads plus adverse contacts', {timeout:180000}, async()=>{
  const server=createStudioServer(path.resolve(__dirname,'..'),{
    frame:(_req,res)=>res.writeHead(405).end(),
    finish:(_req,res)=>res.writeHead(405).end()
  });
  let browser,page;
  try {
    const {port}=await listenLocal(server);
    browser=await createRenderBrowser();
    const prepared=await prepareRenderPage(browser,{port});page=prepared.page;
    for(const [mode,seed,experience] of FIXTURES){
      for(const fps of [60,30]){
        const conceptSpec=ConceptGenerator.generate({mode,seed,experience,arenaRevision:4,durationProfile:'QUICK'});
        const config={gameType:'marble_lab',mode,seed,fps,conceptSpec,concept:conceptSpec,durationSeconds:conceptSpec.rules.targetDurationSeconds};
        const expected=simulate(config,c=>new MarbleLabAdapter(c));
        const actual=await page.evaluate(simulate,config,null,true);
        assert.equal(actual,expected,mode+' / '+experience+' @ '+fps+'fps result, event or trace mismatch');
        prepared.assertHealthy();
      }
    }
    const expected=adverseProbe(MarbleLabSimulation);
    assert.deepEqual(expected.forward,{count:2,width:76,scores:[5,5]});
    assert.deepEqual(expected.reverse,expected.forward);
    assert.equal(expected.shield,2);assert.equal(expected.eliminated,false);
    assert.deepEqual(await page.evaluate(adverseProbe,null),expected);
    prepared.assertHealthy();
    console.log('Native parity: 18 full Node/Chrome matches and adverse gate/shield probes; sampled Canvas frames nonblank.');
  } finally {
    if(page)await page.close().catch(()=>{});
    await closeRenderBrowser(browser);
    await new Promise(resolve=>server.close(resolve));
  }
});
