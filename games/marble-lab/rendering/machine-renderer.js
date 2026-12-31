// Read-only rendering of physical machine state. World geometry is the solver
// geometry; mounts, sensor beams and debris are explicitly non-colliding art.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MarbleLabMachineRenderer = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const PALETTE = {
    spring: { light: '#c6d5e2', mid: '#73899b', dark: '#23374b', accent: '#9cdef5' },
    motor: { light: '#d2f9ed', mid: '#397b71', dark: '#133b3a', accent: '#55e6b0' },
    press: { light: '#efe1ff', mid: '#8867b5', dark: '#37265f', accent: '#d9a9ff' },
    brittle: { light: '#f2d8b2', mid: '#ad8563', dark: '#563f37', accent: '#ffc27b' }
  };
  function circle(ctx, x, y, r) {
    ctx.beginPath(); ctx.arc(x, y, Math.max(0.01, r), 0, TAU);
  }
  function segment(ctx, x1, y1, x2, y2) {
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }
  function rounded(ctx, x, y, w, h, r = 5) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }

  function mount(ctx, t, palette) {
    const x = t.anchorX, y = t.anchorY, r = t.radius;
    circle(ctx, x + 3, y + 5, r + 8);
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fill();
    circle(ctx, x, y, r + 6);
    ctx.fillStyle = palette.dark; ctx.fill();
    ctx.strokeStyle = palette.mid; ctx.lineWidth = 2; ctx.stroke();
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + i * Math.PI / 2;
      circle(ctx, x + Math.cos(a) * (r + 2), y + Math.sin(a) * (r + 2), 2.7);
      ctx.fillStyle = palette.light; ctx.fill();
    }
    // Coiled spring & telescopic mount between anchor and real displaced body.
    const dx = t.x - x, dy = t.y - y;
    const dist = Math.hypot(dx, dy);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = palette.dark; ctx.lineWidth = r * 0.72;
    segment(ctx, x, y, t.x, t.y);
    if (dist >= 4.0) {
      const ux = dx / dist, uy = dy / dist;
      const px = -uy, py = ux;
      const coils = 5;
      const amp = Math.min(r * 0.30, dist * 0.40);
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let i = 1; i < coils * 2; i++) {
        const frac = i / (coils * 2);
        const side = i % 2 === 0 ? 1 : -1;
        ctx.lineTo(x + dx * frac + px * amp * side, y + dy * frac + py * amp * side);
      }
      ctx.lineTo(t.x, t.y);
      ctx.strokeStyle = palette.accent; ctx.lineWidth = 2.4; ctx.stroke();
    }
    ctx.strokeStyle = palette.light; ctx.lineWidth = r * 0.18;
    segment(ctx, x, y, t.x, t.y);
  }

  function drawSpringFace(ctx, t, p) {
    const r = t.radius;
    ctx.strokeStyle = p.dark; ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      circle(ctx, 0, 0, r * (0.27 + i * 0.17)); ctx.stroke();
    }
    circle(ctx, 0, 0, r * 0.16); ctx.fillStyle = p.light; ctx.fill();
  }
  function drawMotorFace(ctx, t, p) {
    const r = t.radius;
    // Rotating 6-blade turbine driven by real charge & pulse state.
    const rot = t.rotorAngle || 0;
    ctx.save();
    if (typeof ctx.rotate === 'function') ctx.rotate(rot);
    ctx.strokeStyle = p.accent; ctx.lineWidth = Math.max(1.8, r * 0.09);
    for (let i = 0; i < 6; i++) {
      const a = i * (TAU / 6);
      segment(ctx, Math.cos(a) * r * 0.18, Math.sin(a) * r * 0.18,
        Math.cos(a) * r * 0.56, Math.sin(a) * r * 0.56);
    }
    ctx.restore();
    // Powered chevrons mark an active accelerator.
    ctx.strokeStyle = p.light; ctx.lineWidth = Math.max(2.4, r * 0.11);
    ctx.lineJoin = 'round';
    for (let i = -1; i <= 1; i += 2) {
      const y = i * r * 0.22;
      ctx.beginPath(); ctx.moveTo(-r * 0.28, y - r * 0.11);
      ctx.lineTo(0, y + r * 0.11); ctx.lineTo(r * 0.28, y - r * 0.11); ctx.stroke();
    }
    circle(ctx, 0, 0, r * 0.15); ctx.fillStyle = p.light; ctx.fill();
  }
  function drawPressFace(ctx, t, p) {
    const r = t.radius;
    // A recessed chamber, guide rails and a ram driven only by an actual clone pulse.
    const lit = !t.locked && t.lastAction === 'clone' && t.pulse > 0.05;
    const stroke = lit ? clamp(t.pulse, 0, 1) : 0;
    rounded(ctx, -r * 0.56, -r * 0.44, r * 1.12, r * 0.88, r * 0.12);
    ctx.fillStyle = p.dark; ctx.fill();
    ctx.strokeStyle = p.mid; ctx.lineWidth = Math.max(1, r * 0.055); ctx.stroke();
    ctx.strokeStyle = p.light; ctx.lineWidth = Math.max(1, r * 0.065);
    for (const x of [-r * 0.49, r * 0.49]) segment(ctx, x, -r * 0.39, x, r * 0.39);
    const ramY = -r * 0.37 + stroke * r * 0.18;
    rounded(ctx, -r * 0.42, ramY, r * 0.84, r * 0.11, r * 0.04);
    ctx.fillStyle = p.light; ctx.fill();
    for (const x of [-r * 0.28, r * 0.28]) {
      circle(ctx, x, 0, r * 0.26);
      ctx.fillStyle = !t.locked && (x < 0 || lit) ? p.accent : p.dark; ctx.fill();
      ctx.strokeStyle = p.light; ctx.lineWidth = 2; ctx.stroke();
    }
    // Mechanical latch arm reflecting real lock/unlock progress.
    const latch = t.latchProgress != null ? clamp(t.latchProgress, 0, 1) : (t.locked ? 0 : 1);
    if (latch < 0.98) {
      ctx.save();
      ctx.strokeStyle = '#e6b977'; ctx.lineWidth = 3;
      const offset = latch * r * 0.45;
      segment(ctx, -r * 0.42, -offset, r * 0.42, -offset);
      ctx.restore();
    }
  }
  function drawBrittleFace(ctx, t, p) {
    const r = t.radius;
    const fraction = clamp(t.hp / Math.max(1, t.maxHp), 0, 1);
    ctx.strokeStyle = p.dark; ctx.lineWidth = 2.5;
    // Crack count follows actual lost HP, never an elapsed-time animation.
    for (let i = 0; i < Math.ceil((1 - fraction) * 6); i++) {
      const a = i * 2.399963 + 0.3;
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * r * 0.36, Math.sin(a) * r * 0.36);
      ctx.lineTo(Math.cos(a + 0.18) * r * 0.68, Math.sin(a + 0.18) * r * 0.68);
      ctx.lineTo(Math.cos(a - 0.1) * r * 0.90, Math.sin(a - 0.1) * r * 0.90); ctx.stroke();
    }
  }
  function ringMeter(ctx, r, fraction, color) {
    ctx.strokeStyle = 'rgba(10,16,27,.90)'; ctx.lineWidth = Math.max(4.5,r*.18);
    circle(ctx, 0, 0, r * 0.84); ctx.stroke();
    if (fraction > 0) {
      ctx.strokeStyle = color; ctx.lineWidth = Math.max(4,r*.15);
      ctx.beginPath(); ctx.arc(0, 0, r * 0.84, -Math.PI / 2, -Math.PI / 2 + TAU * fraction); ctx.stroke();
    }
  }
  function drawMachine(ctx, tile) {
    const p = PALETTE[tile.tileType];
    if (!p) return false;
    ctx.save();
    mount(ctx, tile, p);
    if (tile.broken) {
      // A dark empty socket is not a solid collider.
      circle(ctx, tile.anchorX, tile.anchorY, tile.radius * 0.78);
      ctx.fillStyle = '#131921'; ctx.fill();
      ctx.strokeStyle = p.dark; ctx.lineWidth = 2; ctx.stroke();
      ctx.restore(); return true;
    }
    const r = tile.radius;
    ctx.translate(tile.x, tile.y);
    // Restrained reaction halo: only actual machine pulse, never a predicted contact.
    if (Number.isFinite(tile.pulse) && tile.pulse > .05) {
      ctx.save();ctx.globalAlpha=.60*clamp(tile.pulse,0,1);
      ctx.strokeStyle=p.accent;ctx.lineWidth=Math.max(2,r*.09);
      circle(ctx,0,0,r*(1.12+.10*(1-clamp(tile.pulse,0,1))));ctx.stroke();ctx.restore();
    }
    circle(ctx, r * 0.12, r * 0.20, r);
    ctx.fillStyle = 'rgba(2,6,14,.40)'; ctx.fill();
    const body = ctx.createLinearGradient(-r, -r, r, r);
    body.addColorStop(0, p.light); body.addColorStop(0.38, p.mid); body.addColorStop(1, p.dark);
    circle(ctx, 0, 0, r);
    ctx.fillStyle = body; ctx.fill();
    ctx.strokeStyle = p.dark; ctx.lineWidth = 2; ctx.stroke();
    circle(ctx, 0, 0, r * 0.72);
    const face = ctx.createRadialGradient(-r * 0.25, -r * 0.35, 1, 0, 0, r * 0.8);
    face.addColorStop(0, p.mid); face.addColorStop(1, p.dark);
    ctx.fillStyle = face; ctx.fill();
    ctx.strokeStyle = p.light; ctx.lineWidth = 1.5; ctx.stroke();

    if (tile.tileType === 'spring') drawSpringFace(ctx, tile, p);
    if (tile.tileType === 'motor') drawMotorFace(ctx, tile, p);
    if (tile.tileType === 'press') drawPressFace(ctx, tile, p);
    if (tile.tileType === 'brittle') drawBrittleFace(ctx, tile, p);
    if (tile.capacity > 0) ringMeter(ctx, r, tile.locked ? 0 : clamp(tile.charge / tile.capacity, 0, 1), p.accent);
    if (tile.locked) {
      ctx.strokeStyle = '#e6b977'; ctx.lineWidth = 3;
      ctx.strokeRect(-r * 0.22, -r * 0.05, r * 0.44, r * 0.33);
      ctx.beginPath(); ctx.arc(0, -r * 0.05, r * 0.16, Math.PI, TAU); ctx.stroke();
    }
    if (tile.maxHp > 0) ringMeter(ctx, r, clamp(tile.hp / tile.maxHp, 0, 1), p.accent);

    if (tile.pulse > 0) {
      ctx.globalAlpha = clamp(tile.pulse * 0.75, 0, 0.75);
      ctx.strokeStyle = p.accent; ctx.lineWidth = 3;
      // Highlight is clipped to the real circular contact face.
      ctx.beginPath();
      const angle = Math.atan2(tile.lastNormalY, tile.lastNormalX);
      ctx.arc(0, 0, r - 1.5, angle - 0.7, angle + 0.7); ctx.stroke();
    }
    ctx.restore();
    return true;
  }

  function drawSensor(ctx, gate, simTime, lightTheme) {
    if (!gate.machine || !['multiply','add','speed'].includes(gate.kind)) return false;
    const left = gate.x - gate.width / 2, right = gate.x + gate.width / 2;
    const color = gate.kind === 'speed' ? '#5ce4b0' : '#d5acff';
    const last = gate.machine.lastTime;
    const age = Number.isFinite(last) && last <= simTime ? simTime-last : Infinity;
    const active = age < 0.28;
    ctx.save();
    // Flat dashed trigger plane with no opaque bar. Balls cross the aperture.
    ctx.strokeStyle = color; ctx.globalAlpha = active ? 0.9 : 0.68;
    ctx.lineWidth = active ? 6 : 3.5;
    if (typeof ctx.setLineDash === 'function') ctx.setLineDash(active ? [] : [9, 9]);
    segment(ctx, left, gate.y, right, gate.y);
    if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    // Recessed floor markers, not obstructing mechanical posts.
    for (const x of [left, right]) {
      rounded(ctx, x - 7, gate.y - 15, 14, 30, 5);
      ctx.fillStyle = lightTheme ? '#42566b' : '#233348'; ctx.fill();
      ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
    }
    ctx.fillStyle = lightTheme ? '#172d42' : '#f1f5f9';
    ctx.strokeStyle = lightTheme ? 'rgba(255,255,255,0.88)' : 'rgba(10,16,27,0.92)';
    ctx.lineWidth = 7;
    ctx.lineJoin = 'round';
    ctx.font = '900 38px Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    let label = gate.kind === 'speed' ? 'TURBO' : 'CLONE';
    if (active && gate.machine.lastAction === 'clone' && Number.isFinite(gate.machine.amount)) label = '+' + gate.machine.amount;
    if (active && gate.machine.lastAction === 'boost') label = 'BOOST';
    // Real sensor age drives a brief energy sweep and a readable label pop.
    // No invented activations, extra particles, or per-frame blur.
    if(active){
      const energy=1-age/.28,scale=1+.12*energy;
      const half=Math.max(0,Math.min((gate.width-24)*.44,55));
      ctx.save();
      ctx.strokeStyle=color;ctx.globalAlpha=.75*energy;ctx.lineWidth=2;
      ctx.beginPath();
      for(const side of [-1,1]){
        ctx.moveTo(gate.x+side*half*.30,gate.y-9);
        ctx.lineTo(gate.x+side*half*.55,gate.y-9);
        ctx.lineTo(gate.x+side*half*.65,gate.y-13);
        ctx.lineTo(gate.x+side*half,gate.y-9);
      }
      ctx.stroke();ctx.restore();
      ctx.save();ctx.translate(gate.x,gate.y-12-2*energy);ctx.scale(scale,scale);
      if (typeof ctx.strokeText === 'function') ctx.strokeText(label,0,0,Math.max(1,gate.width-16)/scale);
      ctx.fillText(label,0,0,Math.max(1,gate.width-16)/scale);ctx.restore();
    }else{
      if (typeof ctx.strokeText === 'function') ctx.strokeText(label,gate.x,gate.y-12,gate.width-16);
      ctx.fillText(label,gate.x,gate.y-12,gate.width-16);
    }
    ctx.restore();
    return true;
  }

  function stableUnit(seed, index) {
    let x = (seed ^ Math.imul(index + 1, 0x9e3779b9)) >>> 0;
    x = Math.imul(x ^ (x >>> 16), 0x7feb352d) >>> 0;
    x = Math.imul(x ^ (x >>> 15), 0x846ca68b) >>> 0;
    return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
  }
  function seedOf(id) {
    let h = 2166136261;
    for (const ch of String(id)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return h >>> 0;
  }
  // Visual debris is analytical in simulation time. It is not another physics
  // body and cannot damage or block marbles. At a held finish it stays put.
  function drawFragments(ctx, ob, simTime, lightTheme) {
    if (!ob.broken || !Number.isFinite(ob.brokenAt)) return 0;
    const age = simTime - ob.brokenAt;
    if (age < 0 || age > 0.78) return 0;
    const width = ob.width || ob.radius * 2;
    const height = ob.height || ob.radius * 2;
    const seed = seedOf(ob.id);
    const count = ob.kind === 'barrier' ? 12 : 7;
    const nx = ob.breakNormalX || 0, ny = ob.breakNormalY ?? -1;
    ctx.save();
    ctx.globalAlpha = clamp(1 - age / 0.78, 0, 1);
    for (let i = 0; i < count; i++) {
      const u = stableUnit(seed, i * 5), v = stableUnit(seed, i * 5 + 1);
      const speed = 85 + stableUnit(seed, i * 5 + 2) * 240;
      const dx = (u - 0.5) * width * 0.85 + (nx * speed + (u - 0.5) * 180) * age;
      const dy = (v - 0.5) * height * 0.85 + (ny * speed + (v - 0.5) * 160) * age + 240 * age * age;
      const w = width / (ob.kind === 'barrier' ? 5 : 3) * (0.4 + stableUnit(seed, i * 5 + 3) * 0.65);
      const h = Math.min(height * 0.65, w * 0.8);
      ctx.save(); ctx.translate(ob.x + dx, ob.y + dy);
      ctx.rotate((stableUnit(seed, i * 5 + 4) - 0.5) * (1 + age * 8));
      ctx.fillStyle = lightTheme ? '#7f6250' : '#bca28b';
      ctx.beginPath(); ctx.moveTo(-w / 2, -h / 2); ctx.lineTo(w / 2, -h * 0.25);
      ctx.lineTo(w * 0.2, h / 2); ctx.lineTo(-w * 0.4, h * 0.30); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#584434'; ctx.lineWidth = 1.3; ctx.stroke(); ctx.restore();
    }
    ctx.restore(); return count;
  }

  function drawJaw(ctx, gate, arenaLeft, arenaRight, flash, tok) {
    if (!gate || gate.kind !== 'narrowing') return false;
    const gx = typeof gate.x === 'number' ? gate.x : 540;
    const gy = typeof gate.y === 'number' ? gate.y : 600;
    const gw = gate.w || gate.width || 120;
    const gh = Math.max(26, gate.h || gate.height || 30);
    const openLeft = gx - gw * 0.5;
    const openRight = gx + gw * 0.5;
    const leftWallW = Math.max(0, openLeft - arenaLeft);
    const rightWallW = Math.max(0, arenaRight - openRight);

    ctx.save();
    // Threaded lead-screw guide rail across the arena
    ctx.strokeStyle = tok.isDark ? 'rgba(148, 163, 184, 0.35)' : 'rgba(51, 65, 85, 0.35)';
    ctx.lineWidth = 4;
    segment(ctx, arenaLeft, gy, arenaRight, gy);

    for (const jaw of [{ x: arenaLeft, w: leftWallW, dir: 1 }, { x: openRight, w: rightWallW, dir: -1 }]) {
      if (jaw.w <= 4) continue;
      ctx.fillStyle = tok.obstacleShadow;
      rounded(ctx, jaw.x + 2, gy - gh * 0.5 + 4, jaw.w, gh, 6);
      ctx.fill();

      rounded(ctx, jaw.x, gy - gh * 0.5, jaw.w, gh, 6);
      ctx.fillStyle = tok.jawFill; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = tok.obstacleStroke; ctx.stroke();

      // Rack-and-pinion hazard stripe band on jaw head
      const headX = jaw.dir > 0 ? jaw.x + jaw.w - Math.min(28, jaw.w - 4) : jaw.x + 2;
      const headW = Math.min(26, Math.max(0, jaw.w - 4));
      if (headW > 6) {
        ctx.fillStyle = tok.jawStripe || 'rgba(251, 191, 36, 0.45)';
        ctx.fillRect(headX, gy - gh * 0.5 + 4, headW, gh - 8);
      }
      ctx.fillStyle = tok.obstacleBevel;
      ctx.fillRect(jaw.x + 4, gy - gh * 0.5 + 2, Math.max(0, jaw.w - 8), 3);
    }

    const gapColor = flash > 0 ? '#facc15' : '#38bdf8';
    ctx.fillStyle = gapColor;
    ctx.fillRect(openLeft - 5, gy - gh * 0.5 - 3, 7, gh + 6);
    ctx.fillRect(openRight - 2, gy - gh * 0.5 - 3, 7, gh + 6);

    // Aperture-edge chevrons point into the real opening, not a fictional trajectory.
    ctx.strokeStyle=gapColor;ctx.lineWidth=3;
    if(gw>22){
      for(const side of [-1,1]){
        const edge=gx+side*gw*.5;
        ctx.beginPath();ctx.moveTo(edge+side*15,gy-9);ctx.lineTo(edge+side*5,gy);ctx.lineTo(edge+side*15,gy+9);ctx.stroke();
      }
    }
    // Place aperture width readout on the solid left jaw instead of over the gap
    // so passing marbles and central obstacles never collide with text.
    if (leftWallW >= 68) {
      const badgeW = 54, badgeH = 22;
      const bx = arenaLeft + leftWallW - badgeW - 10;
      const by = gy - badgeH * 0.5;
      ctx.fillStyle = 'rgba(2, 6, 23, 0.72)';
      rounded(ctx, bx, by, badgeW, badgeH, 6);
      ctx.fill();
      ctx.fillStyle = tok.gateText || '#f8fafc';
      ctx.font = '800 17px Arial, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(Math.round(gw)), bx + badgeW * 0.5, gy + 1);
    }
    ctx.restore();
    return true;
  }

  function drawGearRotator(ctx, ob, tok, flash) {
    if (!ob || ob.kind !== 'rotator') return false;
    const len = ob.length || 180;
    const thick = ob.thickness || 20;
    const rad = thick * 0.5;
    const angle = ob.angle || 0;
    const activeFlash = Math.max(flash || 0, ob.pulse || 0);

    ctx.save();
    ctx.translate(ob.x + 4, ob.y + 6);
    if (typeof ctx.rotate === 'function') ctx.rotate(angle);
    ctx.fillStyle = tok.obstacleShadow;
    rounded(ctx, -len * 0.5, -thick * 0.5, len, thick, rad);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(ob.x, ob.y);
    if (typeof ctx.rotate === 'function') ctx.rotate(angle);

    const barGrad = ctx.createLinearGradient(0, -thick * 0.5, 0, thick * 0.5);
    barGrad.addColorStop(0, tok.obstacleTop);
    barGrad.addColorStop(1, tok.obstacleBottom);
    ctx.fillStyle = barGrad;
    rounded(ctx, -len * 0.5, -thick * 0.5, len, thick, rad);
    ctx.fill();
    ctx.strokeStyle = activeFlash > 0.05 ? '#facc15' : tok.obstacleStroke;
    ctx.lineWidth = 2 + activeFlash;
    ctx.stroke();

    // Rubberized end-bumpers
    ctx.fillStyle = '#f59e0b';
    rounded(ctx, -len * 0.5 + 3, -thick * 0.5 + 3, 20, thick - 6, 4);
    ctx.fill();
    rounded(ctx, len * 0.5 - 23, -thick * 0.5 + 3, 20, thick - 6, 4);
    ctx.fill();

    // Toothed central gear hub
    const hubR = Math.max(12, thick * 0.62);
    ctx.fillStyle = tok.obstacleBottom;
    for (let i = 0; i < 8; i++) {
      const a = i * (TAU / 8);
      ctx.save();
      if (typeof ctx.rotate === 'function') ctx.rotate(a);
      ctx.fillRect(-3, -hubR - 4, 6, 6);
      ctx.restore();
    }
    circle(ctx, 0, 0, hubR);
    ctx.fillStyle = tok.pegFill; ctx.fill();
    ctx.strokeStyle = tok.obstacleStroke; ctx.lineWidth = 2; ctx.stroke();
    circle(ctx, 0, 0, hubR * 0.42);
    ctx.fillStyle = tok.pegCore; ctx.fill();
    ctx.restore();
    return true;
  }

  return { drawMachine, drawSensor, drawFragments, drawJaw, drawGearRotator };
});
