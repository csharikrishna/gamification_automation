// File-local replay time only. The game owns scoring and physical action.
(function (root) {
  'use strict';
  function line(ctx, s, x, y, options, color, accent) {
    const T = root.EpisodeTypography;
    const layout = T.fit(ctx, s, options);
    T.paint(ctx, layout, x, y, color, {accent});
    return layout;
  }
  // The live counter is always visible, even between authored reaction cues.
  // Never use the offline winner or final result to draw a live frame.
  function solo(ctx, episode, live, cue) {
    const angle=episode.angle;
    const fruit=episode.game==='suika_game', brick=episode.game==='brick_breaker';
    const ink=fruit?'#184632':'#fff9ed', accent=fruit?'#a82f20':brick?'#a1f5da':'#ffcb55';
    const center=519;
    ctx.save();
    try {
      const round=episode.count>1?'Round '+episode.index+' of '+episode.count+'  ·  ':'';
      const label=fruit?'Fruit Merge':brick?angle.title:'Up to '+angle.title;
      let headline, progress, rule;
      if(brick){
        headline=live.done?(live.broken===live.total?'Wall cleared!':(live.total-live.broken)+' '+(live.total-live.broken===1?'brick survived':'bricks survived')):angle.goal;
        progress=live.broken+' / '+live.total+' bricks broken';
        rule=angle.rule;
      }else if(fruit){
        headline=live.done?(live.success?'Goal reached!':'Goal missed'):'Goal: '+angle.goal;
        progress=live.score+' points  ·  Best merge: '+live.best;
        rule=live.done?'Target: '+angle.goal:angle.rule;
      }else{
        const target=Number(angle.target);
        headline=live.done?(live.gold>=target?'Gold goal reached!':'Gold goal missed'):'Goal: '+angle.goal;
        progress=live.gold+' / '+target+' in gold  ·  '+live.landed+' landed (max '+live.total+')';
        rule=live.done?'Gold pockets at both edges':angle.rule;
      }
      line(ctx,round+(!live.done&&cue?.kind==='event'?cue.text:brick&&episode.previous&&cue?.kind==='hook'?'Last round: '+episode.previous+' bricks':label),center,32,{width:900,size:35,min:25,weight:670,maxLines:1},accent);
      line(ctx,headline,center,99,{width:920,size:66,min:42,weight:810,maxLines:1},ink);
      line(ctx,progress,center,163,{width:920,size:49,min:35,weight:750,maxLines:1},accent);
      // Keep the explanation visible throughout, even during timed reactions.
      line(ctx,rule,center,224,{width:920,size:41,min:32,weight:620,maxLines:1},ink);
    } finally {ctx.restore();}
  }
  function race(ctx,episode,game){
    const engine=game?.engine;
    if(!engine?.lanes)return false;
    const lanes=[engine.lanes.left,engine.lanes.right];
    const winner=engine.winner;
    const center=520, ink='#fff9ed';
    const round=episode.count>1?'Round '+episode.index+' of '+episode.count+' · ':'';
    const name=episode.angle.names;
    let title=winner?(winner.isDraw?'Draw!':name[winner.side==='left'?0:1]+' wins!'):'First to the bottom wins';
    if(winner?.isTimeout)title=winner.isDraw?'Time up: draw!':'Time up: '+name[winner.side==='left'?0:1]+' wins!';
    let reason='Wall numbers = strength left';
    if(winner){
      const damage=lane=>{const tile=lane.tiles[lane.currentTier];return tile?tile.maxHP-tile.currentHP:0;};
      if(winner.isDraw)reason='Both sides tied';
      else if(winner.isTimeout)reason=lanes[0].currentTier!==lanes[1].currentTier?'More walls broken at time limit':
        damage(lanes[0])!==damage(lanes[1])?'More damage to the next wall':'Higher ball total at time limit';
      else {
        const sameTick=lanes.every(l=>l.reachedBottom)&&lanes[0].finishedTime===lanes[1].finishedTime;
        reason=sameTick?'Same finish time: higher ball total wins':'Reached the bottom first';
      }
    }
    ctx.save();
    try {
      ctx.fillStyle='#101b2c';ctx.fillRect(0,0,1080,250);
      line(ctx,round+title,center,37,{width:960,size:54,min:35,weight:810,maxLines:1},ink);
      lanes.forEach((lane,i)=>{
        const x=i===0?276:764, color=lane.color, tile=lane.tiles[lane.currentTier];
        const winningSide=winner?.side===(i===0?'left':'right');
        const score=winner?(winningSide||winner.isDraw?winner.winningScore:winner.losingScore):Math.round(lane.exactScore);
        const walls=winner&&!winner.isDraw&&!winningSide?winner.loserStuckTier:lane.currentTier;
        line(ctx,name[i]+' · '+score+' balls',x,103,{width:446,size:48,min:32,weight:800,maxLines:1},color);
        const op=tile?.type==='multiply'?(tile.value===2?'Double balls':tile.value===3?'Triple balls':'×'+tile.value+' balls'):
          tile?.type==='add'?'Add '+tile.value+' balls':tile?.type==='subtract'?'Lose '+tile.value+' balls':tile?.type==='divide'?'Divide by '+tile.value:'All walls broken';
        line(ctx,(winner?'':op+'  ·  ')+walls+'/'+lane.tiles.length+' walls',x,169,{width:450,size:39,min:28,weight:670,maxLines:1},ink);
      });
      line(ctx,reason,center,225,{width:950,size:37,min:32,weight:610,maxLines:1},ink);
    } finally {ctx.restore();}
    return true;
  }
  function draw(ctx, episode, time, gameAdapter) {
    if (!episode) return;
    const { index, count, game, cues, previous } = episode;
    const cue = cues.find(c => c.startMs <= time * 1000 && time * 1000 < c.endMs);
    const clear=episode.angle;
    const soloOwned=clear?.goal&&['brick_breaker','suika_game','mega_plinko'].includes(game);
    if(clear?.counts&&game==='multi_race'&&race(ctx,episode,gameAdapter))return;
    if (!cue) return;
    // Solo adapters already render their live header. Keep reactions distinct
    // from it; avoid a second header or overlay on the result.
    if(soloOwned)return;
    const multi = count > 1, more = index < count;
    const marble = game === 'marble_lab', fruit = game === 'suika_game', brick = game === 'brick_breaker';
    const owned = fruit || brick || game === 'mega_plinko';
    const color = fruit ? '#184632' : '#fbfaf4';
    const accent = fruit ? '#a82f20' : brick ? '#a1f5da' : '#ffcb55';
    const T = root.EpisodeTypography;
    ctx.save();
    try {
      ctx.globalAlpha = 1;
      ctx.shadowBlur = 0;
      const label = multi ? 'Round ' + index + ' of ' + count : '';
      if (owned) {
        // The first 260 px are reserved by these renderers. Brick events still
        // display the native remaining-bricks line at y=204; don't cover it.
        let detail = more && cue.kind === 'result' ? 'Next: round ' + (index + 1) : label;
        if (cue.kind === 'hook' && previous) detail = label + '  ·  Last score: ' + previous;
        if (cue.kind === 'event') detail = '';
        const message = cue.text.replace(/^Round \d+\. /, '');
        const rule = cue.kind === 'hook' && !detail ? episode.rule : '';
        const layout = T.fit(ctx, message, {width: 884, size: 68, min: 44, weight: 770});
        if (detail) line(ctx, detail, 519, 48, {width:884,size:39,min:34,weight:650,maxLines:1}, accent);
        const cy = detail ? 139 : rule ? 108 : brick && cue.kind === 'event' ? 98 : 128;
        T.paint(ctx, layout, 519, cy, color, {accent});
        if (rule) line(ctx, rule, 519, 214, {width:884,size:42,min:35,weight:660,maxLines:1}, accent);
      } else if (cue.kind !== 'result' || more) {
        // No overlay on the final native result. The same lane-safe zone is
        // used for both lines; trim the box rather than squeezing the letters.
        const s = cue.kind === 'result' ? 'Next: round ' + (index + 1) : cue.text;
        const cy = marble ? 1656 : 1744;
        const layout = T.fit(ctx, s, {width:806,size:58,min:40,weight:740});
        const height = layout.step * layout.lines.length + 28, width = layout.width + 64;
        ctx.fillStyle = '#09131ff5';
        ctx.beginPath();ctx.roundRect(490 - width / 2, cy - height / 2, width, height, 22);ctx.fill();
        T.paint(ctx, layout, 490, cy, color, {accent:'#a1f5da'});
      }
    } finally {ctx.restore();}
  }
  root.drawEpisodeCue = draw;
  root.drawSoloEpisodeHUD = solo;
})(globalThis);
