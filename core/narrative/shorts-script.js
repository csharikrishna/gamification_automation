'use strict';
// A constrained script writer. Only verified mechanics, observed event types
// and authoritative results may form statements. AI can direct phrasing, never
// invent events, times, scores, winners, or change the simulation.
const HOOKS={
  multi_race:['Can one lane outgrow the other?','Pick a lane. Which rule wins?','Which multiplier race wins?'],
  multi_race_premium:['Which lane builds the bigger swarm?','Pick a side before the gates.','Which rule will take the lead?'],
  mob_multiplier_rush:['Which crowd wins the multiplier race?','Pick your side before the rush.','Which lane builds the stronger crowd?'],
  mega_plinko:['Which slots will the balls hit?','Can a ball hit the jackpot?','Watch where the balls land.'],
  sumo_arena:['Who survives the shrinking arena?','Which marble stays in the ring?','Pick a survivor before the knockouts.'],
  brick_breaker:['Can the swarm clear the board?','How much of the board will break?','Watch the brick wall crumble.'],
  marble_run:['Which marble reaches the finish?','Pick your racer before the descent.','Which marble navigates the course?'],
  canvas_tetris:['Can the stack reach the line target?','Will the blocks clear enough lines?','Watch the gaps in the stack.'],
  suika_game:['How big can the fruit get?','Can the fruit reach the target?','Watch for matching fruit.'],
  knife_hit:['Can the knives land without colliding?','Watch the gaps on the spinning target.','How many knives can land?'],
  multiplication_vs_speed:['Can multiplication beat speed?','More marbles or more speed?','Pick your side before the race.'],
  factory_run:['Which side reaches the factory finish?','Watch the machines on each lane.','Which factory route wins?'],
  last_marble_standing:['Which marble stays in play?','Who is the last marble standing?','Pick a survivor now.'],
  comeback_machine:['Can the trailing side come back?','Can the leader hold on?','Watch for a change in the lead.'],
  giant_vs_swarm:['Can the giant beat the swarm?','One giant or a swarm?','Which size has the advantage?'],
  gravity_vs_chaos:['Which side handles the changing forces?','Gravity or chaos? Pick a side.','Which marble team wins?'],
  impossible_gate:['Can the marbles pass the gate?','Which side gets through?','Watch the gate as the marbles approach.'],
  split_vs_shield:['Will splitting beat the shield?','Split or shield? Pick a side.','Which ability wins the challenge?'],
  one_life_challenge:['Who survives the one life challenge?','Can either side stay alive?','Pick your side before the danger.']
};
const EVENTS={
  multiplication:['The swarm is growing.','More marbles join the action.','The numbers are changing.'],
  lead:['A lead change.','The lead has switched.','A different side takes the lead.'],
  near_miss:['That was close.','A narrow escape.','Watch that near miss.'],
  shield_block:['The shield blocks a hit.','The shield takes the impact.','A hit is stopped by the shield.'],
  barrier_break:['The barrier breaks.','A barrier gives way.','There goes the barrier.'],
  tile_break:['A tile breaks.','The tile gives way.','One tile is down.'],
  brick_shatter:['A brick breaks.','The wall loses another brick.','There goes a brick.'],
  elimination:['A competitor is out.','One less competitor.','Another marble is eliminated.'],
  knockout:['A marble leaves the ring.','Another knockout.','One less survivor.'],
  course_stage:['A new stage is reached.','Through another stage.','The course moves to the next stage.'],
  comeback_trigger:['The comeback mechanic activates.','The comeback machine is in play.','Watch the comeback mechanic.'],
  gate:['A gate activates.','Watch that gate.','The gate is in play.']
};
const select=(arr,n)=>arr[(n>>>0)%arr.length];
function eventOptions(game,e){
  if(game==='mega_plinko'&&e.type==='gate')return e.tier===5?['A jackpot slot hit.','A ball lands in the jackpot.','There is a jackpot hit.']:['A ball reaches a slot.','Another slot hit.','Points are coming in.'];
  if(game==='marble_lab'&&e.type==='gate'){
    if(Number.isFinite(e.data?.newWidth))return ['A marble clears the narrow gate.','Can the next marble squeeze through?','Watch the narrow opening.'];
    if(Number.isFinite(e.data?.speedBoost))return ['A marble gets a speed boost.','The acceleration gate fires.','Can that boost change the race?'];
    if(Number.isSafeInteger(e.data?.added)&&e.data.added>0)return ['The gate adds '+e.data.added+' marbles.','That lane gains more marbles.','More marbles join the race.'];
    if(Number.isSafeInteger(e.data?.finishedCount)&&e.data.finishedCount>0)return ['A marble reaches the finish.','A finish crossing counts.','That side adds a finish.'];
  }
  if(game==='sumo_arena'&&e.type==='knockout'&&Number.isSafeInteger(e.remaining)&&e.remaining>=0)return [e.remaining+' competitors remain.','The ring has '+e.remaining+' left.','Who survives the next knockout?'];
  if(game==='knife_hit'&&e.type==='gate')return ['An apple gets sliced.','That throw hits an apple.','A clean apple slice.'];
  if(game==='knife_hit'&&e.type==='bounce'&&e.impactForce===2.4)return ['Another knife lands.','The blade sticks in the target.','That throw finds a gap.'];
  if(game==='knife_hit'&&e.type==='tally')return ['A knife is deflected.','A collision at the target.','The knife hits an obstacle.'];
  if(game==='suika_game'&&e.type==='multiplication_major')return ['A fruit merge.','Two fruits combine.','A bigger fruit forms.'];
  // The generic audio-only gate cue does not always mean a physical gate.
  if(['knife_hit','canvas_tetris','suika_game'].includes(game)&&e.type==='gate')return null;
  if(game==='canvas_tetris'&&['gate_chime','multiplication_major'].includes(e.type)){
    const n=e.type==='multiplication_major'?4:({523.25:1,659.25:2,783.99:3})[e.frequency];
    if(n)return [n+(n===1?' line cleared.':' lines cleared.'),'A '+['','single','double','triple','four-line'][n]+' clear.','The stack drops by '+n+(n===1?' line.':' lines.')];
    return ['Lines clear.','Watch the lines disappear.','A clearing move.'];
  }
  if(e.type==='lead'&&!(e.data?.leadChanges>0))return null;
  return EVENTS[e.type]||null;
}
function resultText(game,r){
  if(r?.isDraw)return 'A draw.';
  if(game==='mega_plinko'&&Number.isSafeInteger(r.jackpotHits))return 'Jackpot hits: '+r.jackpotHits+'.';
  if(game==='brick_breaker'&&Number.isFinite(r.clearedPct))return r.clearedPct+' percent cleared.';
  if(game==='canvas_tetris'&&Number.isSafeInteger(r.lines))return r.lines+' lines cleared.';
  if(game==='suika_game'&&/^[A-Za-z ]{1,20}$/.test(r.highestFruit||''))return 'Largest fruit: '+r.highestFruit+'.';
  if(game==='knife_hit'&&Number.isSafeInteger(r.knivesLanded))return r.knivesLanded+' knives landed.';
  // A timed-out solo challenge is not announced as a victory.
  if(!['mega_plinko','brick_breaker','canvas_tetris','suika_game','knife_hit'].includes(game)
    &&typeof r?.winner==='string'&&/^[A-Za-z0-9 -]{1,28}$/.test(r.winner))return r.winner+' wins.';
  return 'The result is in.';
}
const ms=t=>Math.round(t*1000);
const words=s=>s.trim().split(/\s+/).length;
function storyOptions({game,experience,events,result,duration,finishTime,seed}){
  if(!Number.isFinite(duration)||!Number.isFinite(finishTime)||finishTime<=0||finishTime>duration+.02||!result?.isFinished||!Array.isArray(events))throw Error('Invalid script evidence');
  const end=ms(duration),finish=Math.min(end,Math.ceil(finishTime*1000));
  const hook=HOOKS[experience||game]||['Which challenge will succeed?','Watch the opening move.','What happens next?'];
  const slots=[{kind:'hook',startMs:0,endMs:Math.min(3200,finish-250),options:hook}];
  // Events are on the output/video clock; only use events after their visible
  // timestamp and leave at least 800 ms of silence between commentary windows.
  const eligible=events.map((e,index)=>({e,index})).filter(({e})=>Number.isFinite(e.time)&&e.time>=0&&e.time<finishTime&&eventOptions(game,e));
  const spacing=duration>=40?7500:duration>=22?5500:4000;
  let after=slots[0].endMs+1000,lastType=null;const uses=new Map();
  const limit=duration>=40?6:duration>=22?4:2;
  for(let i=0;i<limit;i++){
    const candidates=eligible.filter(({e})=>ms(e.time)>=after&&ms(e.time)+2400<=finish-350&&(uses.get(eventOptions(game,e).join('|'))||0)<2);
    if(!candidates.length)break;
    const window=candidates.filter(({e})=>ms(e.time)<=ms(candidates[0].e.time)+1500);
    const chosen=window.find(({e})=>e.type!==lastType&&e.type!=='gate')||window.find(({e})=>e.type!==lastType)||window[0];
    const start=Math.ceil(chosen.e.time*1000),options=eventOptions(game,chosen.e);
    slots.push({kind:'event',eventIndex:chosen.index,eventType:chosen.e.type,startMs:start,endMs:start+2400,options});
    uses.set(options.join('|'),(uses.get(options.join('|'))||0)+1);
    after=start+Math.max(spacing,3400);lastType=chosen.e.type;
  }
  if(end-finish>=650)slots.push({kind:'result',startMs:finish,endMs:end,options:[resultText(game,result)]});
  if(slots[0].endMs<=0)throw Error('No hook window');
  return {version:1,seed,slots};
}
function compileStory(rounds,choiceLists=null,source='procedural'){
  let offset=0,seconds=0;const cues=[]; const openings=[];const used=new Set();
  rounds.forEach((r,i)=>{
    const s=r.story;if(!s||s.version!==1||s.seed!==r.seed||!Array.isArray(s.slots)||!s.slots.length)throw Error('Missing story evidence');
    const selected=choiceLists?.[i];
    if(selected&&(!Array.isArray(selected)||selected.length!==s.slots.length))throw Error('Invalid script choices');
    let previous=0;
    s.slots.forEach((slot,k)=>{
      const {startMs,endMs,options}=slot;
      if(!Number.isInteger(startMs)||!Number.isInteger(endMs)||startMs<previous||endMs<=startMs||endMs>ms(r.duration)||!Array.isArray(options)||!options.length||
        options.some(t=>typeof t!=='string'||t.length>100||/[\r\n<>]/.test(t)||words(t)>12)||!['hook','event','result'].includes(slot.kind))throw Error('Invalid story slot');
      if(slot.kind==='result'&&startMs<Math.ceil(r.finishTime*1000))throw Error('Premature result script');
      let choice=selected?selected[k]:(r.seed+i+k)%options.length;
      if(!selected&&slot.kind!=='result')for(let n=0;n<options.length&&used.has(options[choice]);n++)choice=(choice+1)%options.length;
      if(!Number.isInteger(choice)||choice<0||choice>=options.length)throw Error('Invalid script choice');
      const phrase=options[choice];used.add(phrase);
      const text=slot.kind==='hook'&&i>0?'Round '+(i+1)+'. '+phrase:phrase; previous=endMs;
      const cue={round:i+1,kind:slot.kind,startMs:offset+startMs,endMs:Math.min(ms(seconds+r.duration),offset+endMs),text,choice};
      if(slot.kind==='event')Object.assign(cue,{eventIndex:slot.eventIndex,eventType:slot.eventType});
      if(slot.kind==='hook')openings.push(text);
      cues.push(cue);
    });
    seconds+=r.duration;offset=ms(seconds);
  });
  return {version:1,source,hook:openings[0],cues};
}
function validateScript(rounds,script){
  if(!script||!['procedural','gemini'].includes(script.source)||!Array.isArray(script.cues))throw Error('Invalid script');
  const choices=rounds.map((_,i)=>script.cues.filter(c=>c.round===i+1).map(c=>c.choice));
  if(JSON.stringify(compileStory(rounds,choices,script.source))!==JSON.stringify(script))throw Error('Script evidence mismatch');
}
const stamp=n=>String(Math.floor(n/3600000)).padStart(2,'0')+':'+String(Math.floor(n/60000)%60).padStart(2,'0')+':'+String(Math.floor(n/1000)%60).padStart(2,'0')+','+String(n%1000).padStart(3,'0');
function toSrt(script){return script.cues.map((c,i)=>[i+1,stamp(c.startMs)+' --> '+stamp(c.endMs),c.text,''].join('\n')).join('\n')+'\n';}
module.exports={HOOKS,storyOptions,compileStory,validateScript,toSrt,select};
