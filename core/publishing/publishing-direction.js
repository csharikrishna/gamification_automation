'use strict';
// One shared publishing vocabulary. Generated copy is assembled from authoritative counts/rules,
// not untrusted AI claims. Gemini chooses a creative style and relevant tags, in the same idea call.
const STYLES=Object.freeze(['underdog','pick_side','curiosity','satisfying','challenge']);
const COMMON=['marblerace','physics','physicssimulation','satisfying','marbles','simulation'];
const MODE_TAGS={
  multiplication_vs_speed:['multiplication','mathchallenge','ballrace','speedchallenge'],
  factory_run:['marblerun','machines','ballrace','multiplication'],
  last_marble_standing:['survivalchallenge','lastonestanding','marbles'],
  one_life_challenge:['survivalchallenge','lastonestanding','marbles'],
  comeback_machine:['comeback','underdog','multiplication'],
  giant_vs_swarm:['giantvstiny','physicschallenge','underdog'],
  gravity_vs_chaos:['gravity','physicschallenge','science'],
  impossible_gate:['obstaclecourse','challenge','marblerun'],
  split_vs_shield:['physicschallenge','marbles','challenge'],
  race:['ballrace','multiplication','mathchallenge','underdog','challenge']
};
const TAGS=Object.freeze([...new Set([...COMMON,...Object.values(MODE_TAGS).flat()])]);
function cleanTag(s){return String(s||'').toLowerCase().replace(/^#/,'').trim();}
function allowedTags(mode){return [...new Set([...COMMON,...(MODE_TAGS[mode]||MODE_TAGS.race)])];}
// Permit a short AI-authored audience question, not a fabricated factual statement or outcome.
const QUESTION_WORDS=new Set('who which what can will would do does did you your the a an team teams side sides pick choose chose back backing choose think guess race races marble marbles ball balls win wins winner winning lose loses beat beats finish first last before after starts begins start begin end ends surprise surprises underdog favourite favorite ready for to of is are it this that our us in on or and really pull off makes make more better faster strongest smaller bigger'.split(' '));
function safeQuestion(value){
  if(typeof value!=='string')return null;
  const q=value.trim().replace(/\s+/g,' ');
  if(q.length<10||q.length>100||!(/^(who|which|what|can|will|would|do|does|did|are|is)\b/i.test(q))||!(/^[A-Za-z ]+\?$/.test(q)))return null;
  if(!q.slice(0,-1).toLowerCase().split(' ').every(word=>QUESTION_WORDS.has(word)))return null;
  return q;
}
function publishingDirection(raw={},mode='race',fallback='pick_side'){
  const style=STYLES.includes(raw.captionStyle)?raw.captionStyle:fallback;
  const allowed=allowedTags(mode);
  const tags=Array.isArray(raw.hashtags)?[...new Set(raw.hashtags.map(cleanTag).filter(t=>allowed.includes(t)))].slice(0,5):[];
  return {captionStyle:style,captionHook:safeQuestion(raw.captionHook),hashtags:tags};
}
function directionSchema(){
  return {captionStyle:{type:'STRING',enum:[...STYLES]},captionHook:{type:'STRING'},hashtags:{type:'ARRAY',items:{type:'STRING',enum:[...TAGS]}}};
}
function createCopy({left,right,mode='race',rule,direction={},trend=null,now=Date.now()}){
  const d=publishingDirection(direction,mode);
  const a=String(left.name),b=String(right.name),counts=Number.isInteger(left.count)&&Number.isInteger(right.count);
  const A=counts?left.count+' '+a:a,B=counts?right.count+' '+b:b;
  const smaller=counts&&left.count!==right.count?(left.count<right.count?A:B):null;
  const larger=smaller===A?B:A;
  const title=d.captionStyle==='underdog'&&smaller?'Can '+smaller+' beat '+larger+'?':
    d.captionStyle==='pick_side'?A+' or '+B+'?':A+' vs '+B+' — who wins?';
  const openers={underdog:smaller?'The numbers look unfair. Can the smaller team pull it off?':'Two teams. One race. Which side wins?',
    pick_side:'Pick your side before the first move.',curiosity:'Two different strategies. Which one works?',
    satisfying:'Watch the marbles in motion and pick your favourite.',challenge:'Choose a side before the race gets going.'};
  const question=d.captionHook||'Which team did you pick: '+a+' or '+b+'?';
  const description=[openers[d.captionStyle],A+' vs '+B+'.',rule,'A simulated marble competition. '+question].filter(Boolean).join(' ');
  const relevant=allowedTags(mode);
  const date=Date.parse(trend?.observedAt);
  const fresh=trend?.source==='youtube_data_api_recent_search'&&Number.isFinite(date)&&date<=now&&now-date<86400000;
  const observed=(fresh&&Array.isArray(trend.tags)?trend.tags:[]).filter(t=>t&&relevant.includes(t.tag)&&Array.isArray(t.videoIds)&&new Set(t.videoIds).size>=2&&t.videoIds.every(id=>/^[A-Za-z0-9_-]{11}$/.test(id)));
  const tags=[...new Set(['marblerace',...observed.map(t=>t.tag),...d.hashtags,...(MODE_TAGS[mode]||MODE_TAGS.race),'physics','satisfying'])].slice(0,5);
  const selected=observed.filter(t=>tags.includes(t.tag));
  return {youtubeTitle:title,description,hashtags:tags.map(t=>'#'+t),pinnedComment:question,
    publishing:{captionStyle:d.captionStyle,captionHookSource:d.captionHook?'creative_question':'factual_template',trendStatus:selected.length?'observed_recent_youtube_search':'evergreen_relevant',instagramTrendStatus:'not_verified',
      trendObservedAt:selected.length?trend.observedAt:null,trendRegion:selected.length?trend.region:null,
      trendEvidence:selected.map(t=>({tag:'#'+t.tag,videoIds:t.videoIds})),trendSource:selected.length?trend.source:null}};
}
const MODE_RULES={multiplication_vs_speed:'Cloning competes with speed; most laps wins.',factory_run:'Three factory stages; most completed runs wins.',
  last_marble_standing:'A shrinking arena tests which team survives.',one_life_challenge:'One hit can eliminate a marble. Who survives?',
  comeback_machine:'A large deficit unlocks the comeback cloning mechanism.',giant_vs_swarm:'A heavy marble competes with a swarm to damage barriers.',
  gravity_vs_chaos:'Different gravity rules change the race.',impossible_gate:'Three narrowing gates challenge the racers.',
  split_vs_shield:'Splitting marbles face protective shields.'};
module.exports={STYLES,TAGS,allowedTags,safeQuestion,publishingDirection,directionSchema,createCopy,MODE_RULES};
