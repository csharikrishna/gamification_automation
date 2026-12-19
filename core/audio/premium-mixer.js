// Premium audio mixer: physically modelled impacts, musical gate cues, a soft music bed and a room.
//
// Same interface as AudioSynthesizer (generateWav(events, seconds, path)); used for games whose
// manifest declares audio: 'premium'. Deterministic: no Math.random, variation comes from event data.
//
//   impact (mat, speed, x)  modal synthesis per material: a few damped resonances + a contact click.
//                           glass marble on steel pin = bright ring, on acrylic gate = woody thock,
//                           on glass wall = short tick, marble on marble = clack, on wood tray = thud.
//                           Loudness and brightness follow impact speed; panned by x; dense passages
//                           are levelled so 200 marbles sound like rain, not noise.
//   gate                    glass shatter (resonant noise) + sub thump + a chime that climbs a
//                           pentatonic scale gate by gate (the race "plays a tune" as it advances)
//   multiplication          a quick sparkle arpeggio, longer when more marbles are born
//   intro / tension / lead / finish   whoosh-hit, riser + heartbeat, two-note cue, impact + chord swell
//   music bed               a low pad and a soft pulse that build towards the climax and duck under hits
//   room                    Freeverb-style stereo reverb on a send

const fs = require('fs');
const {renderMusicBed,selectMusicStyle}=require('./music-direction');

const SR = 48000;
const TAU = 2 * Math.PI;
// Pentatonic scale (A minor pentatonic), semitones from A3
const PENTA = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24, 27];
const noteHz = (semi) => 220 * Math.pow(2, semi / 12);

