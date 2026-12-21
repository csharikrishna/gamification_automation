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

test('episode typography fits truthful captions and posters in native Chrome', {timeout:60000}, async()=>{
  const server=createStudioServer(path.resolve(__dirname,'..'),{
    frame:(_req,res)=>res.writeHead(405).end(), finish:(_req,res)=>res.writeHead(405).end()
  });
  let browser,page;
  try {
    const {port}=await listenLocal(server);
    browser=await createRenderBrowser();
    const prepared=await prepareRenderPage(browser,{port});page=prepared.page;
    const boundaries=await page.evaluate(()=>{
      const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1920;
      const c=canvas.getContext('2d'), T=window.EpisodeTypography;
      const tests=[
        ['brick_breaker','42 bricks. Will one survive 260 balls?','hook','Break the entire wall'],
        ['brick_breaker','The wall loses another brick.','event','Break the entire wall'],
        ['brick_breaker','41 of 42. 1 survived.','result','Break the entire wall'],
        ['mega_plinko','Can 210 drops hit gold 42 times?','hook','Gold at both edges pays 1,000×'],
        ['suika_game','Which comes first, pineapple or 250 points?','hook','Match two of the same fruit'],
        ['marble_lab','10 vs 10. Which side handles the changing forces?','hook','Two gravity rules'],
        ['multi_race','Can 3 on the left beat 12 on the right?','hook','First through six gates wins'],
      ];
      const probe=[];
      for(const [game,text,kind,rule] of tests){
        const solo=['brick_breaker','mega_plinko','suika_game'].includes(game);
        const layout=T.fit(c,text,{width:solo?884:806,size:solo?68:58,min:40,weight:770});
        if(layout.lines.join(' ')!==text)throw Error('Changed caption');
        if(layout.lines.length>2 || layout.size<40)throw Error('Unreadable layout');
        c.clearRect(0,0,1080,1920);
        const episode={index:1,count:1,game,rule,cues:[{kind,text,startMs:100,endMs:900}]};
        // No active cue should paint anything.
        window.drawEpisodeCue(c,episode,0);
        if(c.getImageData(0,0,1080,1920).data.some(Boolean))throw Error('Early caption');
        window.drawEpisodeCue(c,episode,.2);
        const pixels=c.getImageData(0,0,1080,1920).data;
        let x0=1080,y0=1920,x1=0,y1=0;
        for(let y=0;y<1920;y++)for(let x=0;x<1080;x++)if(pixels[(y*1080+x)*4+3]){
          x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
        }
        if(x0<48||x1>960||y1<=y0)throw Error('Caption horizontal boundary '+game);
        if(solo&&(y0<0||y1>=260||(game==='brick_breaker'&&kind==='event'&&y1>=181)))throw Error('Caption HUD boundary '+game);
        if(!solo&&(y0<1540||y1>1850))throw Error('Race caption boundary '+game);
        probe.push({game,kind,layout:layout.lines.length,size:layout.size,x0,y0,x1,y1});
      }
      return probe;
    });
    assert.equal(boundaries.length,7);
    const frame=await page.evaluate(()=>{
      const c=document.createElement('canvas');c.width=1080;c.height=1920;
      const ctx=c.getContext('2d');ctx.fillStyle='#24334a';ctx.fillRect(0,0,1080,1920);
      return c.toDataURL('image/jpeg');
    });
    const {compose}=require('../scripts/lib/episode-cover');
    const cases=[
      ['brick_breaker',null,{name:'Brick Breaker',title:'260 balls',sub:'42 bricks',rule:'Break the entire wall'}],
      ['mega_plinko',null,{name:'Plinko',title:'210 drops',sub:'42 gold hits?',rule:'Gold at both edges pays 1,000×'}],
      ['suika_game',null,{name:'Fruit Merge',title:'250 points',sub:'or pineapple?',rule:'Match two of the same fruit'}],
      ['marble_lab','giant_vs_swarm',{name:'Marble Lab',title:'1 vs 73',sub:'Giant vs Swarm',names:['Giant','Swarm'],rule:'Most damage wins'}],
      ['multi_race',null,{name:'Ball Race',title:'3 vs 12',sub:'Multiply vs Add',names:['Multiply','Add'],rule:'First through six gates wins'}],
    ];
    for(const [game,mode,angle] of cases){
      const image=await page.evaluate(compose,{frame,game,mode,angle});
      assert(Buffer.from(image,'base64').subarray(0,2).equals(Buffer.from([255,216])));
    }
    prepared.assertHealthy();
    console.log('Typography: native caption bounds, 5 poster compositions and pinned font smoke passed.');
  } finally {
    if(page)await page.close().catch(()=>{});
    await closeRenderBrowser(browser);
    await new Promise(resolve=>server.close(resolve));
  }
});

