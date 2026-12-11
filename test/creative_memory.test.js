'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {CreativeMemory,raceIdentity,marbleIdentity}=require('../core/ai-director/creative-memory');
const {CreativeDirector,localIdea,strictIdea,budgetedClient}=require('../core/ai-director/creative-director');
const {IdeaHistory}=require('../core/ai-director/idea-history');
const {GeminiClient}=require('../core/ai-director/gemini-client');
const race=require('../games/multiplying-ball-race/production/concept');
const policy=require('../core/ai-director/content-policy');
function root(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'creative-memory-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;}
function entry(c){return {family:'race',source:'procedural',category:c.category||'test',title:c.title,payload:c,keys:raceIdentity(c)};}
const fixture={title:'1 BOT VS 100 CROWD?',left:{name:'BOT',startBalls:1,gates:['×2','+1']},right:{name:'CROWD',startBalls:100,gates:['+1','+2']}};
test('SQLite persists exact titles, unordered matchups, mechanical identity and claims across connections',t=>{
  const dir=root(t);let a=new CreativeMemory(dir),b=new CreativeMemory(dir);
  try{
    const id=a.add(entry(fixture));assert.ok(id);
    assert.equal(b.add(entry({...fixture,title:'OTHER',left:fixture.right,right:fixture.left})),null);
    assert.equal(b.add(entry({...fixture,title:'NEW',left:{...fixture.left,name:'NEW BOT'},right:{...fixture.right,name:'NEW CROWD'}})),null);
    assert.equal(b.claim('race','race:one').id,id);assert.equal(a.claim('race','race:two'),null);
    assert.equal(a.transition(id,'claimed','qualified',{winner:'left'},80),true);
    a.close();a=new CreativeMemory(dir);
    assert.equal(a.byJob('race:one').status,'qualified');
    assert.equal(a.transition(id,'qualified','completed',{video:'verified'},80),true);
    assert.equal(b.row(id).status,'completed');
    assert.equal(b.add(entry(fixture)),null);
    assert.equal(a.reserveApiRequest(2,'2030-01-01'),true);
    assert.equal(b.reserveApiRequest(2,'2030-01-01'),true);
    assert.equal(a.reserveApiRequest(2,'2030-01-01'),false);
    assert.equal(b.apiRemaining(2,'2030-01-01'),0);
  }finally{a.close();b.close();}
});
test('legacy history import is idempotent and invalidates a queued duplicate',t=>{
  const db=new CreativeMemory(root(t));
  try{const id=db.add(entry(fixture));
    const r={...fixture,id:'historic'};db.importHistory([r]);db.importHistory([r]);
    assert.equal(db.row(id).status,'rejected');assert.equal(db.claim('race','new'),null);
    assert.equal(db.stats().ideas.find(r=>r.status==='completed').n,1);
  }finally{db.close();}
});
test('1,000 generated challenges obey true population and gate limits with diverse matchups',()=>{
  const categories=new Set(),mechanics=new Set(),pairs=new Set();let extreme=0;
  for(let i=0;i<1000;i++){
    const raw=localIdea(Math.imul(i+1,2654435761)>>>0),v=strictIdea(raw,'procedural');
    assert.ok(v);const c=race.sanitizeIdea(v);assert.ok(c.ok);assert.equal(c.notes.length,0);
    assert.ok(c.concept.left.startBalls<=100&&c.concept.right.startBalls<=100);
    categories.add(v.category);const k=raceIdentity(c.concept);mechanics.add(k.mechanics);pairs.add(k.pair);
    if(v.left.startBalls===1&&v.right.startBalls===100)extreme++;
  }
  assert.equal(categories.size,6);assert.ok(mechanics.size>900);assert.ok(pairs.size>500);assert.ok(extreme>0);
  assert.equal(strictIdea({...localIdea(1),left:{...localIdea(1).left,startBalls:1000}},'gemini'),null);
});
test('offline creative director continuously supplies distinct admitted ideas and persists queue',async t=>{
  const dir=root(t),db=new CreativeMemory(dir),history=new IdeaHistory(dir);
  const client=new GeminiClient({apiKey:''});
  const producer={vet:(raw,p)=>{const v=race.sanitizeIdea(raw);return v.ok&&policy.screen(race.ideaTexts(v.concept),{realPeople:v.concept.realPeople},p).ok?v:{ok:false};}};
  const d=new CreativeDirector({memory:db,producer,history,client});const seen=new Set();
  try{for(let i=0;i<60;i++){
      const chosen=await d.nextIdea(Math.imul(i+1,7919)>>>0,'job:'+i);
      const k=raceIdentity(chosen.concept);assert.ok(!seen.has(k.pair));seen.add(k.pair);
      assert.equal(db.transition(chosen.ideaId,'claimed','qualified',{verified:true},80),true);
      assert.equal(db.transition(chosen.ideaId,'qualified','completed',{test:true},80),true);
    }
    assert.equal(seen.size,60);assert.ok(db.queued('race')>0);
  }finally{db.close();}
  const reopened=new CreativeMemory(dir);try{assert.equal(reopened.stats().ideas.find(r=>r.status==='completed').n,60);}finally{reopened.close();}
});
test('Gemini request guard persists budget across client instances and does not consume retries',async t=>{
  const db=new CreativeMemory(root(t));const old=process.env.GEMINI_DAILY_REQUESTS;
  process.env.GEMINI_DAILY_REQUESTS='1';let posts=0;
  const request=async o=>o.method==='GET'?{status:200,json:{models:[{name:'models/gemini-2.5-flash',supportedGenerationMethods:['generateContent']}]}}:
    (posts++,{status:200,json:{candidates:[{content:{parts:[{text:'{"ok":true}'}]}}]}});
  try{
    const a=budgetedClient(new GeminiClient({apiKey:'mock',request}),db);
    assert.deepEqual(await a.generateJsonWithRetry('test'),{ok:true});
    const b=budgetedClient(new GeminiClient({apiKey:'mock',request}),db);
    await assert.rejects(b.generateJsonWithRetry('test'),/daily request budget/);
    assert.equal(posts,1);
  }finally{if(old===undefined)delete process.env.GEMINI_DAILY_REQUESTS;else process.env.GEMINI_DAILY_REQUESTS=old;db.close();}
});
test('Marble Lab seed identity ignores cosmetics and physical identity ignores renamed seeds',()=>{
  const c={mode:'multiplication_vs_speed',seed:1,rules:{arenaRevision:4,winCondition:'most_laps',targetDurationSeconds:14},
    competitors:[{id:'left',initialCount:1,radius:14,mass:1,speedMultiplier:1,abilities:['multiply_on_hit']},{id:'right',initialCount:30,radius:8,mass:.8,speedMultiplier:1.6,abilities:['speed_boost']}]};
  const keys=marbleIdentity(c);
  assert.deepEqual(marbleIdentity({...c,competitors:c.competitors.map(x=>({...x,label:'new',color:'red'}))}),keys);
  assert.equal(marbleIdentity({...c,seed:99}).mechanics,keys.mechanics);
  assert.notEqual(marbleIdentity({...c,seed:99}).seed,keys.seed);
});

test('explicit production model allowlist never falls through to unapproved model',async()=>{
  let posts=0;const client=new GeminiClient({apiKey:'mock',model:'gemini-2.5-flash',allowedModels:['gemini-2.5-flash'],
    request:async o=>{if(o.method==='GET')return {status:200,json:{models:[{name:'models/gemini-9-flash',supportedGenerationMethods:['generateContent']}]}};posts++;throw new Error('Unexpected POST');}});
  await assert.rejects(client.generateJsonWithRetry('test'),/configured Gemini model/);
  assert.equal(posts,0);
});
