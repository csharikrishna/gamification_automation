// Mob Multiplier Rush — VS race renderer.
// Minimal by design: everything drawn is a real simulated object (lanes, pegs, gates, balls)
// plus the three pieces of information a viewer needs: the question, the two live counts and
// who is ahead. No decorative cards, glows, badges or emoji.
//
// Prototype mix-in: methods run with `this` bound to a MobMultiplierRushGame instance.

(function (root, factory) {
  const methods = factory();
  if (typeof module === 'object' && module.exports) module.exports = methods;
  else root.MobMultiplierRushGame.mixin(methods);
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const PEG_R = 4;
  const LANE_TOP = 330;
  const HOPPER_FLOOR = 450;
  const FLOOR_Y = 1800;
  const FONT = 'Inter, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

  const PALETTES = {
    dark: {
      bg: '#0d0f14', wall: '#2c313c', peg: '#3d4451', text: '#f3f5f8', muted: '#8b93a3',
      barBg: '#1b1f28', left: '#4aa8ff', right: '#ff5f5f', leftLabel: '#ffffff', rightLabel: '#ffffff', highlight: 'rgba(255,255,255,0.35)'
    },
    light: {
      bg: '#f2f3f5', wall: '#c5cad3', peg: '#b0b7c3', text: '#12151b', muted: '#6b7280',
      barBg: '#e1e4e9', left: '#1f7ae0', right: '#e5484d', leftLabel: '#0f4c97', rightLabel: '#9b1c20', highlight: 'rgba(255,255,255,0.45)'
    }
  };

  function setSpacing(ctx, px) {
    if ('letterSpacing' in ctx || typeof ctx.letterSpacing !== 'undefined') ctx.letterSpacing = `${px}px`;
  }

  return {
    _renderVs(ctx, pal) {
      const p = pal.dark ? PALETTES.dark : PALETTES.light;
      const [left, right] = this.vsLanes;

      ctx.fillStyle = p.bg;
      ctx.fillRect(0, 0, this.width, this.height);

      this._renderVsHeader(ctx, p, left, right);
      for (const lane of this.vsLanes) this._renderVsLane(ctx, p, lane);
      this._renderVsResult(ctx, p, left, right);
    },

    _renderVsHeader(ctx, p, left, right) {
      const L = left.balls.length, R = right.balls.length;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';

      // The question
      ctx.fillStyle = p.text;
      ctx.font = `800 54px ${FONT}`;
      setSpacing(ctx, 0);
      const title = this.config.title || `Can ${left.start.toLocaleString()} ball beat ${right.start.toLocaleString()}?`;
      ctx.fillText(title, 540, 112);

      // Live counts — the trailing side is dimmed so the leader reads at a glance
      const leader = L === R ? 0 : (L > R ? -1 : 1);
      for (const [lane, count, color, side] of [[left, L, p.left, -1], [right, R, p.right, 1]]) {
        const cx = (lane.x0 + lane.x1) / 2;
        ctx.globalAlpha = leader === 0 || leader === side ? 1 : 0.5;
        ctx.fillStyle = color;
        ctx.font = `800 88px ${FONT}`;
        ctx.fillText(count.toLocaleString(), cx, 222);
        ctx.globalAlpha = 1;
        ctx.fillStyle = p.muted;
        ctx.font = `600 21px ${FONT}`;
        setSpacing(ctx, 2);
        ctx.fillText(`STARTS WITH ${lane.start.toLocaleString()}`, cx, 258);
        setSpacing(ctx, 0);
      }

      // Share of all balls: a single tug-of-war bar
      const x = 60, w = 960, y = 284, h = 10;
      const share = L + R > 0 ? L / (L + R) : 0.5;
      ctx.fillStyle = p.barBg;
      ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2); ctx.fill();
      ctx.save();
      ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2); ctx.clip();
      ctx.fillStyle = p.left; ctx.fillRect(x, y, w * share, h);
      ctx.fillStyle = p.right; ctx.fillRect(x + w * share, y, w * (1 - share), h);
      ctx.fillStyle = p.bg; ctx.fillRect(x + w * share - 1.5, y, 3, h);
      ctx.restore();
    },

    _renderVsLane(ctx, p, lane) {
      const color = lane.side === 'left' ? p.left : p.right;
      const labelColor = lane.side === 'left' ? p.leftLabel : p.rightLabel;

      // Walls and floor
      ctx.strokeStyle = p.wall;
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(lane.x0 - 1.5, LANE_TOP);
      ctx.lineTo(lane.x0 - 1.5, FLOOR_Y + 1.5);
      ctx.lineTo(lane.x1 + 1.5, FLOOR_Y + 1.5);
      ctx.lineTo(lane.x1 + 1.5, LANE_TOP);
      ctx.stroke();

      // Trapdoor, visible until it opens
      if (this.vsClock < this.vsDropTime) {
        ctx.strokeStyle = p.muted;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(lane.x0, HOPPER_FLOOR + 1.5);
        ctx.lineTo(lane.x1, HOPPER_FLOOR + 1.5);
        ctx.stroke();
      }

      // Pegs
      ctx.fillStyle = p.peg;
      ctx.beginPath();
      for (const peg of lane.pegs) {
        ctx.moveTo(peg.x + PEG_R, peg.y);
        ctx.arc(peg.x, peg.y, PEG_R, 0, Math.PI * 2);
      }
      ctx.fill();

      // Gate bars sit behind the balls; their labels are drawn on top (below)
      for (const g of lane.gates) {
        const gh = 34;
        ctx.globalAlpha = 0.16 + g.flash * 0.3;
        ctx.fillStyle = color;
        ctx.fillRect(g.x, g.y - gh / 2, g.w, gh);
        ctx.globalAlpha = 1;
        ctx.fillStyle = color;
        ctx.fillRect(g.x, g.y - gh / 2, g.w, 3);
        ctx.fillRect(g.x, g.y + gh / 2 - 3, g.w, 3);
      }

      // Balls — one batched path, plus a small specular dot so they read as solid spheres
      const balls = lane.balls;
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let i = 0; i < balls.length; i++) {
        const b = balls[i];
        ctx.moveTo(b.x + b.r, b.y);
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.fillStyle = p.highlight;
      ctx.beginPath();
      for (let i = 0; i < balls.length; i++) {
        const b = balls[i];
        const o = b.r * 0.32, hr = b.r * 0.34;
        ctx.moveTo(b.x - o + hr, b.y - o);
        ctx.arc(b.x - o, b.y - o, hr, 0, Math.PI * 2);
      }
      ctx.fill();

      // Gate labels stay readable while the crowd pours through
      ctx.fillStyle = labelColor;
      ctx.font = `800 26px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = p.bg;
      ctx.lineWidth = 6;
      ctx.lineJoin = 'round';
      for (const g of lane.gates) {
        const label = `${g.op}${g.val.toLocaleString()}`;
        ctx.strokeText(label, g.x + g.w / 2, g.y + 1);
        ctx.fillText(label, g.x + g.w / 2, g.y + 1);
      }
    },

    _renderVsResult(ctx, p, left, right) {
      if (!this.finished || !this.winner || this.simTime < this.resultRevealAt) return;
      const t = Math.min(1, (this.simTime - this.resultRevealAt) / 0.35);
      const w = this.winner;
      let text;
      if (w.side === 'draw') text = `Dead heat at ${w.leftFinal.toLocaleString()}`;
      else if (w.side === 'left') text = `${left.start === 1 ? '1 ball' : left.start.toLocaleString() + ' balls'} wins by ${w.margin.toLocaleString()}`;
      else text = `${right.start.toLocaleString()} balls win by ${w.margin.toLocaleString()}`;
      const accent = w.side === 'left' ? p.left : (w.side === 'right' ? p.right : p.text);
      const cy = 390; // Empty hopper zone: clear of gates, ball piles and bottom Shorts UI
      const maxTextW = 860;
      ctx.save();
      ctx.globalAlpha = t;
      ctx.font = `800 58px ${FONT}`;
      const measured = ctx.measureText ? ctx.measureText(text).width : text.length * 30;
      const pillW = Math.min(940, Math.max(460, Math.min(measured, maxTextW) + 84));
      const pillH = 98;
      ctx.fillStyle = p.bg === '#0d0f14' ? 'rgba(13,15,20,0.94)' : 'rgba(255,255,255,0.95)';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(540 - pillW / 2, cy - pillH / 2, pillW, pillH, 20);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = accent;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 540, cy + 2, maxTextW);
      ctx.restore();
    }
  };
});
