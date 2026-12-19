// File-local replay time only. The game owns scoring and physical action.
(function (root) {
  'use strict';
  function line(ctx, s, x, y, options, color, accent) {
    const T = root.EpisodeTypography;
    const layout = T.fit(ctx, s, options);
    T.paint(ctx, layout, x, y, color, {accent});
    return layout;
  }
  function draw(ctx, episode, time) {
    if (!episode) return;
    const { index, count, game, cues, previous } = episode;
    const cue = cues.find(c => c.startMs <= time * 1000 && time * 1000 < c.endMs);
    if (!cue) return;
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
})(globalThis);