test('mixed viewer HUD explains live units and truthful final outcomes across the eight default formats', {timeout:180000},async()=>{
  const {gameConfig,simulate:simulateGeneric,hashJSON}=require('../scripts/lib/mixed-duration-plan');
  const {premise}=require('../core/narrative/episode-premise');
  const server=createStudioServer(path.resolve(__dirname,'..'),{frame:(_r,res)=>res.writeHead(405).end(),finish:(_r,res)=>res.writeHead(405).end()});
  let browser,page;
  try{
    const {port}=await listenLocal(server);
    browser=await createRenderBrowser();
    const prepared=await prepareRenderPage(browser,{port});page=prepared.page;
    // A dense deterministic swarm can diverge across engine versions by one
    // ulp of native trigonometry. Pin the exact failed seed as well as several
    // ordinary seeds; compare events and the entire result, not just winner.
    for(const [game,seed] of [['brick_breaker',1339],['brick_breaker',1354],['brick_breaker',1361],['mega_plinko',1236],['suika_game',1337],['multi_race',1337]]){
      const cfg=gameConfig({game,label:game},seed,'QUICK'), frames=Math.round(cfg.durationSeconds*60);
      const expected=simulateGeneric(cfg,frames);
      const actual=await page.evaluate(({cfg,frames})=>{
        const g=window.GameManager.createGame(cfg);g.setTheme?.(cfg.theme);
        for(let i=0;i<frames;i++){if(typeof g.update==='function')g.update(1/60);else g.step(1/60);}
        return {events:g.getEvents(),result:g.getResult()};
      },{cfg,frames});
      assert.equal(hashJSON(actual),hashJSON(expected),game+' seed '+seed+' native replay mismatch');
    }
    const cases=[
      ['brick_breaker',null,1354,'bricks broken','hits left'],
      ['suika_game',null,1337,'points','same fruit'],
      ['mega_plinko',null,1236,'in gold','gold pockets'],
      ['multi_race',null,1337,'walls','strength left'],
      ...[['giant_vs_swarm',2003,'damage points','strength left'],['gravity_vs_chaos',4021,'laps','one trip'],['multiplication_vs_speed',1027,'laps','one trip'],['comeback_machine',5024,'laps','one trip']].map(([mode,seed,unit,rule])=>['marble_lab',mode,seed,unit,rule])
    ];
    for(const [game,experience,seed,unit,rule] of cases){
      const concept=experience?ConceptGenerator.generate({mode:experience,seed,arenaRevision:4,durationProfile:'QUICK'}):null;
      const config=concept?{gameType:game,mode:experience,seed,fps:60,conceptSpec:concept,concept,durationSeconds:concept.rules.targetDurationSeconds}:gameConfig({game,label:game},seed,'QUICK');
      const angle=premise(game,experience,concept||config,game==='brick_breaker'?{totalBricks:42}:{},['Which side wins?','Who wins?']);
      const result=await page.evaluate(({config,angle,game})=>{
        const g=window.GameManager.createGame(config);
        const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1920;
        const ctx=canvas.getContext('2d',{alpha:false});
        const text=[],frames=[];
        const typography=window.EpisodeTypography, paint=typography.paint;
        typography.paint=(c,layout,x,y,...rest)=>{if(y<340)text.push({s:layout.lines.join(' '),y});return paint(c,layout,x,y,...rest);};
        const episode={angle,game,index:1,count:2,cues:[]};
        function draw(time){
          text.length=0;
          g.render(ctx,{theme:config.theme||'dark_arcade',presentation:'cinematic',requirePremium:true,videoTime:time,episode});
          window.drawEpisodeCue(ctx,episode,time,g);
          frames.push({text:text.map(t=>t.s).join(' '),rows:new Set(text.map(t=>t.y)).size,image:canvas.toDataURL('image/jpeg',.8)});
        }
        try {
        draw(0);
        let n=0;
        while(!g.isFinished()&&n<(config.durationSeconds+6)*60){
          g.step(1/60);n++;
          if(n===240||n===360)draw(n/60);
        }
        if(!g.isFinished())throw Error('No terminal state');
        draw(n/60);
        return {frames,result:g.getResult()};
        } finally {typography.paint=paint;}
      },{config,angle,game});
      const first=result.frames[0].text.toLowerCase(), final=result.frames.at(-1).text.toLowerCase();
      const live=result.frames[1].text.toLowerCase();
      assert(live.includes(unit),game+' '+experience+' missing live unit: '+live);
      assert((first+' '+live).includes(rule),game+' '+experience+' missing rule: '+first+' / '+live);
      const solo=['brick_breaker','suika_game','mega_plinko'].includes(game);
      result.frames.forEach((f,i)=>assert(f.rows<=(solo?2:game==='multi_race'?i===result.frames.length-1?4:3:i===1?4:3),game+' too many header rows: '+f.rows+' '+f.text));
      assert(final.includes(unit),game+' '+experience+' missing final unit: '+final);
      if(game==='brick_breaker')assert(final.includes(result.result.bricksDemolished+' / '+result.result.totalBricks),final);
      if(game==='suika_game')assert(final.includes(result.result.score+' points'),final);
      if(game==='mega_plinko')assert(final.includes(result.result.jackpotHits+' / '+angle.target),final);
      if(game==='multi_race'){
        const side=result.result.winnerSide;
        if(!result.result.isDraw){
          const win=side==='left'?0:1,lose=1-win;
          assert(final.includes(angle.names[win].toLowerCase()+' · '+result.result.winningScore+' balls'),final);
          assert(final.includes(angle.names[lose].toLowerCase()+' · '+result.result.losingScore+' balls'),final);
          assert(!final.includes('same finish time')||result.result.winningScore>=result.result.losingScore,final);
        }
      }
      if(process.env.CAPTURE_CLARITY){
        const fs=require('node:fs');
        fs.mkdirSync(process.env.CAPTURE_CLARITY,{recursive:true});
        result.frames.forEach((f,i)=>fs.writeFileSync(path.join(process.env.CAPTURE_CLARITY,(experience||game)+'-'+i+'.jpg'),Buffer.from(f.image.split(',')[1],'base64')));
      }
      prepared.assertHealthy();
    }
  }finally{
    if(page)await page.close().catch(()=>{});
    await closeRenderBrowser(browser);
    await new Promise(resolve=>server.close(resolve));
  }
});
