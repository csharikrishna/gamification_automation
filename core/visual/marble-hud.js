// Internal component; loaded before its consumer in the browser and required in Node.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory;
  else root.createMarbleHUD = factory;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (clamp) {
  'use strict';
  const TITLES = { multiplication_vs_speed: 'CLONES vs SPEED', giant_vs_swarm: 'GIANT vs SWARM',
    gravity_vs_chaos: 'NORMAL vs CHAOS GRAVITY', comeback_machine: 'UNDERDOG vs FAVORITE',
    last_marble_standing: 'SURVIVAL ARENA', split_vs_shield: 'SPLIT vs SHIELD',
    impossible_gate: 'SHRINKING GATES', one_life_challenge: 'ONE LIFE ONLY' };
  const PREMISES = Object.freeze({ multiplication_vs_speed:'CLONE OR OUTRUN?', giant_vs_swarm:'SIZE OR NUMBERS?',
    gravity_vs_chaos:'WHICH GRAVITY WINS?', comeback_machine:'CAN THE UNDERDOG CATCH UP?',
    last_marble_standing:'WHO SURVIVES?', split_vs_shield:'SPLIT OR BLOCK?',
    impossible_gate:'WHO GETS THROUGH?', one_life_challenge:'WHO SURVIVES?' });
  const NAMES = { multiplication_vs_speed: ['CLONES','SPEED'], giant_vs_swarm: ['GIANT','SWARM'],
    gravity_vs_chaos: ['NORMAL','CHAOS'], comeback_machine: ['UNDERDOG','FAVORITE'],
    split_vs_shield: ['SPLIT','SHIELD'] };
  // Layout depends on the loaded font and target canvas, never on animation age.
  // Bound per-context metadata (not bitmap surfaces); old contexts remain collectible.
  const LAYOUT_LIMIT=256, layouts=new WeakMap();
  function cachedLayout(ctx,key,build){
    const fonts=typeof document!=='undefined'?document.fonts:null;
    let cache=layouts.get(ctx);
    if(!cache){cache={entries:new Map(),hits:0,misses:0,fontState:fonts?.status};layouts.set(ctx,cache);}
    if(cache.fontState!==fonts?.status){cache.entries.clear();cache.fontState=fonts?.status;}
    if(fonts?.status==='loading'){cache.misses++;return build();}
    const found=cache.entries.get(key);
    if(found){cache.hits++;return found;}
    cache.misses++;const value=build();
    if(cache.entries.size>=LAYOUT_LIMIT)cache.entries.delete(cache.entries.keys().next().value);
    cache.entries.set(key,value);return value;
  }
  function layoutStats(ctx){
    const cache=layouts.get(ctx);
    return {entries:cache?.entries.size||0,hits:cache?.hits||0,misses:cache?.misses||0,limit:LAYOUT_LIMIT};
  }
  function clearLayouts(ctx){layouts.delete(ctx);}
  const fontString=n=>'900 '+n+'px "Inter", "Segoe UI", Arial, sans-serif';
  const EVENT_MOTIONS=Object.freeze({comeback_trigger:'unlock',barrier_break:'impact',tile_break:'impact',
    tile_boost:'speed',multiplication:'clone',gravity_shift:'flip',elimination:'impact',lead:'lead',
    shield_block:'shield',gate:'release',course_stage:'stage',near_miss:'release'});
  function shortScore(n) {
    return Number.isFinite(n) ? (Number.isInteger(n) ? String(n) : n.toFixed(1)) : '–';
  }
  function scoreUnit(state) {
    if (state.arena?.course && state.winCondition === 'most_laps') return 'COMPLETED RUNS';
    return ({ most_laps: 'LAPS', barrier_damage: 'DAMAGE', last_standing: 'ALIVE',
      first_to_finish: 'FINISHED' })[state.winCondition] || 'POINTS';
  }
  function teamScore(state, team) {
    return state.winCondition === 'last_standing' ? team.activeCount :
      state.winCondition === 'first_to_finish' ? team.finishedCount : team.metric;
  }
  // Only factual current-state stakes, never a prediction derived from the
  // offline winner or an artificially fabricated tension event.
  function competitionStakes(state){
    if(state.isFinished||!Array.isArray(state.teams)||state.teams.length!==2)return null;
    const [left,right]=state.teams;
    const a=teamScore(state,left),b=teamScore(state,right);
    if(!Number.isFinite(a)||!Number.isFinite(b)||a<=0||b<=0)return null;
    if(state.winCondition==='last_standing'){
      return a===1&&b===1?'FINAL TWO':null;
    }
    const remaining=state.durationSeconds-state.simTime;
    if(!Number.isFinite(remaining)||remaining<0||remaining>Math.min(5,state.durationSeconds*.4))return null;
    if(a===b)return 'TIED';
    const gap=Math.abs(a-b);
    if(state.winCondition==='most_laps'&&gap===1)return state.arena?.course?'1 RUN APART':'1 LAP APART';
    if(state.winCondition==='first_to_finish'&&gap===1)return '1 FINISH APART';
    if(state.winCondition==='barrier_damage'&&gap>=.1&&gap/Math.max(a,b)<=.1)return shortScore(gap)+' DAMAGE APART';
    return null;
  }
  function rulesText(state) {
    if (state.winCondition === 'last_standing') return 'MOST SURVIVORS WIN';
    const target = Number.isFinite(state.targetScore) && state.targetScore > 0 ? shortScore(state.targetScore) : null;
    if (state.winCondition === 'barrier_damage') return target ? 'FIRST TO ' + target + ' DAMAGE WINS' : 'MOST DAMAGE WINS';
    if (state.winCondition === 'most_laps') return target ? 'FIRST TO ' + target + ' LAPS WINS' : 'MOST LAPS WINS';
    if (state.winCondition === 'first_to_finish') return 'FIRST TO ' + state.finishTarget + ' · OR MOST AT TIME LIMIT';
    return 'MOST POINTS WINS';
  }
  function comebackRule(state) {
    const threshold = state.concept?.rules?.comebackThreshold;
    if (state.scoringVersion === 2 && Number.isFinite(threshold) && threshold > 0 && threshold <= 1)
      return `${Number((threshold*100).toFixed(2))}% BEHIND UNLOCKS CLONES · MOST LAPS`;
    return 'COMEBACK BOOST · ' + rulesText(state);
  }
  // One event-driven caption at most. Repetitive contacts and generic gate
  // names never become headline text. No narrative forecast can reveal a winner.
  function currentMoment(state) {
    if (state.isFinished) return null;
    const events = state.events || [];
    const now = state.simTime;
    let best = null;
    for (let i = events.length - 1; i >= 0; i--) {
      const e = events[i];
      const age = now - e.time;
      if (age > 1.15) break;
      if (age < 0) continue;
      let entry;
      // Allocate only the matching caption, not an entire lookup table for every bounce.
      switch(e.type){
        case 'comeback_trigger': entry=[state.mode==='comeback_machine'&&Number.isInteger(e.data?.reinforcements)&&e.data.reinforcements>0
          ? '+'+e.data.reinforcements+' BALLS!':'FACTORY UNLOCKED!',10];break;
        case 'barrier_break': entry=['BLOCK SMASHED!',8];break;
        case 'tile_break': entry=[state.mode==='last_marble_standing'?'BUMPER SHATTERED!':'TILE SHATTERED!',7];break;
        case 'tile_boost': entry=['BOOST!',3];break;
        case 'multiplication': {const delta=e.data?.delta||1;entry=['+'+delta+(delta===1?' CLONE':' CLONES'),4];break;}
        case 'gravity_shift':entry=[e.data?.gy<0?'GRAVITY FLIPS!':'GRAVITY SHIFTS',6];break;
        case 'elimination':entry=['OUT!',2];break;
        case 'lead':if(e.data?.leadChanges>0)entry=['LEAD CHANGE!',5];break;
        case 'shield_block':if(state.mode==='split_vs_shield')entry=['SHIELD BLOCK!',6];break;
        case 'gate':
          if(state.mode==='impossible_gate'){
            if(e.data?.gateId==='finish_gate')entry=['MADE IT THROUGH!',8];
            else if(typeof e.data?.gateId==='string'&&e.data.gateId.startsWith('narrow_gate_')&&Number.isFinite(e.data.newWidth))entry=['GATE CLEARED!',5];
          }break;
        case 'course_stage':entry=[e.data?.label||'NEXT CHAMBER',6];break;
        case 'near_miss':
          if(state.mode==='impossible_gate'&&typeof e.data?.gateId==='string'&&e.data.gateId.startsWith('narrow_gate_')&&
            Number.isFinite(e.data.clearance)&&e.data.clearance>=0&&e.data.clearance<8)entry=['BARELY THROUGH!',7];
          break;
      }
      if(!entry)continue;
      const priority = entry[1] - age * 2;
      if (!best || priority > best.priority) best = { text: entry[0], priority, eventId: e.id, age, motion:EVENT_MOTIONS[e.type]||'normal',
        color: state.teams?.find(t => t.id === e.teamId)?.color || '#e5e7eb' };
    }
    return best;
  }
  function text(ctx, value, x, y, width, size, color, align = 'center', uiScale = 1, drawScale=1) {
    const valueString = String(value);
    ctx.textAlign = align; ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    const layout=cachedLayout(ctx,JSON.stringify(['line',valueString,width,size,uiScale]),()=>{
      const minFont=Math.max(9,Math.round(22*uiScale));
      let font=Math.max(minFont,Math.round(size*uiScale));
      do{ctx.font=fontString(font);if(ctx.measureText(valueString).width<=width||font<=minFont)break;font-=2;}while(font>minFont);
      return {font:fontString(font)};
    });
    ctx.font=layout.font;
    ctx.fillText(valueString, x, y, width/Math.max(1,drawScale));
  }
  function drawMobileMarbleHUD(ctx, state, w, h, videoTime, theme, opts = {}) {
    if (!state.teams?.length) return;
    const uiScale = clamp(w / 1080, 0.32, 1.5);
    const v = { x: w * 0.035, y: h * 0.185, width: w * 0.835, height: h * 0.655 };
    const center = v.x + v.width / 2;
    const light = theme === 'light_clean';
    const primary = light ? '#102034' : '#f1f5ff';
    const muted = light ? '#465970' : '#bdcbdc';
    const card = light ? '#e6edf4' : '#142237';
    const done = state.isFinished === true;
    const winner = done ? state.teams.find(t => t.id === state.result?.winnerId) : null;
    const opening = !done && videoTime < 1.35;
    const names = NAMES[state.mode];
    const name = (t, i) => names?.[i] || t.label;
    const headline = done ? (winner ? name(winner, state.teams.indexOf(winner)) + ' — WINNER' : 'DRAW')
      : opening ? state.concept?.openingHook?.headline || TITLES[state.mode] || 'WHO WINS?'
        : TITLES[state.mode] || 'WHO WINS?';
    if (opts.presentation === 'cinematic' || state.arena?.course) {
      return drawCinematicMarbleHUD(ctx, state, w,h,videoTime,theme,opts,
        {v,center,primary,muted,done,winner,opening,names,name,headline,uiScale});
    }
    ctx.save();
    text(ctx, headline, center, h * 0.055, v.width, opening ? 76 : 61, winner?.color || primary, 'center', uiScale);
    const gap = 14 * uiScale, cardWidth = (v.width - gap * (state.teams.length - 1)) / state.teams.length;
    const y = h * 0.083, cardH = h * 0.060;
    state.teams.forEach((team, i) => {
      const x = v.x + i * (cardWidth + gap);
      ctx.fillStyle = card; ctx.fillRect(x, y, cardWidth, cardH);
      ctx.fillStyle = team.color; ctx.fillRect(x, y, Math.max(3, 7 * uiScale), cardH);
      text(ctx, name(team, i), x + 20 * uiScale, y + 25 * uiScale, cardWidth - 34 * uiScale, 31, primary, 'left', uiScale);
      const population = state.winCondition === 'most_laps' && ['multiplication_vs_speed','comeback_machine'].includes(state.mode);
      const shown = opening ? team.initialCount : teamScore(state, team);
      kineticScoreText(ctx, shortScore(shown), x + 20 * uiScale, y + cardH * 0.68, cardWidth * 0.54, 63, primary,
        opening ? 1 : opts.scoreMotion?.[team.id] ?? 1, 'left', uiScale);
      const unit = opening ? 'START BALLS' : scoreUnit(state);
      text(ctx, unit, x + cardWidth - 13 * uiScale, y + cardH * 0.68, cardWidth * 0.42, 26, muted, 'right', uiScale);
      if (!opening && population) text(ctx, team.activeCount + ' BALLS', x + cardWidth - 13 * uiScale, y + 25 * uiScale,
        cardWidth * 0.44, 24, team.color, 'right', uiScale);
    });
    const remaining = Math.max(0, state.durationSeconds - state.simTime);
    const rule = done ? 'FINAL RESULT' : (opening && state.mode === 'comeback_machine' ? comebackRule(state) : rulesText(state)) + '  ·  ' + Math.ceil(remaining) + 's';
    text(ctx, rule, center, h * 0.158, v.width, 33, muted, 'center', uiScale);
    if (!opening && !done) {
      const moment = currentMoment(state);
      if (moment) text(ctx, moment.text, center, h * 0.178, v.width, 27, moment.color, 'center', uiScale);
    }
    ctx.restore();
  }
  // Typography lives in the existing HUDRenderer, not an independent overlay.
  // Motion changes scale/position/opacity only: the displayed values are
  // authoritative at every frame, not interpolated fake score counters.
  function kineticPose(age,duration=1,kind='normal'){
    const t=clamp(Number.isFinite(age)?age:duration,0,duration);
    const enter=clamp(t/(kind==='winner'||kind==='opening'?.30:.20),0,1);
    const ease=1-Math.pow(1-enter,3);
    const pulse=t<.42?Math.sin(Math.PI*clamp(t/.42,0,1))*(1-enter*.65):0;
    const impact=['impact','unlock','clone','winner','opening'].includes(kind);
    const pose={alpha:.82+.18*ease,scale:.90+.10*ease+(impact?.09*pulse:0),
      offset:(kind==='flip'?-6:8)*(1-ease)};
    // Keep the existing public normal-pose contract for compatibility.
    if(kind!=='normal'){
      pose.rotation=kind==='flip'?-.045*(1-ease):0;
      pose.skew=kind==='speed'?.10*(1-ease):0;
    }
    return pose;
  }
  function scorePopPose(age){
    const t=clamp(Number.isFinite(age)?age:1,0,1);
    if(t>=.28)return {alpha:1,scale:1,offset:0};
    const decay=Math.exp(-t*13);
    return {alpha:1,scale:1+.10*decay,offset:-2*decay};
  }
  function kineticScoreText(ctx,value,x,y,width,size,color,age,align='center',uiScale=1){
    const pose=scorePopPose(age);
    if(pose.scale===1)return text(ctx,value,x,y,width,size,color,align,uiScale);
    ctx.save();ctx.translate(x,y+pose.offset*uiScale);ctx.scale(pose.scale,pose.scale);
    text(ctx,value,0,0,width,size,color,align,uiScale,pose.scale);ctx.restore();
  }
  function kineticText(ctx,value,x,y,width,size,color,age,uiScale=1,kind='normal'){
    const pose=kineticPose(age,1,kind);
    if(pose.scale===1&&!pose.rotation&&!pose.skew)return text(ctx,value,x,y,width,size,color,'center',uiScale);
    ctx.save();ctx.globalAlpha=pose.alpha;
    ctx.translate(x,y+pose.offset*uiScale);ctx.scale(pose.scale,pose.scale);
    if(pose.rotation&&typeof ctx.rotate==='function')ctx.rotate(pose.rotation);
    if(pose.skew&&typeof ctx.transform==='function')ctx.transform(1,0,-pose.skew,1,0,0);
    text(ctx,value,0,0,width,size,color,'center',uiScale,pose.scale);ctx.restore();
  }
  // Short, bounded accents. No per-frame random, blur, bitmap layers or full-screen flashes.
  // All strokes stay on the caption baseline, inside the allocated title width.
  function motionAccent(ctx,x,y,width,size,color,age,kind,uiScale){
    if(!['opening','winner','unlock','clone','speed','impact','shield','release','lead','stage'].includes(kind)||age<0||age>=.42)return;
    const t=clamp(age/.42,0,1),fade=(1-t)*(1-t);
    const half=Math.min(width*.46,Math.max(18,size*uiScale*3.2));
    const baseline=y+size*uiScale*.38;
    ctx.save();ctx.strokeStyle=color;ctx.globalAlpha=.65*fade;
    ctx.lineWidth=Math.max(1,2*uiScale);ctx.lineCap='round';ctx.lineJoin='round';
    ctx.beginPath();
    if(kind==='speed'||kind==='lead'||kind==='stage'){
      for(let i=0;i<3;i++){
        const len=half*(.16+i*.08),offset=half*(.52+t*.36);
        ctx.moveTo(x-offset,baseline-i*3*uiScale);ctx.lineTo(x-offset+len,baseline-i*3*uiScale);
        ctx.moveTo(x+offset-len,baseline-i*3*uiScale);ctx.lineTo(x+offset,baseline-i*3*uiScale);
      }
    }else if(kind==='impact'){
      for(let i=0;i<5;i++){const dx=(i-2)*half*.32,dy=(i%2?1:-1)*3*uiScale;
        ctx.moveTo(x+dx,baseline);ctx.lineTo(x+dx*(1+t*.22),baseline+dy*(1+t));}
    }else if(kind==='shield'||kind==='release'){
      const extent=half*(.28+.62*t);
      for(const side of [-1,1]){
        ctx.moveTo(x+side*extent,baseline-7*uiScale);ctx.lineTo(x+side*(extent+5*uiScale),baseline-3*uiScale);
        ctx.lineTo(x+side*extent,baseline+1*uiScale);}
    }else{
      const extent=half*(.35+.65*t);
      for(const side of [-1,1]){
        ctx.moveTo(x+side*extent*.25,baseline);
        ctx.lineTo(x+side*extent*.48,baseline);
        ctx.lineTo(x+side*extent*.58,baseline-4*uiScale*(1-t));
        ctx.lineTo(x+side*extent*.74,baseline+2*uiScale*(1-t));
        ctx.lineTo(x+side*extent,baseline);
      }
    }
    ctx.stroke();ctx.restore();
  }
  function kineticWords(ctx,value,x,y,width,size,color,age,accent,uiScale=1,kind='normal'){
    const phrase=String(value).trim();
    const layout=cachedLayout(ctx,JSON.stringify(['words',phrase,width,size,uiScale]),()=>{
      const words=phrase.split(/\s+/),minFont=Math.max(9,Math.round(22*uiScale));
      let font=Math.max(minFont,Math.round(size*uiScale)),widths,gap,total;
      do{
        ctx.font=fontString(font);widths=words.map(word=>ctx.measureText(word).width);
        gap=Math.max(4,font*.22);total=widths.reduce((a,b)=>a+b,0)+gap*(words.length-1);
        if(total<=width||font<=minFont)break;font-=2;
      }while(font>minFont);
      const fit=Math.min(1,width/Math.max(1,total));
      return {words,font:fontString(font),widths:widths.map(n=>n*fit),gap:gap*fit,total:total*fit,
        vsIndex:words.findIndex(w=>w.toLowerCase()==='vs')};
    });
    const {words,font,widths,gap,total,vsIndex}=layout;
    motionAccent(ctx,x,y,width,size,Array.isArray(accent)?color:accent||color,age,kind,uiScale);
    if(words.length<2)return kineticText(ctx,phrase,x,y,width,size,color,age,uiScale,kind);
    ctx.save();let px=x-total/2;
    for(let i=0;i<words.length;i++){
      const word=words[i],pose=kineticPose(Math.max(0,age-Math.min(i,4)*.045),1,kind);
      ctx.save();ctx.globalAlpha=pose.alpha;
      ctx.translate(px+widths[i]/2,y+pose.offset*uiScale);
      ctx.scale(pose.scale,pose.scale);
      if(pose.rotation&&typeof ctx.rotate==='function')ctx.rotate(pose.rotation);
      if(pose.skew&&typeof ctx.transform==='function')ctx.transform(1,0,-pose.skew,1,0,0);
      ctx.font=font;ctx.textAlign='center';ctx.textBaseline='middle';
      const wordAccent=Array.isArray(accent)?(vsIndex>=0&&i!==vsIndex?accent[i<vsIndex?0:1]:null):accent;
      ctx.fillStyle=wordAccent&&(Array.isArray(accent)||/\d/.test(word)||word==='WINNER')?wordAccent:color;
      ctx.fillText(word,0,0,(widths[i]+2)/Math.max(1,pose.scale));ctx.restore();
      px+=widths[i]+gap;
    }
    ctx.restore();
  }

  // A visual key for the real starting populations. This is a HUD diagram,
  // not extra simulated marbles. Cap symbols so large swarms remain readable.
  function drawOpeningPopulation(ctx, state, team, x, y, width, uiScale) {
    const count = team.initialCount;
    if (!Number.isInteger(count) || count < 1) return;
    const specs = state.concept?.competitors || [];
    const actualRadius = specs.find(t=>t.id===team.id)?.radius;
    const maxRadius = Math.max(1,...specs.map(t=>Number.isFinite(t.radius)?t.radius:0));
    // Shared scale for the schematic; a giant really looks larger. The count
    // is exact in the headline; the overflow notation explains the omitted dots.
    const shown = Math.min(count, 10);
    const overflow = count - shown;
    const dotsWidth = width * (overflow > 0 ? .67 : 1);
    const radius = Math.min(22 * uiScale * (Number.isFinite(actualRadius)?actualRadius/maxRadius: .65),
      dotsWidth / (shown * 2.8));
    const step = radius * 2.8;
    const cx = x - (overflow > 0 ? width*.15 : 0);
    ctx.save();
    for (let i = 0; i < shown; i++) {
      const px=cx+(i-(shown-1)/2)*step;
      ctx.fillStyle=team.color;ctx.beginPath();ctx.arc(px,y,radius,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='rgba(255,255,255,.65)';ctx.beginPath();
      ctx.arc(px-radius*.27,y-radius*.30,radius*.20,0,Math.PI*2);ctx.fill();
    }
    if (overflow > 0) text(ctx,'+'+overflow,x+width*.34,y,width*.32,30,team.color,'center',uiScale);
    ctx.restore();
  }

  function payoffDetail(state) {
    if (!state.isFinished || !state.result?.winnerId) return null;
    const a=state.result.winningScore,b=state.result.losingScore;
    if (!Number.isFinite(a)||!Number.isFinite(b)||a<=b) return null;
    const gap=Number((a-b).toFixed(1));
    if (state.winCondition==='last_standing') return a===1&&b===0?'LAST SURVIVOR':shortScore(gap)+' MORE SURVIVORS';
    if (state.winCondition==='most_laps') return 'WINS BY '+shortScore(gap)+(state.arena?.course?(gap===1?' RUN':' RUNS'):(gap===1?' LAP':' LAPS'));
    if (state.winCondition==='barrier_damage') return 'WINS BY '+shortScore(gap)+' DAMAGE';
    if (state.winCondition==='first_to_finish') return shortScore(gap)+(gap===1?' MORE FINISHER':' MORE FINISHERS');
    return null;
  }

  // Whole numbers read faster than "414.2". Keep one decimal only when
  // rounding would make two different scores look tied.
  function readableScores(scores) {
    const ok=scores.every(Number.isFinite);
    const rounded=scores.map(s=>Number.isFinite(s)?Math.round(s):s);
    const falseTie=ok&&scores.length===2&&rounded[0]===rounded[1]&&scores[0]!==scores[1];
    return scores.map((s,i)=>falseTie?shortScore(Number(s.toFixed(1))):shortScore(rounded[i]));
  }
  // Each side's own track toward the target: the finish line is the right end.
  function progressBar(ctx,x,y,width,height,color,fraction) {
    const f=Number.isFinite(fraction)?Math.max(0,Math.min(1,fraction)):0;
    ctx.fillStyle='rgba(255,255,255,.16)';ctx.fillRect(x,y,width,height);
    ctx.fillStyle=color;ctx.fillRect(x,y,width*f,height);
  }
  function leadBar(ctx,x,y,width,height,teams,scores) {
    const a=Math.max(0,Number.isFinite(scores[0])?scores[0]:0), b=Math.max(0,Number.isFinite(scores[1])?scores[1]:0);
    const share=a+b>0?a/(a+b):.5;
    const split=x+width*Math.min(.97,Math.max(.03,share));
    ctx.fillStyle=teams[0].color;ctx.fillRect(x,y,split-x,height);
    ctx.fillStyle=teams[1].color;ctx.fillRect(split,y,x+width-split,height);
    ctx.fillStyle='#ffffff';ctx.fillRect(split-height*.4,y-height*.5,height*.8,height*2);
  }

  // Mixed production uses readable units and a stable score, not a timer-
  // dependent replacement of the objective. The existing standalone HUD is
  // preserved for historical, explicit/manual render callers.
  function drawClearHUD(ctx,state,opts,meta,videoTime) {
    const {v,center,primary,muted,done,winner,uiScale}=meta;
    const angle=opts.episode.angle;
    const teams=state.teams;
    const T=globalThis.EpisodeTypography;
    if(!T)return false;
    const damage=state.winCondition==='barrier_damage', laps=state.winCondition==='most_laps';
    const course=!!state.arena?.course;
    const unit=damage?'damage':laps?(course?'runs':'laps'):state.winCondition==='last_standing'?'balls left':state.winCondition==='first_to_finish'?'finished':'points';
    const target=Number.isFinite(state.targetScore)&&state.targetScore>0?state.targetScore:null;
    const goal=target?'First to '+shortScore(target)+' '+unit+' wins':damage?'Most block damage wins':laps?(course?'Most completed runs wins':'Most trips to the finish wins'):
      state.winCondition==='last_standing'?'Most surviving balls wins':state.winCondition==='first_to_finish'?'First to '+state.finishTarget+' finishes wins':'Most points wins';
    const detail=damage?'Block numbers = strength left':laps?(course?'One run = through all stages':'One lap = one trip to the finish'):
      state.winCondition==='last_standing'?'Keep your balls in the arena':state.winCondition==='first_to_finish'?'If time runs out, most finishes wins':'Watch the score as balls move';
    // Target races show the finish line and both 0 / N counters from the first
    // frame, so no score is ever earned while hidden. Other modes keep the
    // starting-count opening.
    const opening=!done&&!target&&videoTime<2.6;
    const intro=!done&&target&&videoTime<2.6;
    // Short staggered entrance (about half a second): rows fade and rise into
    // place, progress tracks sweep open. Presentation only; physics is untouched.
    const enter=start=>{
      if(!target||done)return 1;
      const t=Math.max(0,Math.min(1,(videoTime-start)/.42));
      return 1-Math.pow(1-t,3);
    };
    const round=opts.episode.count>1?'Round '+opts.episode.index+'/'+opts.episode.count+' · ':'';
    const winName=winner?angle.names[teams.indexOf(winner)]:null;
    const winLabel=winName?(winName+(/s$/i.test(winName)&&!/(ss|chaos)$/i.test(winName)?' win!':' wins!')):'Draw!';
    // A target race that hit the backup clock says so; the leader still wins.
    const timeUp=done&&target&&state.result?.finishReason==='time_limit';
    const label=done?round+(timeUp?'Time up! ':'')+winLabel:opening?round+angle.counts.join(' vs '):goal;
    const scale=uiScale;
    function draw(s,x,y,width,size,min,color,weight=740,reveal=1){
      if(reveal<=0)return;
      const layout=T.fit(ctx,s,{width,size:Math.round(size*scale),min:Math.max(12,Math.round(min*scale)),weight,maxLines:1});
      const alpha=ctx.globalAlpha;ctx.globalAlpha=alpha*reveal;
      try{T.paint(ctx,layout,x,(y+(1-reveal)*18)*scale,color);}finally{ctx.globalAlpha=alpha;}
    }
    ctx.save();
    try{
      draw(label,center,57,v.width,57,34,primary,810,enter(0));
      const cw=(v.width-22*scale)/2;
      const scores=teams.map(t=>teamScore(state,t));
      const shown=readableScores(scores);
      teams.forEach((team,i)=>{
        const x=v.x+i*(cw+22*scale), cx=x+cw/2;
        draw(angle.names[i],cx,122,cw,opening?50:42,28,team.color,740,enter(.08+i*.05));
        // "1 ball left", "1 lap": singular unit for exactly one.
        const one=shown[i]==='1'?({'balls left':'ball left',laps:'lap',runs:'run'})[unit]:null;
        // Target races read as "312 / 500"; the goal line above names the unit.
        if(!opening)draw(target?shown[i]+' / '+shortScore(target):shown[i]+' '+(one||unit),cx,190,cw,62,30,primary,820,enter(.16+i*.05));
        if(!opening&&target){const sweep=enter(.24);if(sweep>0)progressBar(ctx,x,230*scale,cw*sweep,8*scale,team.color,scores[i]/target);}
        if(opening)ctx.fillStyle=team.color,ctx.fillRect(x,156*scale,cw,4*scale);
      });
      // After the hook, one shared bar shows who is ahead at a glance: each
      // side's share of the combined score. Equal halves when nothing scored.
      if(!opening&&!target&&teams.length===2)leadBar(ctx,v.x,230*scale,v.width,8*scale,teams,scores);
      // One explanatory line only; after the opening the score replaces
      // starting counts. No duplicate header/caption during the hook.
      if(opening)draw(goal,center,210,v.width,44,30,primary,700);
      else if(intro)draw(angle.counts.join(' vs ')+' starting balls',center,280,v.width,38,29,muted,630,enter(.32));
      else if(!done&&videoTime<5.2)draw(detail,center,280,v.width,38,29,muted,630);
    }finally{ctx.restore();}
    return true;
  }

  function drawCinematicMarbleHUD(ctx,state,w,h,videoTime,theme,opts,meta) {
    const {v,center,primary,muted,done,winner,opening,name,headline,uiScale=1}=meta;
    if(opts.episode?.angle?.counts && drawClearHUD(ctx,state,opts,meta,videoTime))return;
    const teams=state.teams;
    const left=teams[0],right=teams[1];
    const openingAge=Math.max(0,videoTime);
    const finishVideo=Number.isFinite(opts.timeline?.finishVideoTime)?opts.timeline.finishVideoTime:videoTime;
    const moment=!opening&&!done?(Object.hasOwn(opts,'heldMoment')?opts.heldMoment:currentMoment(state)):null;
    const hasCourse=!!state.arena?.course;
    const stageCount=hasCourse?(state.arena.course.stages?.length||3):0;
    const countText=left.initialCount+' vs '+right.initialCount;
    const hook=PREMISES[state.mode]||state.concept?.openingHook?.headline||headline;
    const simpleIntro=opening&&opts.episode;
    const topText=done?headline:opening?countText:TITLES[state.mode]||headline;
    ctx.save();
    if(opening||done)kineticWords(ctx,topText,center,h*0.052,v.width,done?86:90,primary,
      done?Math.max(0,videoTime-finishVideo):openingAge,done?winner?.color:[left.color,right.color],uiScale,done?'winner':'opening');
    else kineticWords(ctx,topText,center,h*0.052,v.width,54,primary,Math.max(0,videoTime-1.35),null,uiScale,'stage');
    // Flat editorial score strip. No second title card or duplicated pill.
    const y=h*0.083, rowH=h*0.052;
    const cw=(v.width-22*uiScale)/2;
    teams.slice(0,2).forEach((team,i)=>{
      const x=v.x+i*(cw+22*uiScale);
      const val=teamScore(state,team);
      if(done&&winner?.id===team.id){ctx.save();ctx.globalAlpha=.16;ctx.fillStyle=team.color;ctx.fillRect(x,y,cw,rowH);ctx.restore();}
      ctx.fillStyle=team.color;ctx.fillRect(x,y+rowH-3*uiScale,cw,Math.max(2,(done&&winner?.id===team.id?7:3)*uiScale));
      const identityAge=opening?openingAge:done?Math.max(0,videoTime-finishVideo):1;
      if (simpleIntro) {
        kineticText(ctx,name(team,i),x+cw/2,y+rowH*.48,cw-12*uiScale,48,team.color,identityAge,uiScale);
        return;
      }
      kineticText(ctx,name(team,i),x+cw/2,y+14*uiScale,cw-12*uiScale,36,team.color,identityAge,uiScale);
      if (opening) {
        // Schematic starting populations; exact counts remain in the headline.
        drawOpeningPopulation(ctx,state,team,x+cw/2,y+rowH*.62,cw*.82,uiScale);
      } else {
        kineticScoreText(ctx,shortScore(val),x+cw/2,y+rowH*0.64,cw-10*uiScale,76,primary,
          opts.scoreMotion?.[team.id]??1,'center',uiScale);
      }
    });
    const courseRule=(stageCount===3&&state.winCondition==='most_laps')
      ? 'THREE STAGES · MOST COMPLETED RUNS WIN'
      : stageCount+' STAGES · '+rulesText(state);
    const rule=done?(payoffDetail(state)||'FINAL RESULT'):opening
      ? (hasCourse?courseRule:state.mode==='comeback_machine'?comebackRule(state):rulesText(state))
      : scoreUnit(state)+' · '+Math.ceil(Math.max(0,state.durationSeconds-state.simTime))+'s';
    kineticText(ctx,rule,center,h*(simpleIntro?.16:.151),v.width,simpleIntro?42:36,primary,opening?openingAge:done?Math.max(0,videoTime-finishVideo):1,uiScale);
    if (done && !payoffDetail(state)) text(ctx,scoreUnit(state),center,h*0.174,v.width,31,muted,'center',uiScale);
    else if (opening && !simpleIntro && hook !== countText) text(ctx,hook,center,h*0.174,v.width,40,primary,'center',uiScale);
    else if (moment) kineticWords(ctx,moment.text,center,h*0.172,v.width,moment.priority>=6?36:32,moment.color,moment.age,null,uiScale,moment.motion||'normal');
    else if (hasCourse && !done && !simpleIntro) {
      const stage=state.arena.course.stages.find(s=>s.id===opts.layout?.stageId);
      if(stage)kineticWords(ctx,stage.label,center,h*0.174,v.width,30,primary,opts.stageAge??1,left.color,uiScale,'stage');
    }
    else if(!opening&&!done){
      const stakes=competitionStakes(state);
      if(stakes)text(ctx,stakes,center,h*0.174,v.width,32,primary,'center',uiScale);
    }
    // Show population separately from completed runs; keep visible at finish for payoff clarity.
    if(!hasCourse&&!opening&&state.winCondition==='most_laps'&&['multiplication_vs_speed','comeback_machine'].includes(state.mode)) {
      teams.slice(0,2).forEach((team,i)=>kineticScoreText(ctx,team.activeCount+' BALLS IN PLAY',v.x+cw/2+i*(cw+22*uiScale),h*0.855,cw-10*uiScale,26,team.color,opts.populationMotion?.[team.id]??1,'center',uiScale));
    }
    // Course visibility ledger, outside gameplay viewport. Restrained: only show
    // offscreen arrows when competitors are actually above/below the crop.
    if(hasCourse && opts.layout?.offscreen) {
      teams.slice(0,2).forEach((team,i)=>{
        const c=opts.layout.offscreen[team.id];
        if(!c)return;
        const parts=[];
        if(c.above>0)parts.push('↑ '+c.above);
        if(c.below>0)parts.push('↓ '+c.below);
        const label=parts.length>0
          ? parts.join('  ·  ')+' OFFSCREEN'
          : ((state.mode==='multiplication_vs_speed'||state.mode==='comeback_machine')?team.activeCount+' IN PLAY':'');
        if(label)text(ctx,label,v.x+cw/2+i*(cw+22*uiScale),h*0.855,cw-10*uiScale,25,team.color,'center',uiScale);
      });
    }
    ctx.restore();
  }

  return { NAMES, drawMobileMarbleHUD, currentMoment, competitionStakes, payoffDetail, teamScore, scoreUnit, comebackRule, kineticPose, kineticWords, scorePopPose, layoutStats, clearLayouts };
});
