// File-local replay time only. The game owns scoring and physical action.
(function (root) {
  'use strict';
  function line(ctx, s, x, y, options, color, accent) {
    const T = root.EpisodeTypography;
    const layout = T.fit(ctx, s, options);
    T.paint(ctx, layout, x, y, color, {accent});
    return layout;
  }
  // One headline and one context line. Opening -> live -> payoff, with
  // no permanent stack of the title, rule, score, and commentary.
  function solo(ctx, episode, live, cue, time=0) {
    const angle=episode.angle;
    const fruit=episode.game==='suika_game', brick=episode.game==='brick_breaker';
    const ink=fruit?'#184632':'#fff9ed', accent=fruit?'#a82f20':brick?'#a1f5da':'#ffcb55';
    const opening=!live.done&&time<2.6;
    const round=episode.count>1?'Round '+episode.index+'/'+episode.count+' · ':'';
    let headline, detail;
    if(brick){
      const tally=live.broken+' / '+live.total+' bricks broken';
      headline=live.done?(live.broken===live.total?'Wall cleared!':(live.total-live.broken)+' '+(live.total-live.broken===1?'brick survived':'bricks survived')):opening?angle.title+' vs '+live.total+' bricks':tally;
      detail=live.done?round+tally:opening?round+(episode.previous?'Last round: '+episode.previous+' bricks':angle.rule):angle.rule;
    }else if(fruit){
      headline=live.done?(live.success?'Goal reached!':'Goal missed'):opening?angle.goal+'?':live.score+' points';
      detail=live.done?round+live.score+' points · '+live.best:opening?round+'Match two of the same fruit':'Goal: '+angle.goal;
    }else{
      const target=Number(angle.target);
      headline=live.done?(live.gold>=target?'Gold goal reached!':'Gold goal missed'):opening?target+' balls into gold?':live.gold+' / '+target+' in gold';
      detail=live.done?round+live.gold+' / '+target+' in gold':opening?round+'Aim for the gold pockets':live.landed+' balls landed';
    }
    ctx.save();
    try{
      line(ctx,headline,519,96,{width:920,size:78,min:48,weight:820,maxLines:1},ink);
      line(ctx,detail,519,188,{width:920,size:40,min:29,weight:650,maxLines:1},accent);
      // A visual progress bar replaces an extra numeric status row. The
      // brick adapter already owns its own progress bar.
      if(!brick&&!fruit){
        const pct=Math.min(1,Math.max(0,live.gold/angle.target));
        ctx.fillStyle='#ffffff24';ctx.fillRect(90,237,858,6);
        ctx.fillStyle=accent;ctx.fillRect(90,237,858*pct,6);
      }
    }finally{ctx.restore();}
  }
  function race(ctx,episode,game,time){
    const engine=game?.engine;
    if(!engine?.lanes)return false;
    const lanes=[engine.lanes.left,engine.lanes.right];
    const winner=engine.winner;
    const center=520, ink='#fff9ed';
    const round=episode.count>1?'Round '+episode.index+'/'+episode.count+' · ':'';
    const name=episode.angle.names;
    let title=winner?(winner.isDraw?'Draw!':name[winner.side==='left'?0:1]+' wins!'):'First to the bottom wins';
    if(winner?.isTimeout)title=winner.isDraw?'Time up: draw!':'Time up: '+name[winner.side==='left'?0:1]+' wins!';
    let reason='Wall numbers = strength left';
    if(!winner&&time>=2.6&&time<5.2)title=reason;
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
      line(ctx,(winner||time<2.6?round:'')+title,center,42,{width:960,size:52,min:34,weight:810,maxLines:1},ink);
      lanes.forEach((lane,i)=>{
        const x=i===0?276:764, color=lane.color, tile=lane.tiles[lane.currentTier];
        const winningSide=winner?.side===(i===0?'left':'right');
        const score=winner?(winningSide||winner.isDraw?winner.winningScore:winner.losingScore):Math.round(lane.exactScore);
        const walls=winner&&!winner.isDraw&&!winningSide?winner.loserStuckTier:lane.currentTier;
        line(ctx,name[i]+' · '+score+' balls',x,116,{width:446,size:54,min:34,weight:800,maxLines:1},color);
        const op=tile?.type==='multiply'?(tile.value===2?'Double balls':tile.value===3?'Triple balls':'×'+tile.value+' balls'):
          tile?.type==='add'?'Add '+tile.value+' balls':tile?.type==='subtract'?'Lose '+tile.value+' balls':tile?.type==='divide'?'Divide by '+tile.value:'All walls broken';
        line(ctx,winner||time>=2.6?walls+'/'+lane.tiles.length+' walls':op,x,183,{width:450,size:42,min:30,weight:670,maxLines:1},ink);
      });
      if(winner)line(ctx,reason,center,232,{width:950,size:30,min:26,weight:610,maxLines:1},ink);
    } finally {ctx.restore();}
    return true;
  }
  function draw(ctx, episode, time, gameAdapter) {
    if (!episode) return;
    const { index, count, game, cues, previous } = episode;
    const cue = cues.find(c => c.startMs <= time * 1000 && time * 1000 < c.endMs);
    const clear=episode.angle;
    const soloOwned=clear?.goal&&['brick_breaker','suika_game','mega_plinko'].includes(game);
    if(clear?.counts&&game==='multi_race'&&race(ctx,episode,gameAdapter,time))return;
    if (!cue) return;
    if(clear?.counts&&game==='marble_lab'&&cue.kind!=='event')return;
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
