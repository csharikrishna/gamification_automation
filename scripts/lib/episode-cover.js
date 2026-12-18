'use strict';
const fs = require('node:fs');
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
  function type(s, y, size, color, width = 944) {
    c.font = '900 ' + size + 'px Inter, Arial, sans-serif';
    c.textBaseline = 'middle';
    c.textAlign = 'center';
    c.fillStyle = color;
    const scale = Math.min(1, width / c.measureText(s).width);
    if (scale < 1) c.font = '900 ' + Math.floor(size * scale) + 'px Inter, Arial, sans-serif';
    c.fillText(s, 540, y, width);
  }
  const giant = mode === 'giant_vs_swarm';
  const crop = fruit
    ? [174, 1102, 732, 516]
    : bricks
      ? [91, 330, 898, 880]
      : giant
        ? [39, 365, 875, 643]
        : game === 'mega_plinko'
          ? [162, 340, 756, 816]
          : [55, 365, 911, 978];
  const height = Math.round((1080 * crop[3]) / crop[2]),
    y = 1020 - height / 2;
  c.save();
  c.translate(540, 1020);
  c.rotate(bricks ? -0.065 : 0);
  c.translate(-540, -1020);
  c.drawImage(img, ...crop, bricks ? -46 : 0, y, bricks ? 1172 : 1080, height);
  c.restore();
  for (const [top, h, fade] of [
    [0, y + 130, false],
    [y + height - 124, 1920 - y - height + 124, true],
  ]) {
    const g = c.createLinearGradient(0, top, 0, top + h);
    g.addColorStop(0, fade ? paper + '00' : paper);
    g.addColorStop(fade ? 0.36 : 0.64, paper);
    g.addColorStop(1, fade ? paper : paper + '00');
    c.fillStyle = g;
    c.fillRect(0, top, 1080, h);
  }
  type(angle.name.toUpperCase(), 112, 40, pop);
  type(angle.title.toUpperCase(), 261, giant ? 204 : 146, ink);
  type(angle.sub.toUpperCase(), 410, 88, pop);
  const rule = bricks
    ? 'Can all ' + angle.sub.split(' ')[0] + ' fall?'
    : fruit
      ? 'Which comes first?'
      : angle.rule;
  type(rule, 1670, 72, ink);
  c.fillStyle = pop;
  c.fillRect(475, 1783, 130, 9);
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
module.exports = { makeCover, candidates, selectFrame };
