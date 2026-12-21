'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { scoreFrame } = require('./opening-cover');
// Keep all candidates before the payoff. A brick launch needs a little longer
// than a lane race to reach the subject. Select decoded frames by exact index.
function candidates(game, finish) {
  const times = {
    brick_breaker: [1.6, 2.2, 2.8, 3.4],
    suika_game: [0.3, 1.1, 2.1, 3.1],
    mega_plinko: [1.4, 2, 2.6, 3.2],
  }[game] || [0.35, 0.75, 1.05, 1.4];
  return times.map((t) => Math.round(t * 60)).filter((n) => n / 60 < finish - 1);
}
function selectFrame(file, game, finish) {
  const frames = candidates(game, finish);
  if (!frames.length) throw Error('No valid opening frame');
  const w = 135,
    h = 240,
    bytes = w * h * 3;
  const select = 'select=' + frames.map((n) => 'eq(n\\,' + n + ')').join('+');
  const data = execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-nostdin',
      '-i',
      file,
      '-vf',
      select + ',scale=135:240:flags=area',
      '-frames:v',
      String(frames.length),
      '-fps_mode',
      'passthrough',
      '-pix_fmt',
      'rgb24',
      '-f',
      'rawvideo',
      'pipe:1',
    ],
    { timeout: 60000 }
  );
  if (data.length !== bytes * frames.length) throw Error('Opening frame count mismatch');
  const scored = frames.map((frameIndex, i) => {
    const rgb = data.subarray(bytes * i, bytes * (i + 1));
    const { detail, color } = scoreFrame(rgb, null, w, h);
    return { frameIndex, score: detail * 0.7 + color * 0.3 };
  });
  return scored.sort((a, b) => b.score - a.score || a.frameIndex - b.frameIndex)[0].frameIndex;
}

