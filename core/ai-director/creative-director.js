'use strict';
// The creative layer is outside the locked simulation. It creates feasible ideas, not outcomes.
const fs=require('node:fs');
const path=require('node:path');
const {raceIdentity}=require('./creative-memory');
const {mulberry32,loadPalettes}=require('./variation');
const policyMod=require('./content-policy');
const {GameRegistry}=require('../engine/registry');
const race=GameRegistry.getProductionModule('multi_race','concept');
const {publishingDirection,directionSchema,STYLES,TAGS}=require('../publishing/publishing-direction');
const {loadTrendSnapshot}=require('../publishing/trend-evidence');
const FAMILIES=[
  {category:'absurd objects',left:['TINY TOASTER','SLEEPY SPOON','ANGRY SOCK','WOBBLY CUP','MINI FAN','LONE BUTTON'],right:['FRIDGE ARMY','FORK MOB','SHOE SWARM','PLATE SQUAD','VACUUM FLEET','ZIPPER GANG']},
  {category:'cartoon creatures',left:['BABY DRAGON','TINY SLIME','LONE CHICK','MINI SHARK','SNAIL KING','POCKET BEAR'],right:['GHOST ARMY','FROG SWARM','DUCK FLEET','CRAB SQUAD','BEE CLOUD','PENGUIN MOB']},
  {category:'food chaos',left:['ONE MOMO','TINY TACO','MINI IDLI','LONE NUGGET','BABY DONUT','RICE GRAIN'],right:['NOODLE MOB','PIZZA ARMY','POPCORN PACK','SAMOSA SWARM','COOKIE FLEET','POTATO GANG']},
  {category:'impossible numbers',left:['LONE CLONER','DOUBLE BOT','TINY MULTIPLIER','TRIPLE BOT','GROWTH SEED','MINI EXPANDER'],right:['HUGE CROWD','ADD ARMY','TURBO MOB','HEAVY PACK','BIG SWARM','MASSIVE TEAM']},
  {category:'silly machines',left:['POCKET ROBOT','TINY MAGNET','LITTLE PISTON','MINI ROCKET','SMALL SPRING','LONE GEAR'],right:['ROBOT ARMY','METAL SWARM','PISTON CREW','ROCKET FLEET','SPRING MOB','GEAR SQUAD']},
  {category:'elemental nonsense',left:['TINY SPARK','LONE DROP','BABY CLOUD','MINI COMET','POCKET SUN','SMALL GEM'],right:['WATER ARMY','SNOW SWARM','DUST CLOUD','STAR FLEET','MOON PACK','ROCK MOB']}
];
const pick=(r,a)=>a[Math.floor(r()*a.length)];
const dailyBudget=()=>{const n=Number(process.env.GEMINI_DAILY_REQUESTS??6);if(!Number.isInteger(n)||n<0||n>1000)throw new Error('Invalid GEMINI_DAILY_REQUESTS');return n;};
function gatesFor(start,style,rng){
  const gates=[];let population=start;
  for(let i=0;i<race.GATES;i++){
    const ceiling=race.MAX_POPULATION-(race.GATES-i-1);
    const feasible=[2,3,4].filter(n=>population*n<=ceiling);
    const multiply=feasible.length&&(style==='clone'?rng()<.78:style==='hybrid'?rng()<.40:false);
    if(multiply){const n=pick(rng,feasible);gates.push('×'+n);population*=n;}
    else{const max=Math.min(60,ceiling-population);if(max<1)throw new Error('No feasible gate');
      const n=1+Math.floor(rng()*Math.max(1,Math.min(max,style==='add'?12:20)));gates.push('+'+n);population+=n;}
  }
  return gates;
}
function localIdea(seed,preferredCategory){
  const rng=mulberry32(seed>>>0),family=FAMILIES.find(f=>f.category===preferredCategory)||pick(rng,FAMILIES);
  const patterns=[[1,100,'clone','add'],[1,64,'clone','add'],[2,80,'clone','add'],[1,50,'hybrid','add'],
    [3,36,'clone','add'],[4,24,'clone','hybrid'],[6,6,'clone','add'],[12,12,'hybrid','add'],[1,32,'clone','add'],
    [2,16,'hybrid','clone'],[5,75,'clone','add'],[10,40,'hybrid','add']];
  const [a,b,ls,rs]=pick(rng,patterns);
  const left={name:pick(rng,family.left),startBalls:a,gates:gatesFor(a,ls,rng)};
  const right={name:pick(rng,family.right),startBalls:b,gates:gatesFor(b,rs,rng)};
  // More than a fixed 36 matchups per family: combine independent short descriptors.
  const modifiers=['NEON','GOLD','ICE','RED','BLUE','WILD','FAST','MINI','MEGA','ODD','TINY','GLOW'];
  if(rng()<.7)left.name=race.teamName(pick(rng,modifiers)+' '+left.name.replace(/^(TINY|MINI|LONE|BABY|POCKET|SMALL) /,''));
  if(rng()<.7)right.name=race.teamName(pick(rng,modifiers)+' '+right.name.replace(/ (ARMY|MOB|SWARM|FLEET|PACK|SQUAD|GANG|CLOUD|CREW)$/,''));
  if(left.name===right.name)right.name=race.teamName('SWARM '+right.name);
  return {left,right,category:family.category,audience:'global',realPeople:false,
    title:pick(rng,['CAN','VS','PICK','WHO WINS']),source:'procedural'};
}
function strictIdea(raw,source){
  if(!raw||typeof raw!=='object'||!['left','right'].every(side=>{
    const l=raw[side];
    if(!l||typeof l.name!=='string'||!Number.isInteger(l.startBalls)||l.startBalls<race.MIN_START||l.startBalls>race.MAX_START||
      !Array.isArray(l.gates)||l.gates.length!==race.GATES)return false;
    const parsed=l.gates.map(race.parseGate);
    return parsed.every(Boolean)&&race.populations(l.startBalls,parsed).every(n=>n<=race.MAX_POPULATION);
  }))return null;
  // AI generates the matchup and legal mechanics. All displayed numbers and post claims come from
  // the actual inputs. No fabricated challenge statistics, result spoilers, or unsupported counts.
  if(source==='gemini'){
    if(raw.realPeople!==false||/\d/.test(raw.left.name+raw.right.name))return null;
  }
  const a=raw.left.startBalls,b=raw.right.startBalls;
  const left=race.teamName(raw.left.name),right=race.teamName(raw.right.name);
  if(left.length<2||right.length<2||left===right)return null;
  const hook=String(raw.title||'').toUpperCase();
  const A=a+' '+left,B=b+' '+right;
  const renderTitle=(x,y)=>hook.startsWith('CAN')?'CAN '+x+' BEAT '+y+'?':
    hook.startsWith('PICK')?'PICK: '+x+' OR '+y+'?':
    hook.includes('WHO WINS')?x+' VS '+y+'?':x+' VS '+y;
  const full=renderTitle(A,B);
  const title=full.length<=race.TITLE_MAX?full:renderTitle(a+' '+left.slice(0,11).trim(),b+' '+right.slice(0,11).trim());
  const generated={...raw,left:{...raw.left,name:left},right:{...raw.right,name:right},
    title,youtubeTitle:title,description:'Pick your side: '+a+' '+left+' or '+b+' '+right+'? Watch the simulated race.',
    hashtags:['marblerace','physics','satisfying','shorts'],pinnedComment:'Which side did you pick before the first gate?'};
  return source==='manual'?raw:generated;
}
function budgetedClient(client,memory){
  const configured=String(process.env.GEMINI_ALLOWED_MODELS||process.env.GEMINI_MODEL||'').split(',').map(s=>s.trim()).filter(Boolean);
  if(configured.length){
    if(!configured.every(s=>/^gemini-[a-zA-Z0-9.-]+$/.test(s)))throw new Error('Invalid GEMINI_ALLOWED_MODELS');
    client.allowedModels=new Set(configured);
  }
  const old=client.beforeGenerate;
  client.beforeGenerate=()=>{if(old)old();if(!memory.reserveApiRequest(dailyBudget()))throw Object.assign(new Error('Local Gemini daily request budget reached'),{budget:true});};
  return client;
}
class CreativeDirector{
  constructor({memory,producer,history,client,log=()=>{}}){
    this.memory=memory;this.producer=producer;this.history=history;this.client=budgetedClient(client,memory);this.log=log;
  }
  admit(raw,source){
    // Manual ideas retain established validation/repair policy, but still must be permanently novel.
    const value=source==='manual'?raw:strictIdea(raw,source);
    if(!value)return null;
    const policy=policyMod.loadPolicy();
    const v=this.producer.vet(value,policy);
    if(!v.ok)return null;
    const c=Object.assign(v.concept,{source});
    if(source!=='manual')c.publishingDirection=publishingDirection(raw,'race',STYLES[(c.left.startBalls+c.right.startBalls)%STYLES.length]);
    const keys=raceIdentity(c);
    return this.memory.add({family:'race',source,category:c.category,title:c.title,payload:c,keys});
  }
  importQueue(){
    if(!this.history.queue().length)return;
    this.history.takeFromQueue(raw=>{
      this.admit(raw,raw?.source==='gemini'?'gemini':'manual');
      return false; // SQLite has durably accepted it (or rejected duplicate/invalid); drain old queue.
    });
  }
  async refill(seed){
    this.importQueue();
    if(this.memory.queued('race')>=3)return;
    const recent=this.memory.recent('race',40);
    const counts=this.memory.categoryCounts('race').slice(0,30);
    if(this.client.available&&dailyBudget()>0&&this.memory.apiRemaining(dailyBudget())>0){
      try{
        const brief=fs.readFileSync(process.env.IDEA_INSTRUCTIONS_FILE||path.resolve(__dirname,'../../config/idea-instructions.md'),'utf8');
        const prompt=race.buildPrompt({instructions:brief,policy:policyMod.loadPolicy(),colorNames:Object.keys(loadPalettes().colors),recent:[],count:8})+
          '\nCreative direction: invent silly fictional objects, animals, food, impossible-number challenges, and playful rivalries. No real people or named brands in automatic ideas. At least three strong asymmetric challenges (one side 1–3 balls, other 24–100), different mechanics, understandable in one second. Never invent a winner or claim a count outside the limits. Avoid these remembered concepts: '+JSON.stringify(recent)+'\nCategory inventory: '+JSON.stringify(counts)+'\nDo not simply rename the same mechanical race.';
        const trend=await loadTrendSnapshot({dataDir:this.history.dir}).catch(()=>null);
        const schema=JSON.parse(JSON.stringify(race.IDEA_SCHEMA));
        Object.assign(schema.properties.ideas.items.properties,directionSchema());
        schema.properties.ideas.items.required.push('captionStyle');
        const out=await this.client.generateJsonWithRetry(prompt+'\nWrite captionHook as a short playful audience question, e.g. Which side are you backing? No numbers, facts, names, claims or spoilers. Choose a distinct captionStyle from '+STYLES.join(', ')+
          ' and only relevant hashtags from '+TAGS.join(', ')+'. Observed relevant tags on recent YouTube search results: '+JSON.stringify(trend?.tags?.map(t=>t.tag)||[])+'. The final text is grounded in the actual race. Do not invent trend claims.',
          {schema,temperature:1.0,maxOutputTokens:8192},2);
        let accepted=0;
        for(const raw of (Array.isArray(out?.ideas)?out.ideas.slice(0,8):[]))if(this.admit(raw,'gemini'))accepted++;
        this.log('Creative memory: Gemini accepted '+accepted+'/8 proposals; usage '+JSON.stringify(this.client.usage));
      }catch(e){if(e.fatal)this.client.apiKey='';this.log('Creative memory: Gemini unavailable; using local generation.');}
    }
    // Prefer under-represented categories without scanning historical payloads or spending tokens.
    const used=new Map(this.memory.categoryCounts('race').map(x=>[x.category,x.n]));
    for(let i=0;i<160&&this.memory.queued('race')<6;i++){
      const ordered=[...FAMILIES].sort((a,b)=>(used.get(a.category)||0)-(used.get(b.category)||0));
      const family=ordered[Math.floor(i/12)%ordered.length];
      if(this.admit(localIdea((seed+Math.imul(i+1,2654435761))>>>0,family.category),'procedural'))
        used.set(family.category,(used.get(family.category)||0)+1);
    }
  }
  async nextIdea(seed,jobKey){
    await this.refill(seed);
    // Never use a duplicate as a last-resort fallback. A finite generator can exhaust its space.
    const claimed=this.memory.claim('race',jobKey);
    if(!claimed)throw new Error('Creative memory: no new feasible idea after bounded generation');
    const c=claimed.payload;
    // Queued ideas must still comply with today's policy.
    if(!policyMod.screen(race.ideaTexts(c),{realPeople:c.realPeople},policyMod.loadPolicy()).ok){
      this.memory.transition(claimed.id,'claimed','rejected',{reason:'policy changed'});
      throw new Error('Queued idea rejected by current policy');
    }
    return {concept:c,notes:['Persistent creative idea #'+claimed.id+' ('+claimed.source+')'],ideaId:claimed.id};
  }
}
module.exports={CreativeDirector,localIdea,strictIdea,gatesFor,budgetedClient,dailyBudget,FAMILIES};
