// Shared variable-font layout for authored episode captions and replay posters.
// Work in output pixels, with measured line breaks rather than Canvas maxWidth
// compression. The cache is bounded per canvas (never global across a batch).
(function (root) {
  'use strict';
  const cache = new WeakMap();
  const font = (weight, size) => weight + ' ' + size + 'px Inter, Arial, sans-serif';
  function fit(ctx, text, options) {
    const { width, size, min = size, weight = 760, maxLines = 2 } = options;
    const clean = String(text || '').trim().replace(/\s+/g, ' ');
    if (!clean) return { lines: [], size, weight, step: size * 1.12, width: 0 };
    let memo = cache.get(ctx);
    if (!memo) cache.set(ctx, memo = new Map());
    const key = JSON.stringify([clean, width, size, min, weight, maxLines]);
    if (memo.has(key)) return memo.get(key);
    const words = clean.split(' ');
    let chosen;
    ctx.save();
    try {
      for (let px = size; px >= min; px--) {
        ctx.font = font(weight, px);
        const full = ctx.measureText(clean).width;
        let lines, measured;
        if (full <= width) { lines = [clean]; measured = [full]; }
        else if (maxLines === 2) {
          let best = Infinity;
          for (let i = 1; i < words.length; i++) {
            const pair = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
            const ws = pair.map(s => ctx.measureText(s).width);
            if (Math.max(...ws) > width) continue;
            // Penalize a dangling short word, otherwise balance the lines.
            const score = Math.abs(ws[0] - ws[1]) + (i === 1 || i === words.length - 1 ? px * .25 : 0);
            if (score < best) { best = score; lines = pair; measured = ws; }
          }
        }
        if (lines) {
          chosen = Object.freeze({lines:Object.freeze(lines), size:px, weight, step:px * 1.12, width:Math.max(...measured)});
          break;
        }
      }
    } finally { ctx.restore(); }
    if (!chosen) throw Error('Episode typography cannot fit at readable size: ' + clean);
    if (memo.size >= 256) memo.clear();
    memo.set(key, chosen);
    return chosen;
  }
  // A number is the most informative word of most physics challenges. Keep the
  // text exactly intact and only tint its numeric runs when an accent is given.
  function paint(ctx, layout, x, y, color, { align = 'center', accent } = {}) {
    ctx.font = font(layout.weight, layout.size);
    ctx.textBaseline = 'middle';
    ctx.textAlign = align;
    ctx.fillStyle = color;
    layout.lines.forEach((s, i) => {
      const cy = y + (i - (layout.lines.length - 1) / 2) * layout.step;
      if (!accent || !/\d/.test(s)) { ctx.fillStyle = color; ctx.fillText(s, x, cy); return; }
      const parts = s.split(/(\d[\d,.]*(?:×|%)?)/u).filter(Boolean);
      // Measure the actual segmented advances as they are drawn, including
      // spaces. Prevent isolated digit highlighting from exceeding the box.
      const widths = parts.map(p => ctx.measureText(p).width);
      const total = widths.reduce((a,b) => a+b, 0);
      if (total > layout.width + 0.01) { ctx.fillStyle = color; ctx.fillText(s,x,cy); return; }
      let left = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
      ctx.textAlign = 'left';
      parts.forEach((p,j) => { ctx.fillStyle = /^\d/.test(p) ? accent : color; ctx.fillText(p,left,cy); left += widths[j]; });
      ctx.textAlign = align;
    });
  }
  root.EpisodeTypography = { fit, paint, font };
})(globalThis);