// The art is a crop of the verified round, never a reconstructed outcome.
// Draw a separate poster, leaving every frame of the encoded game untouched.
async function compose({ frame, game, mode, angle }) {
  const img = new Image();
  img.src = frame;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1920;
  const c = canvas.getContext('2d'),
    fruit = game === 'suika_game',
    bricks = game === 'brick_breaker';
  const ink = fruit ? '#154632' : '#fff9e6',
    paper = fruit ? '#f7efd6' : bricks ? '#101b2c' : '#0a111e';
  const pop = fruit ? '#b34322' : bricks ? '#ff986b' : game === 'mega_plinko' ? '#ffcf53' : '#bef06d';
  c.fillStyle = paper;
  c.fillRect(0, 0, 1080, 1920);
  const T = globalThis.EpisodeTypography;
  function type(s, x, y, size, color, {width=920, weight=760, min=size, align='left', maxLines=1}={}) {
    const layout = T.fit(c,s,{width,size,min,weight,maxLines});
    T.paint(c,layout,x,y,color,{align});
    return layout;
  }
  const number = (s) => /^(\d[\d,.]*)\s+(.+)$/.exec(s);
  const centered = {align:'center'};
  const giant = mode === 'giant_vs_swarm';
  const crop = fruit
    ? [174, 1102, 732, 516]
    : bricks
      ? [91, 330, 898, 880]
      : giant
        ? [39, 365, 875, 643]
        : game === 'mega_plinko'
          ? [50, 480, 980, 1300]
          : [55, 365, 911, 978];
  const versus = /^(\d+) vs (\d+)$/i.exec(angle.title);
  const plinko=game==='mega_plinko';
  const artWidth=plinko?806:1080;
  const height = Math.round((artWidth * crop[3]) / crop[2]),
    centerY = versus ? 1055 : 1020,
    y = centerY - height / 2;
  c.save();
  c.translate(540, centerY);
  c.rotate(bricks ? -0.065 : 0);
  c.translate(-540, -centerY);
  c.drawImage(img, ...crop, bricks ? -46 : (1080-artWidth)/2, y, bricks ? 1172 : artWidth, height);
  c.restore();
  for (const [top, h, fade] of [
    [0, y + 130, false],
    [y + height - (plinko?0:124), 1920 - y - height + (plinko?0:124), true],
  ]) {
    const g = c.createLinearGradient(0, top, 0, top + h);
    g.addColorStop(0, fade ? paper + '00' : paper);
    g.addColorStop(fade ? 0.36 : 0.64, paper);
    g.addColorStop(1, fade ? paper : paper + '00');
    c.fillStyle = g;
    c.fillRect(0, top, 1080, h);
  }
  // A poster is not a UI: one unmistakable premise, real action and a
  // supporting rule. Use each format's actual numbers; don't add fake drama.
  const title = number(angle.title), sub = number(angle.sub);
  const left = 76;
  const muted = fruit ? '#49745a' : '#bac7d9';
  if (versus && angle.names?.length === 2) {
    // Preserve each side's actual hue (including seed-dependent swaps).
    // Blend with white only enough to remain readable on the dark poster.
    const tint = (hex) => /^#[0-9a-f]{6}$/i.test(hex || '') ?
      '#'+hex.slice(1).match(/../g).map(x=>Math.round(parseInt(x,16)*.76+255*.24).toString(16).padStart(2,'0')).join('') : ink;
    const colors = [0,1].map(i=>tint(angle.colors?.[i]));
    type(angle.name+' · Starting balls', 540, 105, 45, muted, {...centered,weight:630});
    const columns = [281,799];
    versus.slice(1).forEach((n,i)=>type(n,columns[i],278,224,colors[i],{...centered,width:424,min:138,weight:850}));
    type('vs',540,282,76,muted,{...centered,width:114,weight:600});
    angle.names.forEach((name,i)=>type(name,columns[i],422,64,colors[i],{...centered,width:424,min:45,weight:760,maxLines:2}));
    type(angle.rule,540,1670,69,ink,{...centered,min:52,maxLines:2,weight:690});
  } else if (bricks && title && sub) {
    type(angle.name,left,105,45,muted,{weight:630});
    const num = type(title[1],left,260,224,ink,{width:580,min:138,weight:850});
    type(title[2],left+num.width+26,305,76,'#a1f5da',{width:928-num.width-26,min:54,weight:660});
    type(sub[1]+' '+sub[2],left,445,100,pop,{min:72,weight:800});
    type('Can all '+sub[1]+' break?',left,1645,94,ink,{min:76,maxLines:2,weight:750});
  } else if (fruit && title) {
    type(angle.name,left,105,45,muted,{weight:630});
    const num = type(title[1],left,264,244,ink,{width:620,min:148,weight:850});
    type(title[2],left+num.width+26,305,74,ink,{width:928-num.width-26,min:54,weight:620});
    type(angle.sub,left,446,96,pop,{width:928,min:72,weight:750,maxLines:2});
    type('Match two of the same fruit',left,1650,78,ink,{width:928,min:65,weight:740,maxLines:2});
  } else if (game === 'mega_plinko' && title && sub) {
    type(angle.name+' · Up to',540,98,45,muted,{...centered,weight:630});
    type(title[1],540,245,213,ink,{...centered,min:145,weight:850});
    type(title[2],540,382,69,muted,{...centered,weight:650});
    type(angle.sub,540,1660,100,pop,{...centered,min:74,weight:820,maxLines:2});
    type('Gold pockets at both edges',540,1770,45,ink,{...centered,weight:620,min:34,maxLines:2});
  } else {
    type(angle.name,540,106,45,muted,{...centered,weight:630,min:38});
    type(angle.title,540,268,148,ink,{...centered,min:72,maxLines:2,weight:820});
    type(angle.sub,540,446,73,pop,{...centered,min:50,maxLines:2});
    type(angle.rule,540,1660,69,ink,{...centered,min:44,maxLines:2,weight:670});
  }
  return canvas.toDataURL('image/jpeg', 0.96).split(',')[1];
}
async function makeCover({ browser, video, cover, job, plan, marble }) {
  const frameIndex = marble?.frameIndex ?? selectFrame(video, job.game, plan.finishTime);
  if (!Number.isInteger(frameIndex) || frameIndex < 0 || frameIndex / 60 >= plan.finishTime)
    throw Error('Invalid cover time');
  const src = marble
    ? fs.readFileSync(marble.path)
    : execFileSync(
        'ffmpeg',
        [
          '-v',
          'error',
          '-nostdin',
          '-i',
          video,
          '-vf',
          'select=eq(n\\,' + frameIndex + ')',
          '-frames:v',
          '1',
          '-q:v',
          '2',
          '-f',
          'image2pipe',
          '-c:v',
          'mjpeg',
          'pipe:1',
        ],
        { timeout: 60000, maxBuffer: 8 * 1024 * 1024 }
      );
  const page = await browser.newPage();
  try {
    // about:blank cannot resolve Studio's relative @font-face URL. Load
    // the very same pinned OFL font explicitly; fail closed on font failure.
    const font = fs.readFileSync(path.resolve(__dirname,'../../assets/fonts/inter-latin-wght-normal.woff2')).toString('base64');
    await page.evaluate(async data=>{
      const face = new FontFace('Inter','url(data:font/woff2;base64,'+data+')',{weight:'100 900',style:'normal'});
      document.fonts.add(await face.load());
      await document.fonts.ready;
    },font);
    await page.addScriptTag({path:path.resolve(__dirname,'../../core/visual/episode-typography.js')});
    const jpeg = await page.evaluate(compose, {
      frame: 'data:image/jpeg;base64,' + src.toString('base64'),
      game: job.game,
      mode: job.experience,
      angle: plan.story.angle,
    });
    if (!jpeg) throw Error('Empty poster');
    fs.writeFileSync(cover, Buffer.from(jpeg, 'base64'));
    return frameIndex / 60;
  } finally {
    await page.close();
  }
}
module.exports = { makeCover, candidates, selectFrame, compose };
