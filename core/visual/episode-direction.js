// File-local replay time only. Keep the playfield clear and let the game's
// own score take over between the authored moments.
(function (root) {
  'use strict';
  function line(ctx, s, x, y, width, size, color, align = 'center') {
    ctx.fillStyle = color;
    ctx.font = '900 ' + size + 'px Inter, Arial, sans-serif';
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    const scale = Math.min(1, width / Math.max(1, ctx.measureText(s).width));
    if (scale < 1) ctx.font = '900 ' + Math.floor(size * scale) + 'px Inter, Arial, sans-serif';
    ctx.fillText(s, x, y, width);
  }
  function draw(ctx, episode, time) {
    if (!episode) return;
    const { index, count, game, cues, previous } = episode;
    const cue = cues.find((c) => c.startMs <= time * 1000 && time * 1000 < c.endMs);
    const multi = count > 1,
      more = index < count;
    if (!cue) return;
    const marble = game === 'marble_lab',
      fruit = game === 'suika_game';
    const owned = fruit || game === 'brick_breaker' || game === 'mega_plinko';
    const color = fruit ? '#244e37' : '#fbfaf4',
      accent = fruit ? '#a82f20' : game === 'mega_plinko' ? '#ffcb55' : '#a1f5da';
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
    const age = time - cue.startMs / 1000;
    const ease = 1 - Math.min(1, Math.max(0, age / 0.18));
    const label = multi ? 'ROUND ' + index + ' / ' + count : '';
    if (owned) {
      // These games explicitly reserve the top 260 pixels for episode copy.
      const next = more && cue.kind === 'result';
      let detail = next ? 'NEXT   /   ROUND ' + (index + 1) : label;
      if (cue.kind === 'hook' && previous) detail = label + '    ·    LAST SCORE   ' + previous;
      if (cue.kind === 'event') detail = '';
      if (detail) line(ctx, detail, 519, 67, 900, 33, accent);
      const message = cue.text.replace(/^Round \d+\. /, '');
      line(ctx, message, 519, (detail ? 148 : 112) + ease * ease * 15, 934, 64, color);
      if (cue.kind === 'hook' && !detail) line(ctx, episode.rule, 519, 193, 905, 37, accent);
    } else if (cue.kind !== 'result' || more) {
      // The race HUD owns the top edge. Its result remains visible on a rematch.
      const s = cue.kind === 'result' ? 'Next up   /   Round ' + (index + 1) : cue.text;
      const y = (marble ? 1656 : 1744) + ease * ease * 14;
      ctx.font = '900 46px Inter, Arial, sans-serif';
      const width = Math.min(894, ctx.measureText(s).width + 68);
      ctx.fillStyle = '#09131ff2';
      ctx.beginPath();
      ctx.roundRect(490 - width / 2, y - 46, width, 88, 24);
      ctx.fill();
      line(ctx, s, 490, y, width - 48, 46, color);
    }
    ctx.restore();
  }
  root.drawEpisodeCue = draw;
})(globalThis);