// Deterministic hash → [0, 1)
function hash01(a, b = 0) {
  let h = (Math.imul((a * 1e3) | 0, 2654435761) ^ Math.imul((b + 1) | 0, 1597334677)) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

// Modal recipes per material: [frequency ratio, decay seconds, gain] + base frequency range + click
const MATERIALS = {
  pin:   { base: [550, 850], modes: [[1, 0.035, 1], [2.37, 0.016, 0.42]], click: 0.21, gain: 0.16, ref: 650 },
  peg:   { base: [2300, 3300], modes: [[1, 0.11, 1], [2.76, 0.06, 0.55], [5.4, 0.03, 0.3], [8.9, 0.015, 0.15]], click: 0.25, gain: 0.30, ref: 650 },
  tile:  { base: [700, 1000],  modes: [[1, 0.045, 1], [2.32, 0.028, 0.5], [4.1, 0.015, 0.25], [0.27, 0.09, 0.45]], click: 0.45, gain: 0.34, ref: 700 },
  wall:  { base: [3200, 4400], modes: [[1, 0.035, 1], [2.1, 0.02, 0.4]], click: 0.35, gain: 0.16, ref: 600 },
  ball:  { base: [3600, 5200], modes: [[1, 0.022, 1], [1.59, 0.016, 0.6], [2.83, 0.01, 0.3]], click: 0.5, gain: 0.22, ref: 500 },
  floor: { base: [260, 420],   modes: [[1, 0.06, 1], [2.7, 0.03, 0.4]], click: 0.6, gain: 0.30, ref: 500 }
};

class PremiumAudio {
  constructor(sampleRate = SR) { this.sr = sampleRate; }

  generateWav(events, seconds, outputPath, opts = {}) {
    const n = Math.ceil(seconds * this.sr);
    const dryL = new Float32Array(n), dryR = new Float32Array(n);
    const sendL = new Float32Array(n), sendR = new Float32Array(n);   // reverb send
    const duck = new Float32Array(n).fill(1);                         // music/impact ducking
    const bus = { dryL, dryR, sendL, sendR, n };

    const sorted = events.slice().sort((a, b) => a.time - b.time);
    // Ducking under gates and the finish
    for (const ev of sorted) {
      if (ev.type === 'gate') this.duckAt(duck, ev.time, 0.55, 0.5);
      if (ev.type === 'finish') this.duckAt(duck, ev.time, 0.4, 1.6);
    }

    // Impact density (events per 60 ms window) levels busy passages
    const win = Math.floor(0.06 * this.sr), bins = new Float32Array(Math.ceil(n / win) + 1);
    for (const ev of sorted) if (ev.type === 'impact') bins[Math.floor(ev.time * this.sr / win)] += 1;

    let gateCount = { left: 0, right: 0 };
    const finish = sorted.find(e => e.type === 'finish');
    const tension = sorted.find(e => e.type === 'tension');

    sorted.forEach((ev, i) => {
      const at = Math.floor(ev.time * this.sr);
      if (at >= n) return;
      const pan = ev.x !== undefined ? Math.max(-0.85, Math.min(0.85, (ev.x - 540) / 540 * 0.9)) : (ev.lane === 'left' ? -0.4 : ev.lane === 'right' ? 0.4 : 0);
      if (ev.type === 'impact') {
        const dens = bins[Math.floor(at / win)] || 1;
        this.impact(bus, at, ev, i, pan, 1 / Math.sqrt(Math.max(1, dens / 3)), duck);
      } else if (['fruit_drop','fruit_merge','brick','pocket'].includes(ev.type)) {
        this.accent(bus,at,ev,pan);
      } else if (ev.type === 'gate') {
        const k = gateCount[ev.lane] = (gateCount[ev.lane] || 0) + 1;
        // Dense Plinko runs need short notes. Keep the glass crash for race gates.
        if (ev.gold) this.accent(bus,at,{type:'gold',tier:[3,5,4,7][(k-1)%4]},pan);
        else this.gate(bus, at, ev, k, pan);
      } else if (ev.type === 'multiplication') {
        this.sparkle(bus, at, ev.count || 6, pan, i);
      } else if (ev.type === 'intro') {
        this.whooshHit(bus, at);
      } else if (ev.type === 'tension') {
        this.riser(bus, at, finish ? Math.max(0.6, finish.time - ev.time) : 2.5);
      } else if (ev.type === 'lead') {
        this.leadCue(bus, at, pan);
      } else if (ev.type === 'finish') {
        if(opts.bridge)this.bridge(bus,at);else this.finishHit(bus,at);
      }
    });

    if (opts.music !== false && opts.music !== 'off') {
      const style=selectMusicStyle(opts.musicStyle||'classic','race',opts.musicSeed||0);
      const tensionAt=tension?tension.time:seconds*.7,finishAt=finish?finish.time:seconds-3;
      if(style==='classic')this.musicBed(bus,seconds,duck,tensionAt,finishAt);
      else renderMusicBed({bus,sampleRate:this.sr,duck,duration:seconds,style,seed:opts.musicSeed||0,tensionAt,finishAt,
        dramaTimes:sorted.filter(e=>['gate','lead','multiplication','tension','finish'].includes(e.type)).map(e=>e.time),gain:opts.music==='full'?1:.38});
    }

    // Room: Freeverb-style reverb on the send, mixed under the dry signal
    const [wetL, wetR] = this.reverb(sendL, sendR);
    const outL = new Float32Array(n), outR = new Float32Array(n);
    for (let s = 0; s < n; s++) {
      outL[s] = this.soft(dryL[s] + wetL[s] * 0.32);
      outR[s] = this.soft(dryR[s] + wetR[s] * 0.32);
    }
    // Gentle fade at the very end
    const fade = Math.floor(0.25 * this.sr);
    for (let s = Math.max(0, n - fade); s < n; s++) { const g = (n - s) / fade; outL[s] *= g; outR[s] *= g; }
    if(typeof opts.musicStyle==='string'&&opts.musicStyle.startsWith('immersive_')){
      // Linked pre-master safety headroom for the richer arrangement; final
      // AAC true peak is still checked after the existing FFmpeg master.
      const {applyRestrainedMastering}=require('./audio-mastering')((v,a,b)=>Math.max(a,Math.min(b,v)));
      applyRestrainedMastering(outL,outR,this.sr,{targetLufs:-18,ceiling:.70});
    }
    fs.writeFileSync(outputPath, this.wav([outL, outR]));
    return outputPath;
  }

  // ---- building blocks ---------------------------------------------------------------------------
  put(bus, at, L, R, send = 0.25) {
    // Writes a mono-generated signal (array) with stereo gains into dry + reverb send
    return (s, v) => {
      const k = at + s;
      if (k >= bus.n) return;
      bus.dryL[k] += v * L; bus.dryR[k] += v * R;
      if (send) { bus.sendL[k] += v * L * send; bus.sendR[k] += v * R * send; }
    };
  }

  gains(pan) { const a = (pan + 1) * Math.PI / 4; return [Math.cos(a), Math.sin(a)]; }

  duckAt(duck, t, depth, len) {
    const a = Math.floor(t * this.sr), L = Math.floor(len * this.sr), att = Math.floor(0.015 * this.sr);
    for (let s = -att; s < L; s++) {
      const k = a + s; if (k < 0 || k >= duck.length) continue;
      const env = s < 0 ? (s + att) / att : 1 - s / L;
      duck[k] = Math.min(duck[k], 1 - depth * Math.max(0, env));
    }
  }

  impact(bus, at, ev, i, pan, level, duck) {
    const m = MATERIALS[ev.mat] || MATERIALS.tile;
    const v = Math.min(1.6, (ev.speed || 200) / m.ref);
    const amp = m.gain * Math.pow(v, 1.3) * level * (0.85 + 0.3 * hash01(i, 1)) * (0.6 + 0.4 * duck[at]);
    if (amp < 0.004) return;
    const base = m.base[0] + (m.base[1] - m.base[0]) * hash01(i, 2);
    const bright = 0.5 + 0.5 * Math.min(1, v);                       // harder hits excite higher modes
    const [L, R] = this.gains(pan);
    const w = this.put(bus, at, L, R, ev.mat === 'peg' ? 0.35 : 0.2);
    const len = Math.floor(Math.max(...m.modes.map(x => x[1])) * 5 * this.sr);
    const modes = m.modes.map(([ratio, decay, g], j) => ({ f: base * ratio * (1 + 0.004 * (hash01(i, 3 + j) - 0.5)), d: decay * (0.8 + 0.4 * v), g: g * (j === 0 ? 1 : bright), ph: hash01(i, 9 + j) * TAU }));
    const clickLen = Math.floor(0.0015 * this.sr);
    let seed = (i * 2654435761) >>> 0;
    for (let s = 0; s < len; s++) {
      const t = s / this.sr;
      let y = 0;
      for (const md of modes) y += md.g * Math.exp(-t / md.d) * Math.sin(TAU * md.f * t + md.ph);
      if (s < clickLen) { seed = (seed * 1664525 + 1013904223) >>> 0; y += m.click * ((seed / 4294967296) - 0.5) * 2 * (1 - s / clickLen); }
      w(s, y * amp * 0.5);
    }
  }

  gate(bus, at, ev, k, pan) {
    const [L, R] = this.gains(pan * 0.6);
    const w = this.put(bus, at, L, R, 0.5);
    const len = Math.floor(1.4 * this.sr);
    const note = noteHz(PENTA[Math.min(PENTA.length - 1, k + 1)] + 12);
    const final = !!ev.final;
    let seed = (at * 747796405) >>> 0, lp = 0, bp1 = 0, bp2 = 0;
    for (let s = 0; s < len; s++) {
      const t = s / this.sr;
      // Shatter: noise through a resonant band, fast decay with a crackle tail
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const nz = (seed / 4294967296) * 2 - 1;
      bp1 += 0.35 * (nz - bp1); bp2 += 0.35 * (bp1 - bp2);
      const glass = (nz - bp2) * Math.exp(-t / 0.09) * 0.42 + (nz - bp2) * Math.exp(-t / 0.35) * 0.06 * (((s >> 9) % 3) === 0 ? 1 : 0.3);
      // Sub thump with a falling pitch
      const thump = Math.sin(TAU * (55 + 60 * Math.exp(-t / 0.05)) * t) * Math.exp(-t / 0.16) * 0.55;
      // Chime: the gate's note with a bell partial
      const ch = (Math.sin(TAU * note * t) + 0.35 * Math.sin(TAU * note * 2.76 * t) * Math.exp(-t / 0.15)) * Math.exp(-t / (final ? 0.9 : 0.5)) * 0.22;
      lp += 0.08 * (thump - lp);
      w(s, glass + thump + ch * (final ? 1.4 : 1));
    }
  }

  sparkle(bus, at, count, pan, i) {
    const notes = Math.min(7, 3 + Math.floor(Math.log2(Math.max(2, count))));
    for (let j = 0; j < notes; j++) {
      const start = at + Math.floor(j * 0.045 * this.sr);
      const f = noteHz(PENTA[(j + 3) % PENTA.length] + 24);
      const [L, R] = this.gains(Math.max(-0.9, Math.min(0.9, pan + (j % 2 ? 0.25 : -0.25))));
      const w = this.put(bus, start, L, R, 0.6);
      const len = Math.floor(0.35 * this.sr);
      for (let s = 0; s < len; s++) {
        const t = s / this.sr;
        w(s, (Math.sin(TAU * f * t) + 0.3 * Math.sin(TAU * f * 3.01 * t)) * Math.exp(-t / 0.09) * 0.07);
      }
    }
  }

  whooshHit(bus, at) {
    const w = this.put(bus, at, 0.8, 0.8, 0.4);
    const len = Math.floor(0.9 * this.sr);
    let seed = 12345, lp = 0;
    for (let s = 0; s < len; s++) {
      const t = s / this.sr;
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const nz = (seed / 4294967296) * 2 - 1;
      lp += (0.02 + 0.25 * Math.min(1, t / 0.35)) * (nz - lp);
      const whoosh = lp * Math.min(1, t / 0.3) * Math.exp(-Math.max(0, t - 0.32) / 0.12) * 0.35;
      const hit = t > 0.33 ? Math.sin(TAU * (48 + 70 * Math.exp(-(t - 0.33) / 0.04)) * (t - 0.33)) * Math.exp(-(t - 0.33) / 0.2) * 0.7 : 0;
      w(s, whoosh + hit);
    }
  }

  riser(bus, at, dur) {
    const w = this.put(bus, at, 0.75, 0.75, 0.5);
    const len = Math.floor(dur * this.sr);
    let seed = 999, lp = 0;
    for (let s = 0; s < len; s++) {
      const t = s / this.sr, p = t / dur;
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const nz = (seed / 4294967296) * 2 - 1;
      lp += (0.01 + 0.3 * p * p) * (nz - lp);
      const beatT = t % 0.5;                                  // heartbeat at 120 bpm, lub-dub
      const hb = (Math.sin(TAU * 52 * beatT) * Math.exp(-beatT / 0.06) + (beatT > 0.16 ? 0.7 * Math.sin(TAU * 48 * (beatT - 0.16)) * Math.exp(-(beatT - 0.16) / 0.06) : 0)) * 0.35;
      w(s, lp * p * 0.22 + hb * (0.5 + 0.5 * p));
    }
  }

  leadCue(bus, at, pan) {
    const [L, R] = this.gains(pan);
    for (const [k, semi] of [[0, 19], [1, 24]]) {
      const w = this.put(bus, at + Math.floor(k * 0.08 * this.sr), L, R, 0.5);
      const f = noteHz(semi), len = Math.floor(0.4 * this.sr);
      for (let s = 0; s < len; s++) { const t = s / this.sr; w(s, Math.sin(TAU * f * t) * Math.exp(-t / 0.12) * 0.09); }
    }
  }

  // Soft pitch bend on a drop, a rising bell on a merge, a short wooden
  // transient for a shattered tile. Ordinary actions leave room for the bed.
  accent(bus, at, ev, pan) {
    const [l,r]=this.gains(pan),write=this.put(bus,at,l,r,.14);
    const merge=ev.type==='fruit_merge'||ev.type==='gold',tile=ev.type==='brick';
    const hz=merge?noteHz(PENTA[Math.min(8,ev.tier??1)]):tile?330:ev.type==='pocket'?245:176;
    const amp=merge?.24:tile?.17:.095,decay=merge?.135:tile?.045:.055;
    for(let i=0;i<decay*6*this.sr&&at+i<bus.n;i++){
      const t=i/this.sr;
      const phase=TAU*hz*(t+(merge?0:.006*(1-Math.exp(-70*t))));
      const onset=Math.min(1,t/.004),env=onset*Math.exp(-t/decay);
      write(i,amp*env*(Math.sin(phase)+.32*Math.sin(phase*(tile?2.72:2))+
        (merge&&t>.055?.48*Math.sin(TAU*hz*1.5*(t-.055)):0)));
    }
  }

  bridge(bus,at){
    this.accent(bus,at,{type:'fruit_merge',tier:1},-.25);
    this.accent(bus,at+Math.round(.19*this.sr),{type:'fruit_merge',tier:3},.25);
  }

  finishHit(bus, at) {
    const w = this.put(bus, at, 0.8, 0.8, 0.7);
    const len = Math.floor(3.2 * this.sr);
    const chord = [0, 7, 12, 16, 19].map(x => noteHz(x + 12 - 9));   // A major-ish lift
    let seed = 4242;
    for (let s = 0; s < len; s++) {
      const t = s / this.sr;
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const nz = ((seed / 4294967296) * 2 - 1) * Math.exp(-t / 0.05) * 0.4;
      const boom = Math.sin(TAU * (42 + 80 * Math.exp(-t / 0.05)) * t) * Math.exp(-t / 0.45) * 0.8;
      let pad = 0;
      for (let j = 0; j < chord.length; j++) pad += Math.sin(TAU * chord[j] * t * (1 + 0.002 * j)) + 0.25 * Math.sin(TAU * chord[j] * 2 * t);
      const swell = Math.min(1, t / 0.25) * Math.exp(-t / 1.6) * 0.07;
      w(s, nz + boom + pad * swell);
    }
  }

  // Soft pad (A minor → F → C → G, 2 s per chord) + pulse; builds after the tension cue
  musicBed(bus, seconds, duck, tensionAt, finishAt) {
    const n = bus.n;
    const prog = [[0, 3, 7], [-4, 0, 3], [3, 7, 10], [-2, 2, 5]];
    const startFade = Math.floor(0.6 * this.sr);
    for (let s = 0; s < n; s++) {
      const t = s / this.sr;
      const chord = prog[Math.floor(t / 2) % prog.length];
      let pad = 0;
      for (let j = 0; j < 3; j++) {
        const f = noteHz(chord[j] - 12);
        pad += Math.sin(TAU * f * t) + 0.5 * Math.sin(TAU * f * 1.003 * t + j) + 0.18 * Math.sin(TAU * f * 2 * t);
      }
      const build = t < tensionAt ? 0.55 + 0.45 * (t / Math.max(1, tensionAt)) : 1;
      const after = t > finishAt ? Math.max(0.35, 1 - (t - finishAt) / 2) : 1;
      const beat = t % 0.5;                                   // soft kick on every beat, hats on off-beats
      const kick = Math.sin(TAU * (50 + 40 * Math.exp(-beat / 0.03)) * beat) * Math.exp(-beat / 0.11) * (t > 1.2 && t < finishAt ? 1 : 0);
      const hatT = (t + 0.25) % 0.5;
      const hat = (((s * 1103515245 + 12345) >>> 16) / 32768 - 1) * Math.exp(-hatT / 0.012) * (t > tensionAt * 0.5 && t < finishAt ? 0.5 : 0);
      const fadeIn = Math.min(1, s / startFade);
      const v = (pad * 0.018 * build * after + kick * 0.11 * build + hat * 0.025) * duck[s] * fadeIn;
      bus.dryL[s] += v; bus.dryR[s] += v;
      bus.sendL[s] += pad * 0.006 * duck[s] * fadeIn; bus.sendR[s] += pad * 0.006 * duck[s] * fadeIn;
    }
  }

  // Freeverb (Jezar): 8 lowpass-feedback combs + 4 allpasses per channel, right channel spread
  reverb(inL, inR) {
    const n = inL.length;
    const combs = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617].map(x => Math.round(x * this.sr / 44100));
    const alls = [556, 441, 341, 225].map(x => Math.round(x * this.sr / 44100));
    const run = (input, spread) => {
      const out = new Float32Array(n);
      const cbs = combs.map(len => ({ buf: new Float32Array(len + spread), i: 0, store: 0 }));
      const aps = alls.map(len => ({ buf: new Float32Array(len + spread), i: 0 }));
      const fb = 0.8, damp = 0.3;
      for (let s = 0; s < n; s++) {
        const x = input[s] * 0.015;
        let acc = 0;
        for (const c of cbs) {
          const y = c.buf[c.i];
          c.store = y * (1 - damp) + c.store * damp;
          c.buf[c.i] = x + c.store * fb;
          if (++c.i >= c.buf.length) c.i = 0;
          acc += y;
        }
        for (const a of aps) {
          const b = a.buf[a.i];
          a.buf[a.i] = acc + b * 0.5;
          acc = b - acc;
          if (++a.i >= a.buf.length) a.i = 0;
        }
        out[s] = acc;
      }
      return out;
    };
    return [run(inL, 0), run(inR, 23)];
  }

  soft(x) { return x > 1 || x < -1 ? Math.tanh(x) : x - (x * x * x) / 3 * 0.15; }

  wav(chans) {
    const n = chans[0].length, ch = chans.length;
    const buf = Buffer.alloc(44 + n * ch * 2);
    buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * ch * 2, 4); buf.write('WAVE', 8);
    buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(ch, 22);
    buf.writeUInt32LE(this.sr, 24); buf.writeUInt32LE(this.sr * ch * 2, 28); buf.writeUInt16LE(ch * 2, 32); buf.writeUInt16LE(16, 34);
    buf.write('data', 36); buf.writeUInt32LE(n * ch * 2, 40);
    let o = 44;
    for (let s = 0; s < n; s++) for (let c = 0; c < ch; c++) { const v = Math.max(-1, Math.min(1, chans[c][s])); buf.writeInt16LE(Math.round(v * 32767), o); o += 2; }
    return buf;
  }
}

module.exports = { PremiumAudio, MATERIALS };
