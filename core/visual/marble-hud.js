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
  const NAMES = { multiplication_vs_speed: ['CLONES','SPEED'], giant_vs_swarm: ['GIANT','SWARM'],
    gravity_vs_chaos: ['NORMAL','CHAOS'], comeback_machine: ['UNDERDOG','FAVORITE'],
    split_vs_shield: ['SPLIT','SHIELD'] };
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
  function rulesText(state) {
    if (state.winCondition === 'last_standing') return 'MOST SURVIVORS WIN';
    if (state.winCondition === 'barrier_damage') return 'MOST DAMAGE WINS';
    if (state.winCondition === 'most_laps') return 'MOST LAPS WINS';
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
      const table = {
        comeback_trigger: ['FACTORY UNLOCKED!', 10], barrier_break: ['BLOCK SMASHED!', 8],
        tile_break: [state.mode === 'last_marble_standing' ? 'BUMPER SHATTERED!' : 'TILE SHATTERED!', 7], tile_boost: ['BOOST!', 3],
        multiplication: ['+' + (e.data?.delta || 1) + ((e.data?.delta || 1) === 1 ? ' CLONE' : ' CLONES'), 4],
        gravity_shift: [e.data?.gy < 0 ? 'GRAVITY FLIPS!' : 'GRAVITY SHIFTS', 6],
        elimination: ['OUT!', 2], lead: ['LEAD CHANGE!', 5]
      };
      if (state.mode === 'comeback_machine' && e.type === 'comeback_trigger' &&
          Number.isInteger(e.data?.reinforcements) && e.data.reinforcements > 0)
        table.comeback_trigger = ['+' + e.data.reinforcements + ' BALLS!', 10];
      if (state.mode === 'split_vs_shield' && e.type === 'shield_block')
        table.shield_block = ['SHIELD BLOCK!', 6];
      if (state.mode === 'impossible_gate' && e.type === 'gate' &&
          typeof e.data?.gateId === 'string' && e.data.gateId.startsWith('narrow_gate_') &&
          Number.isFinite(e.data.newWidth)) table.gate = ['GATE CLEARED!', 5];
      if (state.mode === 'impossible_gate' && e.type === 'gate' && e.data?.gateId === 'finish_gate')
        table.gate = ['MADE IT THROUGH!', 8];
      if (e.type === 'course_stage') table.course_stage = [e.data?.label || 'NEXT CHAMBER', 6];
      if (state.mode === 'impossible_gate' && e.type === 'near_miss' &&
          typeof e.data?.gateId === 'string' && e.data.gateId.startsWith('narrow_gate_') &&
          Number.isFinite(e.data.clearance) && e.data.clearance >= 0 && e.data.clearance < 8) {
        table.near_miss = ['BARELY THROUGH!', 7];
      }
      const entry = table[e.type];
      if (!entry || (e.type === 'lead' && !(e.data?.leadChanges > 0))) continue;
      const priority = entry[1] - age * 2;
      if (!best || priority > best.priority) best = { text: entry[0], priority, eventId: e.id, age,
        color: state.teams?.find(t => t.id === e.teamId)?.color || '#e5e7eb' };
    }
    return best;
  }
  function text(ctx, value, x, y, width, size, color, align = 'center', uiScale = 1) {
    const valueString = String(value);
    ctx.textAlign = align; ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    const minFont = Math.max(9, Math.round(22 * uiScale));
    let font = Math.max(minFont, Math.round(size * uiScale));
    do { ctx.font = '900 ' + font + 'px "Inter", "Segoe UI", Arial, sans-serif';
      if (ctx.measureText(valueString).width <= width || font <= minFont) break;
      font -= 2;
    } while (font > minFont);
    ctx.fillText(valueString, x, y, width);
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
  function kineticPose(age, duration = 1) {
    const t = clamp(age,0,duration);
    const enter = clamp(t/0.18,0,1);
    const ease = 1-Math.pow(1-enter,3);
    return { alpha:0.72+0.28*ease, scale:0.93+0.07*ease,
      offset:10*(1-ease) };
  }
  function scorePopPose(age) {
    const t = clamp(age, 0, 1);
    if (t >= 0.32) return { alpha: 1, scale: 1, offset: 0 };
    const decay = Math.exp(-t * 11);
    return { alpha: 1, scale: 1 + 0.065 * decay, offset: -1 * decay };
  }
  function kineticScoreText(ctx, value, x, y, width, size, color, age, align = 'center', uiScale = 1) {
    const pose = scorePopPose(age);
    ctx.save(); ctx.globalAlpha = pose.alpha;
    ctx.translate(x, y + pose.offset * uiScale); ctx.scale(pose.scale, pose.scale);
    text(ctx, value, 0, 0, width, size, color, align, uiScale); ctx.restore();
  }
  function kineticText(ctx,value,x,y,width,size,color,age,uiScale=1) {
    const pose=kineticPose(age);
    ctx.save(); ctx.globalAlpha=pose.alpha;
    ctx.translate(x,y+pose.offset*uiScale);ctx.scale(pose.scale,pose.scale);
    text(ctx,value,0,0,width,size,color,'center',uiScale);ctx.restore();
  }
  function kineticWords(ctx,value,x,y,width,size,color,age,accent,uiScale=1) {
    const words=String(value).trim().split(/\s+/);
    if(words.length<2)return kineticText(ctx,value,x,y,width,size,color,age,uiScale);
    // Fit the complete phrase first; each word stays readable from frame one.
    // Slight stagger and contrast establish visual rhythm without hiding text.
    ctx.save();
    const minFont=Math.max(9,Math.round(22*uiScale));
    let font=Math.max(minFont,Math.round(size*uiScale));
    const fontString=n=>'900 '+n+'px "Inter", "Segoe UI", Arial, sans-serif';
    let widths,gap,total;
    do{
      ctx.font=fontString(font);widths=words.map(word=>ctx.measureText(word).width);
      gap=Math.max(4,font*0.22);total=widths.reduce((a,b)=>a+b,0)+gap*(words.length-1);
      if(total<=width||font<=minFont)break;font-=2;
    }while(font>minFont);
    // Keep unusually long hooks inside the safe text width even at minimum font size.
    const fit=Math.min(1,width/Math.max(1,total));
    widths=widths.map(n=>n*fit);gap*=fit;total*=fit;
    let px=x-total/2;
    const vsIndex=words.findIndex(w=>w.toLowerCase()==='vs');
    words.forEach((word,i)=>{
      const pose=kineticPose(Math.max(0,age-Math.min(i,4)*0.035));
      ctx.save();ctx.globalAlpha=pose.alpha;
      ctx.translate(px+widths[i]/2,y+pose.offset*uiScale);
      ctx.scale(pose.scale,pose.scale);
      ctx.font=fontString(font);ctx.textAlign='center';ctx.textBaseline='middle';
      const wordAccent=Array.isArray(accent)?(vsIndex>=0&&i!==vsIndex?accent[i<vsIndex?0:1]:null):accent;
      ctx.fillStyle=wordAccent&&(Array.isArray(accent)||/\d/.test(word)||word==='WINNER')?wordAccent:color;
      ctx.fillText(word,0,0,widths[i]+2);ctx.restore();
      px+=widths[i]+gap;
    });
    ctx.restore();
  }

  function drawCinematicMarbleHUD(ctx,state,w,h,videoTime,theme,opts,meta) {
    const {v,center,primary,muted,done,winner,opening,name,headline,uiScale=1}=meta;
    const teams=state.teams;
    const left=teams[0],right=teams[1];
    const openingAge=Math.max(0,videoTime);
    const finishVideo=Number.isFinite(opts.timeline?.finishVideoTime)?opts.timeline.finishVideoTime:videoTime;
    const moment=!opening&&!done?(Object.hasOwn(opts,'heldMoment')?opts.heldMoment:currentMoment(state)):null;
    const hasCourse=!!state.arena?.course;
    const stageCount=hasCourse?(state.arena.course.stages?.length||3):0;
    const countText=left.initialCount+' vs '+right.initialCount;
    const hook=state.concept?.openingHook?.headline||headline;
    const numericHook=opening && new RegExp('\\b'+left.initialCount+'\\b').test(hook) && new RegExp('\\b'+right.initialCount+'\\b').test(hook);
    const topText=done?headline:opening?(numericHook?hook:countText):TITLES[state.mode]||headline;
    ctx.save();
    if(opening||done)kineticWords(ctx,topText,center,h*0.052,v.width,done?86:90,primary,
      done?Math.max(0,videoTime-finishVideo):openingAge,done?winner?.color:[left.color,right.color],uiScale);
    else text(ctx,topText,center,h*0.052,v.width,54,primary,'center',uiScale);
    // Flat editorial score strip. No second title card or duplicated pill.
    const y=h*0.083, rowH=h*0.052;
    const cw=(v.width-22*uiScale)/2;
    teams.slice(0,2).forEach((team,i)=>{
      const x=v.x+i*(cw+22*uiScale);
      const val=teamScore(state,team);
      ctx.fillStyle=team.color;ctx.fillRect(x,y+rowH-3*uiScale,cw,Math.max(2,3*uiScale));
      text(ctx,name(team,i),x+cw/2,y+14*uiScale,cw-12*uiScale,36,team.color,'center',uiScale);
      if (opening) {
        // Start with the actual score, never repeat starting populations.
        // Survival score equals population, so only show the identity then.
        if (state.winCondition!=='last_standing') text(ctx,shortScore(val)+' '+scoreUnit(state),x+cw/2,y+rowH*0.64,cw-10*uiScale,34,muted,'center',uiScale);
      } else {
        kineticScoreText(ctx,shortScore(val),x+cw/2,y+rowH*0.64,cw-10*uiScale,76,primary,
          opts.scoreMotion?.[team.id]??1,'center',uiScale);
      }
    });
    const courseRule=(stageCount===3&&state.winCondition==='most_laps')
      ? 'THREE STAGES · MOST COMPLETED RUNS WIN'
      : stageCount+' STAGES · '+rulesText(state);
    const rule=done?'FINAL RESULT':opening
      ? (hasCourse?courseRule:state.mode==='comeback_machine'?comebackRule(state):rulesText(state))
      : scoreUnit(state)+' · '+Math.ceil(Math.max(0,state.durationSeconds-state.simTime))+'s';
    text(ctx,rule,center,h*0.151,v.width,36,primary,'center',uiScale);
    if (done) text(ctx,scoreUnit(state),center,h*0.174,v.width,31,muted,'center',uiScale);
    else if (opening && !numericHook) text(ctx,hook,center,h*0.174,v.width,31,primary,'center',uiScale);
    else if (moment) kineticWords(ctx,moment.text,center,h*0.174,v.width,32,moment.color,moment.age,null,uiScale);
    else if (hasCourse && !done) {
      const stage=state.arena.course.stages.find(s=>s.id===opts.layout?.stageId);
      if(stage)kineticWords(ctx,stage.label,center,h*0.174,v.width,30,primary,opts.stageAge??1,left.color,uiScale);
    }
    // Show population separately from completed runs; never conflate them.
    if(!hasCourse&&!opening&&!done&&state.winCondition==='most_laps'&&['multiplication_vs_speed','comeback_machine'].includes(state.mode)) {
      teams.slice(0,2).forEach((team,i)=>text(ctx,team.activeCount+' BALLS IN PLAY',v.x+cw/2+i*(cw+22*uiScale),h*0.855,cw-10*uiScale,26,team.color,'center',uiScale));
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

  return { drawMobileMarbleHUD, currentMoment, teamScore, scoreUnit, comebackRule, kineticPose, kineticWords };
});
