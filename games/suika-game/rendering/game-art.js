'use strict';
// Flat fruit cuts and rind details are built from paths so every host draws
// the same species even without an emoji font. Positions stay in game space.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory;
  else root.createSuikaArt = factory;
})(globalThis, function ({ FRUIT_TIERS: tiers }) {
  const flesh = [
    '#df2840',
    '#fa5740',
    '#8554bd',
    '#fc8623',
    '#fcd332',
    '#ed3723',
    '#a4ca42',
    '#ff9283',
    '#ffbe30',
    '#9aca7a',
    '#28a96a',
  ];
  const rind = [
    '#83222f',
    '#a82d25',
    '#4e3078',
    '#bf5518',
    '#cf9816',
    '#a72128',
    '#639533',
    '#da6651',
    '#cc7221',
    '#539e5d',
    '#166647',
  ];
  function oval(c, x, y, w, h, fill, rot = 0) {
    c.beginPath();
    c.ellipse(x, y, w, h, rot, 0, Math.PI * 2);
    c.fillStyle = fill;
    c.fill();
  }
  function stroke(c, x, y, u, v, color, width) {
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(u, v);
    c.lineWidth = width;
    c.strokeStyle = color;
    c.stroke();
  }
  function fruit(c, x, y, r, i) {
    c.save();
    c.translate(x, y);
    c.scale(r / 100, r / 100);
    c.lineCap = 'round';
    oval(c, 0, 0, 100, 100, rind[i]);
    oval(c, 0, -5, 94, 91, flesh[i]);
    if (i === 2) {
      for (const [u, v] of [
        [0, 48],
        [-28, 12],
        [28, 12],
        [-46, -28],
        [0, -34],
        [46, -28],
      ]) {
        oval(c, u, v, 28, 29, '#67359e');
        oval(c, u - 3, v - 5, 25, 24, '#a274df');
        oval(c, u - 9, v - 12, 8, 5, '#ebceff', -0.5);
      }
    } else if (i === 3 || i === 4) {
      oval(c, 0, -3, 80, 80, '#fff3ba');
      oval(c, 0, -3, 69, 69, i === 3 ? '#ffa137' : '#ffdb3d');
      for (let j = 0; j < 8; j++) {
        c.rotate(Math.PI / 4);
        stroke(c, 0, 0, 0, 67, '#fff3ba', 5);
        oval(c, 15, 37, 3, 9, '#fff6bb', -0.45);
      }
      oval(c, 0, 0, 10, 10, '#fff3ba');
    } else if (i === 1 || i === 8 || i === 10) {
      if (i === 10) {
        oval(c, 0, -3, 84, 84, '#e0edac');
        oval(c, 0, -3, 77, 77, '#f65756');
      }
      for (let row = -1; row < 2; row++)
        for (let col = -1; col < 2; col++)
          oval(
            c,
            41 * col + (row === 0 ? 9 : -5),
            row * 37 + 5,
            i === 8 ? 9 : 5,
            10,
            i === 10 ? '#45242e' : i === 8 ? '#da7f15' : '#ffdf87',
            0.3 * col
          );
    } else if (i === 9) {
      for (let k = -2; k <= 2; k++) oval(c, k * 28, -3, 7, 72 - Math.abs(k) * 8, '#69ad6d');
    } else {
      oval(c, 40, 20, 26, 12, '#ffffff26', -0.8);
      for (let k = 0; k < 5; k++) oval(c, -48 + k * 19, 46 + (k % 2) * 12, 3, 3, rind[i]);
    }
    if (![3, 4, 9, 10].includes(i)) {
      stroke(c, -4, -57, 7, -94, '#503d26', 9);
      oval(c, 30, -74, 32, 13, '#27674b', -0.48);
      if (i !== 0) oval(c, -28, -76, 32, 14, '#418b4d', 0.48);
      if (i === 8) oval(c, 0, -80, 13, 30, '#428b45');
    }
    oval(c, -51, -45, 22, 10, '#ffffff80', -0.75);
    c.restore();
  }
  function render(g, c, options = {}) {
    const light = options.episode || g.theme === 'light_clean';
    const ink = light ? '#184632' : '#f9edd3',
      muted = light ? '#49745a' : '#91bbae';
    const { jarX: x, jarY: y, jarWidth: w, jarHeight: h } = g;
    c.save();
    function label(s, cy, size, tint = ink) {
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = tint;
      c.font = '900 ' + size + 'px Inter, Arial, sans-serif';
      c.fillText(s, 530, cy, 944);
    }
    c.fillStyle = light ? '#f7efd6' : '#102820';
    c.fillRect(0, 0, 1080, 1920);
    // A quiet woven edge frames the glass. It does not move with the simulation.
    c.fillStyle = light ? '#e8dcb5' : '#1e392d';
    for (let i = 0; i < 1920; i += 80) for (const side of [0, 1030]) c.fillRect(side, i, 50, 41);
    const objective = g.targetScore + ' points or ' + tiers[g.targetTier].name.toLowerCase() + '?';
    const clear=options.episode?.angle?.goal && globalThis.drawSoloEpisodeHUD;
    if(clear){
      globalThis.drawSoloEpisodeHUD(c,options.episode,{done:g.finished,success:g.targetAchieved,score:g.score,best:tiers[g.highestTier].name},options.cue,options.videoTime ?? g.simTime);
    }else if (!options.cue) {
      if (g.finished) {
        label(
          g.targetAchieved ? 'Goal met' : g.finishReason === 'CONTAINER_OVERFLOW' ? 'Jar full' : 'Time up',
          105,
          86
        );
        label(g.score + ' points   /   ' + tiers[g.highestTier].name, 205, 51, muted);
      } else {
        label(g.simTime < 2 ? objective : g.score + ' points', 110, 76);
        label(g.simTime < 2 ? 'Merge matching fruit' : objective, 202, 42, muted);
      }
    }
    c.lineJoin = 'round';
    c.lineCap = 'round';
    const glass = (pad, color) => {
      c.beginPath();
      c.roundRect(x - pad, y - pad, w + 2 * pad, h + 2 * pad, 50 + pad);
      c.fillStyle = color;
      c.fill();
    };
    glass(18, ink);
    glass(11, light ? '#d0dfbf' : '#4e7564');
    glass(0, light ? '#fffbed' : '#192f29');
    c.setLineDash([16, 16]);
    stroke(c, x + 5, g.dangerLineY, x + w - 5, g.dangerLineY, '#d66a50', 4);
    c.setLineDash([]);
    if (g.currentDropperFruit && !g.finished) {
      const t = g.currentDropperFruit.tier;
      c.setLineDash([4, 25]);
      stroke(c, g.dropperX, y + 40, g.dropperX, y + h - 8, light ? '#b2bfa9' : '#476e5a', 4);
      c.setLineDash([]);
      fruit(c, g.dropperX, g.spawnY, tiers[t].radius, t);
    }
    for (const f of g.fruits) fruit(c, f.x, f.y, f.radius, f.tier);
    for (const p of g.particles) oval(c, p.x, p.y, p.radius, p.radius, p.color);
    for (const s of g.floatingScores) {
      c.globalAlpha = Math.max(0, s.alpha);
      c.font = '900 36px Inter, Arial, sans-serif';
      c.textAlign = 'center';
      c.fillStyle = ink;
      c.fillText(s.text, s.x, s.y);
    }
    c.globalAlpha = 1;
    if(clear && !g.finished && (options.videoTime ?? g.simTime)<3.8){
      fruit(c,286,1667,32,0);
      c.fillStyle=ink;c.font='800 40px Inter, Arial, sans-serif';c.textAlign='center';c.textBaseline='middle';
      c.fillText('+',350,1667);
      fruit(c,414,1667,32,0);
      c.fillText('→',493,1667);
      fruit(c,577,1667,45,1);
      c.fillText('+ points',720,1667);
    }else if(!clear||!g.finished) label(clear ? 'Keep fruit below the red line' : g.mergesCount + ' merges   /   ' + g.score + ' pts', 1671, 45);
    const best = tiers[g.highestTier].name;
    if(!clear||!g.finished)label(
      g.finished ? (clear?'Best merge   /   ':'Best fruit   /   ') + best : 'Next   /   ' + (tiers[g.nextFruitTier]?.name || best),
      1741,
      34,
      muted
    );
    c.restore();
  }
  return { render };
});
